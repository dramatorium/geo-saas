/**
 * Operasyonel /deep health endpoint koruması (#19).
 *
 * /deep iç telemetri sızdırır (DB/Redis hata mesajları, kuyruk derinlikleri,
 * sağlayıcı anahtar durumu) — public OLMAMALI. Erişim iki yoldan biriyle:
 *   1. X-Health-Token başlığı = HEALTH_CHECK_TOKEN (sabit-zamanlı karşılaştırma)
 *      — ops monitör/script'leri (healthcheck.sh, geo.sh) için.
 *   2. ADMIN JWT (tam authenticate zinciri: imza + sessionVersion + rol) —
 *      dashboard/insan için.
 * Token ayarlı değilse 1. yol kapalıdır; endpoint yine yalnız ADMIN JWT ile
 * erişilebilir (asla public değil). Public canlılık için ayrı /live vardır.
 */

import crypto from 'node:crypto';
import env from '../config/env.js';
import { AppError } from './errorHandler.js';
import { authenticate, checkRole } from './auth.js';

const HEALTH_TOKEN = env.HEALTH_CHECK_TOKEN;

/** Sabit-zamanlı string eşitliği. Boş/uzunluk-farkı asla geçerli değil. */
export function checkHealthToken(provided, expected) {
  if (!provided || !expected) return false;
  const a = Buffer.from(String(provided), 'utf8');
  const b = Buffer.from(String(expected), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function healthAuth(req, res, next) {
  // 1) Paylaşılan token (ops tooling). Yalnız HEALTH_CHECK_TOKEN ayarlıysa.
  if (HEALTH_TOKEN && checkHealthToken(req.headers['x-health-token'], HEALTH_TOKEN)) {
    return next();
  }
  // 2) Token yok/eşleşmedi → ADMIN JWT zincirine düş (tam doğrulama).
  return authenticate(req, res, (err) => {
    if (err) return next(err);
    return checkRole(['ADMIN'])(req, res, next);
  });
}

export default { healthAuth, checkHealthToken };
