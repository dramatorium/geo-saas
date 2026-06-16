/**
 * 2FA / TOTP (zaman-tabanlı tek-kullanımlık parola) — #4.
 *
 * Saf: kripto + otpauth (ağsız, DB'siz). TOTP secret base32; çağıran taraf onu
 * `secretBox` (AES-256-GCM) ile ŞİFRELİ saklar (login'de çözer). Yedek kurtarma
 * kodları sha256 hash'li saklanır (yüksek-entropili rastgele → bcrypt gerekmez).
 */

import { createHash, randomBytes } from 'node:crypto';
import * as OTPAuth from 'otpauth';

const ISSUER = 'GEO SaaS';

function buildTotp(base32Secret, label = 'account') {
  return new OTPAuth.TOTP({
    issuer: ISSUER,
    label: label || 'account',
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(base32Secret),
  });
}

/** Yeni base32 TOTP secret üretir. */
export function generateTotpSecret() {
  return new OTPAuth.Secret({ size: 20 }).base32;
}

/** Authenticator uygulamasına QR/manuel giriş için otpauth:// URL. */
export function buildOtpAuthUrl(base32Secret, label) {
  return buildTotp(base32Secret, label).toString();
}

/** 6 haneli TOTP token doğrula (±1 pencere = saat kayması toleransı). */
export function verifyTotp(base32Secret, token) {
  if (!base32Secret || token == null) return false;
  const clean = String(token).replace(/\s+/g, '');
  if (!/^\d{6}$/.test(clean)) return false;
  try {
    return buildTotp(base32Secret).validate({ token: clean, window: 1 }) !== null;
  } catch {
    return false;
  }
}

const sha256 = (s) => createHash('sha256').update(String(s)).digest('hex');

/** n yedek kurtarma kodu üretir → { codes:[düz metin, BİR KEZ gösterilir], hashes:[sha256] }. */
export function generateBackupCodes(n = 10) {
  const codes = [];
  const hashes = [];
  for (let i = 0; i < n; i += 1) {
    const c = randomBytes(5).toString('hex'); // 10 hex karakter
    codes.push(c);
    hashes.push(sha256(c));
  }
  return { codes, hashes };
}

/**
 * Yedek kodu tüketir (tek-kullanımlık). Eşleşirse o hash listeden çıkarılır.
 * @returns {{ok:boolean, hashes:string[]}} ok ise hashes = güncellenmiş (kod silinmiş) liste
 */
export function consumeBackupCode(input, hashes = []) {
  const list = Array.isArray(hashes) ? hashes : [];
  const h = sha256(String(input || '').replace(/\s+/g, '').toLowerCase());
  const idx = list.indexOf(h);
  if (idx === -1) return { ok: false, hashes: list };
  const remaining = list.slice();
  remaining.splice(idx, 1);
  return { ok: true, hashes: remaining };
}

export default { generateTotpSecret, buildOtpAuthUrl, verifyTotp, generateBackupCodes, consumeBackupCode };
