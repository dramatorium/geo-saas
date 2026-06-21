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

/** Başarısız giriş denemesi sayılan audit aksiyonları (brute-force kilidi kaynağı). */
const AUTH_FAIL_ACTIONS = ['login_failed', 'login_2fa_failed'];

/**
 * Son `withinMs` içindeki başarısız giriş denemelerini e-posta ve IP'ye göre sayar.
 * Mevcut `login_failed` (meta.email'li) + `login_2fa_failed` audit kayıtlarını kaynak
 * alır → ekstra tablo/sayaç yok. Hesap-bazlı brute-force kilidi (IP-bazlı authLimiter'a EK).
 * createdAt penceresi JS'te filtrelenir (fakePrisma `gte` bağımlılığı + taşınabilirlik;
 * başarısız giriş hacmi düşük + audit 365g'e budanır → ucuz). Defansif: model yoksa 0/0.
 * @returns {Promise<{ byEmail:number, byIp:number }>}
 */
export async function countRecentAuthFailures({ email, ip, withinMs = 15 * 60 * 1000, now = Date.now(), db = prisma } = {}) {
  if (!db?.auditLog?.findMany) return { byEmail: 0, byIp: 0 };
  const cutoff = now - withinMs;
  let rows;
  try {
    rows = await db.auditLog.findMany({ where: { action: { in: AUTH_FAIL_ACTIONS } } });
  } catch (err) {
    logger.warn('[audit] başarısız-giriş sayımı hatası (fail-open)', { error: err.message });
    return { byEmail: 0, byIp: 0 };
  }
  const wantEmail = email ? String(email).toLowerCase() : null;
  let byEmail = 0;
  let byIp = 0;
  for (const r of rows || []) {
    if (new Date(r.createdAt).getTime() < cutoff) continue;
    const rowEmail = r.meta && typeof r.meta === 'object' ? String(r.meta.email || '').toLowerCase() : '';
    if (wantEmail && rowEmail === wantEmail) byEmail += 1;
    if (ip && r.ip === ip) byIp += 1;
  }
  return { byEmail, byIp };
}

export default { recordAudit, listAuditLogs, pruneAuditLogs, countRecentAuthFailures };
