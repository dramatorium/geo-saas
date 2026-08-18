/**
 * Güvenlik denetim izi (audit trail) — #6.
 *
 * Güvenlik-kritik olayları kaydeder: login / login_failed / password_change /
 * account_delete / logout_all / admin_*. İhlal/şüphe anında forensik ("kim, neyi,
 * nereden, ne zaman") + KVKK hesap-verebilirlik.
 *
 * recordAudit BEST-EFFORT + ASLA FIRLATMAZ (audit yazımı ana akışı bozmaz) + DEFANSİF
 * (model yoksa sessizce atlar → fakePrisma'lı testler bozulmaz). db enjekte edilebilir.
 */

import prisma from '../db/prisma.js';
import logger from '../logger.js';

function clip(value, max) {
  const s = value == null ? null : String(value);
  return s == null ? null : s.slice(0, max);
}

/**
 * @param {object} e { action(zorunlu), userId?, workspaceId?, targetType?, targetId?, ip?, meta? }
 * @param {object} [db]
 * @returns {Promise<boolean>} yazıldı mı (best-effort)
 */
export async function recordAudit(e = {}, db = prisma) {
  const action = clip(e.action, 64);
  if (!action || !db?.auditLog?.create) return false;
  try {
    await db.auditLog.create({
      data: {
        action,
        userId: clip(e.userId, 64),
        workspaceId: clip(e.workspaceId, 64),
        targetType: clip(e.targetType, 32),
        targetId: clip(e.targetId, 64),
        ip: clip(e.ip, 64),
        // meta: küçük JSON; sır/gereksiz PII YOK (çağıran sorumlu).
        meta: e.meta && typeof e.meta === 'object' ? e.meta : undefined,
      },
    });
    return true;
  } catch (err) {
    logger.warn('[audit] kayıt yazılamadı (best-effort)', { action, error: err.message });
    return false;
  }
}

/** Admin görünüm: en yeni denetim kayıtları (opsiyonel action/userId filtresi). */
export async function listAuditLogs({ limit = 100, action = null, userId = null } = {}, db = prisma) {
  if (!db?.auditLog?.findMany) return [];
  const where = {};
  if (action) where.action = String(action);
  if (userId) where.userId = String(userId);
  const take = Math.min(Math.max(Number(limit) || 100, 1), 500);
  try {
    return await db.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, take });
  } catch (err) {
    logger.warn('[audit] listeleme hatası', { error: err.message });
    return [];
  }
}

/** Retention: AUDIT_LOG_RETENTION_DAYS'ten eski kayıtları siler. */
export async function pruneAuditLogs({ retentionDays = 365, now = Date.now(), db = prisma } = {}) {
  if (!db?.auditLog?.deleteMany) return 0;
  const days = Number(retentionDays);
  const keep = Number.isFinite(days) && days >= 1 ? days : 365;
  const cutoff = new Date(now - keep * 24 * 60 * 60 * 1000);
  try {
    const res = await db.auditLog.deleteMany({ where: { createdAt: { lt: cutoff } } });
    return res?.count || 0;
  } catch (err) {
    logger.warn('[audit] retention silme hatası', { error: err.message });
    return 0;
  }
}

/**
 * Başarısız giriş denemesi sayılan audit aksiyonları (brute-force kilidi kaynağı).
 *
 * ⚠️⚠️ `login_locked` DE SAYILIYOR (08-18 hata düzeltmesi). Eskiden yalnız ilk
 *    iki aksiyon sayılıyordu ve sonuç şuydu: kilit devreye girdiği an yazılan
 *    satırın adı `login_locked` oluyor, sayaç eşikte DONUYOR. Saldırı hiç
 *    durmasa bile 15 dakikalık pencere kendiliğinden açılıyordu, yani kilit
 *    saldırganı yalnız 15 dakika geciktiriyordu. Bunu sayınca süren saldırı
 *    pencereyi UZATIYOR.
 * ⚠️ Meşru sahibi kilitlemiyor: sahibin IP'si bu satırları yazmıyor ve sert
 *    kilit (e-posta, IP) çiftine bağlı (bkz. `countRecentAuthFailures`).
 */
const AUTH_FAIL_ACTIONS = ['login_failed', 'login_2fa_failed', 'login_locked'];

/**
 * Son `withinMs` içindeki başarısız giriş denemelerini e-posta ve IP'ye göre sayar.
 * Mevcut `login_failed` (meta.email'li) + `login_2fa_failed` audit kayıtlarını kaynak
 * alır → ekstra tablo/sayaç yok. Hesap-bazlı brute-force kilidi (IP-bazlı authLimiter'a EK).
 * createdAt penceresi JS'te filtrelenir (fakePrisma `gte` bağımlılığı + taşınabilirlik;
 * başarısız giriş hacmi düşük + audit 365g'e budanır → ucuz). Defansif: model yoksa 0/0.
 * @returns {Promise<{ byEmail:number, byIp:number }>}
 */
