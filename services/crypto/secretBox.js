/**
 * Geri-çevrilebilir gizli-kutu şifrelemesi (AES-256-GCM).
 *
 * Hash'leme (bcrypt/sha) tek yönlüdür — kullanılması gereken sırlar (ör. GSC
 * OAuth refresh token) için UYGUN DEĞİL. Bu modül, sırrı DB'de şifreli saklayıp
 * kullanırken çözmeyi sağlar. Anahtar `GSC_TOKEN_ENC_KEY`'den sha256 ile 32
 * bayta türetilir (girdi uzunluğundan bağımsız, sabit boy anahtar).
 *
 * Paket biçimi (string):  v1:<iv_b64>:<tag_b64>:<ciphertext_b64>
 */

import crypto from 'node:crypto';
import env from '../../config/env.js';

const VERSION = 'v1';
const ALGO = 'aes-256-gcm';
const IV_BYTES = 12; // GCM önerilen nonce boyu
const ENV_SECRET = env.GSC_TOKEN_ENC_KEY || '';

/** Sır ayarlı mı? (GSC bağlanma bunu gerektirir.) */
export function isEncryptionConfigured() {
  return Boolean(ENV_SECRET);
}

/** Ham sırrı sabit 32 baytlık AES anahtarına türetir. */
function deriveKey(secret) {
  if (!secret) throw new Error('secretBox: şifreleme anahtarı yapılandırılmamış (GSC_TOKEN_ENC_KEY).');
  return crypto.createHash('sha256').update(String(secret), 'utf8').digest();
}

/** Düz metni şifreler → paket string'i. */
export function encryptSecret(plaintext, secret = ENV_SECRET) {
  const key = deriveKey(secret);
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGO, key, iv);
  const ct = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString('base64'), tag.toString('base64'), ct.toString('base64')].join(':');
}

/** Paket string'ini çözer → düz metin. Bozuk/oynanmış veri fırlatır (GCM auth). */
export function decryptSecret(packed, secret = ENV_SECRET) {
  const parts = String(packed || '').split(':');
  if (parts.length !== 4 || parts[0] !== VERSION) {
    throw new Error('secretBox: geçersiz paket biçimi.');
  }
  const [, ivB64, tagB64, ctB64] = parts;
  const key = deriveKey(secret);
  const decipher = crypto.createDecipheriv(ALGO, key, Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  const pt = Buffer.concat([decipher.update(Buffer.from(ctB64, 'base64')), decipher.final()]);
  return pt.toString('utf8');
}

export default { isEncryptionConfigured, encryptSecret, decryptSecret };
