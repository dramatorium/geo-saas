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
 * Başarısız giriş sayımı. Üç sayaç, üçü de VERİTABANINDA sayılıyor.
 *
 * ⚠️⚠️ ESKİ SÜRÜM SAYIMI BELLEKTE YAPIYORDU VE KİLİT ATLATILABİLİYORDU
 *    (2026-08-19'da ölçüldü). Pencereden `orderBy createdAt desc` + `take 1000`
 *    ile EN YENİ 1000 satır çekilip JS'te sayılıyordu. Saldırgan pencereye
 *    1000'den fazla ALAKASIZ başarısızlık yazınca kurbanın satırları o
 *    pencerenin dışına düşüyor ve ÜÇ SAYAÇ DA SIFIRLANIYORDU:
 *      GURULTUSUZ : {byEmail:20, byIp:20, byEmailIp:20} -> sert kilit AÇIK
 *      GURULTULU  : {byEmail:0,  byIp:0,  byEmailIp:0}  -> kilit YOK
 *    Fonksiyonun kendi yorumu tavan için "kilit kararını etkilemez" diyordu;
 *    ölçüm tersini söyledi. Gürültüyü saldırgan üretebiliyor (her `login_locked`
 *    satırı da sayıya girdiği için saldırgan gürültüyü kendisi besliyordu) ve
 *    geriye kalan tek fren `authLimiter`, o da Redis düşünce fail-open.
 *
 * ⚠️ SAYIM ARTIK SATIR ÇEKMİYOR. Üç ayrı `count`, her biri kendi `where`i ile.
 *    Tavan gereksiz kaldı: gürültü sayımı etkileyemez, çünkü her sayaç yalnız
 *    kendi öznesinin satırlarını sayıyor. `@@index([action, createdAt])`
 *    pencereyi daraltıyor, kalan süzgeç (targetId/ip) küçük küme üzerinde.
 *    Ağdan satır geçmediği için eski sürümün DoS gerekçesi de kapanıyor.
 *
 * ⚠️⚠️ E-POSTA `targetId`DE, `meta`DA DEĞİL. `meta` bir `Json?` kolonu ve
 *    içine `where` yazmak sağlayıcıya özgü (`path`/`equals`); sahte istemci de
 *    desteklemiyor. `targetId` düz `String?` ve bu üç eylemde başka bir şey
 *    için KULLANILMIYOR. `recordAudit` çağıranları `targetType: 'email'` ile
 *    birlikte yazıyor; `meta.email` GERİYE UYUM için duruyor.
 * ⚠️ Dağıtımdan sonraki ilk 15 dakikada eski satırlar (yalnız `meta.email`
 *    taşıyanlar) e-posta sayacına girmez. Pencere 15 dakika olduğu için
 *    kendiliğinden kapanıyor; kalıcı bir boşluk değil.
 */
export async function countRecentAuthFailures({ email, ip, withinMs = 15 * 60 * 1000, now = Date.now(), db = prisma } = {}) {
  if (!db?.auditLog?.count) return { byEmail: 0, byIp: 0, byEmailIp: 0 };
  const cutoff = new Date(now - withinMs);
  const wantEmail = email ? String(email).toLowerCase() : null;
  const taban = { action: { in: AUTH_FAIL_ACTIONS }, createdAt: { gte: cutoff } };
  try {
    const [byEmail, byIp, byEmailIp] = await Promise.all([
      wantEmail ? db.auditLog.count({ where: { ...taban, targetId: wantEmail } }) : 0,
      ip ? db.auditLog.count({ where: { ...taban, ip } }) : 0,
      wantEmail && ip ? db.auditLog.count({ where: { ...taban, targetId: wantEmail, ip } }) : 0,
    ]);
    return { byEmail, byIp, byEmailIp };
  } catch (err) {
    /* ⚠️ FAIL-OPEN BİLEREK: sayım patlarsa girişi tamamen kapatmak, saldırıdan
       çok meşru kullanıcıyı vurur. Kilit ikinci katman; birinci katman
       `authLimiter`. */
    logger.warn('[audit] başarısız-giriş sayımı hatası (fail-open)', { error: err.message });
    return { byEmail: 0, byIp: 0, byEmailIp: 0 };
  }
}

export default { recordAudit, listAuditLogs, pruneAuditLogs, countRecentAuthFailures };