/**
 * Sayım için taranacak EN FAZLA satır. Kilit eşiklerinin (e-posta 5, IP 20)
 * çok üstünde tutuluyor: kararı etkilemez, patolojik hacmi keser.
 */
const AUTH_FAIL_SCAN_CAP = 1000;

export async function countRecentAuthFailures({ email, ip, withinMs = 15 * 60 * 1000, now = Date.now(), db = prisma } = {}) {
  if (!db?.auditLog?.findMany) return { byEmail: 0, byIp: 0, byEmailIp: 0 };
  const cutoff = now - withinMs;
  let rows;
  try {
    /* ⚠️⚠️ PENCERE SORGUYA TAŞINDI + TAVAN KONDU (08-17 hata düzeltmesi).
       Eskiden 365 GÜNLÜK tablonun TAMAMI belleğe çekilip JS'te süzülüyordu ve
       gerekçesi "başarısız giriş hacmi düşük" idi. Ama hacim SALDIRGANIN
       kontrolünde: kilit e-posta başına 5, IP başına 20 / 15 dk olduğu için IP
       döndüren biri satır yazmaya sınırsız devam eder ve yazdığı her satır
       BUNDAN SONRAKİ HER GİRİŞİ yavaşlatır. Kaba hesap: 100 IP ≈ günde 192 bin
       satır, 30 günde ~5,7 milyon satır ve hepsi her girişte ağdan geçiyor.
       `authLimiter` `passOnStoreError: true` olduğu için Redis düşerse
       10/dk tavanı da kalkıyor.
       Ölçüldü: 100.000 satır, hepsi pencere dışı, sonuç `{byEmail:0, byIp:0}`.
       ⚠️ `gte` desteklemeyen sahte istemci için JS süzgeci AYNEN duruyor; sorgu
          süzgeci onu değiştirmiyor, yalnız ağdan gelen satırı sınırlıyor.
       ⚠️ Tavan eşiklerin çok üstünde (20 × 50): kilit kararını etkilemez ama
          patolojik hacmi keser. */
    rows = await db.auditLog.findMany({
      where: { action: { in: AUTH_FAIL_ACTIONS }, createdAt: { gte: new Date(cutoff) } },
      orderBy: { createdAt: 'desc' },
      take: AUTH_FAIL_SCAN_CAP,
    });
  } catch (err) {
    logger.warn('[audit] başarısız-giriş sayımı hatası (fail-open)', { error: err.message });
    return { byEmail: 0, byIp: 0, byEmailIp: 0 };
  }
  const wantEmail = email ? String(email).toLowerCase() : null;
  let byEmail = 0;
  let byIp = 0;
  let byEmailIp = 0;
  for (const r of rows || []) {
    if (new Date(r.createdAt).getTime() < cutoff) continue;
    const rowEmail = r.meta && typeof r.meta === 'object' ? String(r.meta.email || '').toLowerCase() : '';
    const emailUyuyor = Boolean(wantEmail) && rowEmail === wantEmail;
    const ipUyuyor = Boolean(ip) && r.ip === ip;
    if (emailUyuyor) byEmail += 1;
    if (ipUyuyor) byIp += 1;
    /* ⚠️⚠️ ÜÇÜNCÜ SAYAÇ, KİLİDİN ASIL DAYANAĞI (08-18). İki eski sayaç bir
       ikilem üretiyordu ve ikisinin de bir yanı yanlıştı:
         · `byEmail` (tüm IP'ler): saldırgan 5 ayrı IP'den 5 yanlış deneme
           yapınca hesabın MEŞRU SAHİBİ dışarıda kalıyordu (08-17'de ölçüldü),
         · `byIp` (tüm e-postalar): eşiği yüksek, tek hesaba yoğunlaşan
           saldırıyı geç yakalıyor.
       (e-posta, IP) çifti ikisini de çözüyor: saldırganın IP'si o hesap için
       kilitleniyor, sahibin IP'si hiç etkilenmiyor. Sert kilit (doğru parolayı
       da reddeden) YALNIZ bu sayaca ve `byIp`ye bakıyor. */
    if (emailUyuyor && ipUyuyor) byEmailIp += 1;
  }
  return { byEmail, byIp, byEmailIp };
}

export default { recordAudit, listAuditLogs, pruneAuditLogs, countRecentAuthFailures };
