/**
 * Refresh token servisi — rotasyonlu + reuse-tespitli.
 *
 * Ham token istemciye yalnız bir kez döner; DB SHA-256 hash saklar. Her yenileme
 * tek-kullanımlık (`rotatedAt`) → aynı `family`'de yeni satır açılır. Rotated bir
 * token TEKRAR gelirse hırsızlık kabul edilir: tüm aile iptal + kullanıcının
 * `sessionVersion`'ı artırılır (stateless access JWT'ler de anında düşer).
 *
 * Tüm DB erişimleri `db` ile enjekte edilebilir (test). AppError fırlatır.
 */

import crypto from 'crypto';
import prisma from '../db/prisma.js';
import env from '../../config/env.js';
import { AppError } from '../../middleware/errorHandler.js';

const TOKEN_BYTES = 32;

export function hashRefreshToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken || ''), 'utf8').digest('hex');
}

function generateRawToken() {
  return crypto.randomBytes(TOKEN_BYTES).toString('base64url');
}

function refreshTtlMs() {
  const days = Number(env.REFRESH_TTL_DAYS);
  return (Number.isFinite(days) && days > 0 ? days : 30) * 24 * 60 * 60 * 1000;
}

/**
 * Yeni refresh token üretir (login = yeni aile; yenileme = mevcut aile).
 * @returns {Promise<{rawToken:string, family:string}>}
 */
export async function issueRefreshToken(userId, { family, now = Date.now(), db = prisma } = {}) {
  const rawToken = generateRawToken();
  const fam = family || crypto.randomUUID();
  await db.refreshToken.create({
    data: {
      userId,
      family: fam,
      tokenHash: hashRefreshToken(rawToken),
      expiresAt: new Date(now + refreshTtlMs()),
    },
  });
  return { rawToken, family: fam };
}

/** Bir kullanıcının tüm aktif refresh token'larını iptal eder (logout-all / reset). */
export async function revokeUserRefreshTokens(userId, { now = Date.now(), db = prisma } = {}) {
  const res = await db.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date(now) },
  });
  return res.count;
}

/** Tek bir aileyi iptal eder (tek-cihaz logout). */
export async function revokeRefreshFamily(family, { now = Date.now(), db = prisma } = {}) {
  const res = await db.refreshToken.updateMany({
    where: { family, revokedAt: null },
    data: { revokedAt: new Date(now) },
  });
  return res.count;
}

/**
 * Ham refresh token'ı doğrular, döndürür (rotate) ve YENİ ham token üretir.
 * Geçersiz/expired/revoked → 401. Rotated token reuse → hırsızlık yanıtı
 * (aile iptal + sessionVersion bump) → 401 REFRESH_REUSE.
 * @returns {Promise<{userId:string, family:string, rawToken:string}>}
 */
export async function rotateRefreshToken(rawToken, { now = Date.now(), db = prisma } = {}) {
  const raw = typeof rawToken === 'string' ? rawToken.trim() : '';
  if (!raw) throw new AppError('Refresh token gerekli.', 400);

  const record = await db.refreshToken.findUnique({
    where: { tokenHash: hashRefreshToken(raw) },
    select: { id: true, userId: true, family: true, expiresAt: true, rotatedAt: true, revokedAt: true },
  });
  if (!record) throw new AppError('Geçersiz oturum.', 401, { code: 'REFRESH_INVALID' });
  if (record.revokedAt) throw new AppError('Oturum iptal edilmiş.', 401, { code: 'REFRESH_REVOKED' });
  if (record.expiresAt <= new Date(now)) throw new AppError('Oturum süresi dolmuş.', 401, { code: 'REFRESH_EXPIRED' });

  if (record.rotatedAt) {
    // REUSE = hırsızlık: aileyi iptal et + access token'ları da düşür (sessionVersion).
    await db.refreshToken.updateMany({ where: { family: record.family, revokedAt: null }, data: { revokedAt: new Date(now) } });
    await db.user.update({ where: { id: record.userId }, data: { sessionVersion: { increment: 1 } } }).catch(() => {});
    throw new AppError('Oturum güvenliği ihlali algılandı; tüm oturumlar kapatıldı.', 401, { code: 'REFRESH_REUSE' });
  }

  // Atomik rotate guard (eşzamanlı çift-yenileme yarışını kapatır).
  const rotated = await db.refreshToken.updateMany({
    where: { id: record.id, rotatedAt: null, revokedAt: null },
    data: { rotatedAt: new Date(now) },
  });
  if (rotated.count !== 1) throw new AppError('Oturum artık geçerli değil.', 401, { code: 'REFRESH_INVALID' });

  const next = await issueRefreshToken(record.userId, { family: record.family, now, db });
  return { userId: record.userId, family: record.family, rawToken: next.rawToken };
}

export default {
  hashRefreshToken,
  issueRefreshToken,
  revokeUserRefreshTokens,
  revokeRefreshFamily,
  rotateRefreshToken,
};
