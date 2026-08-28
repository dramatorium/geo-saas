/**
 * İMZALI MANİFEST + MAKBUZ — connector güven sınırı.
 *
 * Manifest, Okami"nin bir connector"a "şu içeriği şu sayfaya uygula" dediği
 * imzalı pakettir. Makbuz, connector"ın "uyguladım" dediği imzalı yanıttır.
 *
 * ⚠️⚠️ İMZA GÖVDEYİ DEĞİL, KANONİK GÖSTERİMİ İMZALAR. `JSON.stringify` anahtar
 *    sırasını korumaz ve iki taraf farklı sıra üretirse imza tutmaz. Bu yüzden
 *    imzalanan şey, alan sırası SABİT bir dize (`canonicalString`).
 *
 * ⚠️⚠️ ÜÇ KORUMA BİRDEN, ÜÇÜ FARKLI SALDIRIYI KAPATIR:
 *      imza    → paketi DEĞİŞTİRMEYİ  (sırrı bilmeyen içeriği bozamaz)
 *      zaman   → ESKİ paketi kullanmayı (pencere dışı istek reddedilir)
 *      nonce   → AYNI paketi TEKRAR oynatmayı (bir kez kabul edilir)
 *    İkisi olup üçüncüsü olmazsa koruma yoktur: yalnız imza, ağı dinleyen
 *    birinin aynı geçerli isteği bin kez tekrar göndermesini engellemez.
 *
 * ⚠️ KARŞILAŞTIRMA SABİT ZAMANLI. `a === b` ile imza karşılaştırmak, farkın
 *    kaçıncı bayta kadar tuttuğunu zamanlamayla ölçmeye izin verir.
 *
 * ⚠️ SIR HİÇBİR ÇIKTIYA GİRMEZ: ne manifest"e, ne makbuza, ne loga, ne hata
 *    mesajına. Bu dosyadaki hata mesajları bilerek "neden" söylemiyor.
 */

import crypto from 'crypto';

import { AppError } from '../../middleware/errorHandler.js';

export const MANIFEST_VERSION = 1;

/** İmza penceresi. Dışındaki istek reddedilir (saat kayması payı dâhil). */
export const TIMESTAMP_WINDOW_SECONDS = 300;

/** Nonce"un saklanma süresi — pencereden UZUN olmak zorunda. */
export const NONCE_TTL_SECONDS = TIMESTAMP_WINDOW_SECONDS * 2;

/** Paylaşılan sır için asgari uzunluk. */
export const MIN_SECRET_LENGTH = 32;

/**
 * İmzalanacak KANONİK dize.
 *
 * ⚠️ Alanlar SABİT SIRADA ve `\n` ile ayrılıyor. Ayırıcı olmadan
 *    ("a"+"bc" ile "ab"+"c" aynı dizeyi verir) iki farklı manifest aynı imzayı
 *    üretebilirdi.
 */
export function canonicalString({ manifestHash, timestamp, nonce, tenantId, documentId, revisionId, connectorType }) {
  return [
    `v${MANIFEST_VERSION}`,
    String(tenantId || ''),
    String(documentId || ''),
    String(revisionId || ''),
    String(connectorType || ''),
    String(manifestHash || ''),
    String(timestamp || ''),
    String(nonce || ''),
  ].join('\n');
}

/** HMAC-SHA256 imzası (hex). */
export function sign(canonical, secret) {
  if (typeof secret !== 'string' || secret.length < MIN_SECRET_LENGTH) {
    throw new AppError('Connector paylaşılan sırrı geçersiz.', 500);
  }
  return crypto.createHmac('sha256', secret).update(canonical).digest('hex');
}

/** Sabit zamanlı imza karşılaştırması. */
export function signaturesMatch(expected, actual) {
  if (typeof expected !== 'string' || typeof actual !== 'string') return false;
  if (expected.length !== actual.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(expected, 'utf8'), Buffer.from(actual, 'utf8'));
  } catch {
    return false;
  }
}

/** Yeni bir nonce (128 bit). */
export function newNonce() {
  return crypto.randomBytes(16).toString('hex');
}

/** Yeni bir paylaşılan sır — kurulum sırasında BİR KEZ gösterilir. */
export function newSharedSecret() {
  return crypto.randomBytes(32).toString('base64url');
}

/**
 * Sırrın ARANABİLİR özeti (sha256).
 *
 * ⚠️ BU "SIRRIN SAKLANAN TEK HÂLİ" DEĞİL. Ham sır ayrıca AES-256-GCM ile
 *    `ConnectorInstallation.secretEnc` kolonunda duruyor, çünkü HMAC imzası
 *    her teslimde YENİDEN HESAPLANMAK zorunda (bkz. installations.js başlığı ve
 *    prisma/schema.prisma gerekçesi). Buradaki hash yetkilendirme/arama için:
 *    sunulan bir sırdan kurulumu bulmak ve tekilliği zorlamak.
 *    ⚠️ 08-28 turuna kadar bu satırın ikinci cümlesi TAM TERSİNİ iddia
 *       ediyordu ve kod onu yalanlıyordu. Cümleyi burada tekrar etmiyoruz:
 *       nöbetçi (test/connector-sir-yorumu.test.js) o kalıbı dosyanın HER
 *       yerinde arıyor, tırnak içinde bile.
 */
export function hashSecret(secret) {
  return crypto.createHash('sha256').update(String(secret || '')).digest('hex');
}

/**
 * İmzalı teslim zarfı üretir.
 *
 * @param {object} p
 * @param {object} p.manifest      ContentDeployment.manifest
 * @param {string} p.manifestHash  ContentDeployment.manifestHash
 * @param {string} p.secret        Ham paylaşılan sır (çağrı anında okunur)
 * @returns {{ manifest:object, headers:object }}
 */
export function buildSignedEnvelope({ manifest, manifestHash, secret, now = Date.now() }) {
  if (!manifest || !manifestHash) throw new AppError('Manifest eksik.', 500);

  const timestamp = Math.floor(now / 1000);
  const nonce = newNonce();
  const canonical = canonicalString({
    manifestHash,
    timestamp,
    nonce,
    tenantId: manifest.tenantId,
    documentId: manifest.documentId,
    revisionId: manifest.revisionId,
    connectorType: manifest.connectorType,
  });

  return {
    manifest,
    headers: {
      'x-okami-version': String(MANIFEST_VERSION),
      'x-okami-timestamp': String(timestamp),
      'x-okami-nonce': nonce,
      'x-okami-hash': manifestHash,
      'x-okami-signature': sign(canonical, secret),
    },
  };
}

/**
 * Gelen bir zarfı doğrular (connector tarafındaki mantığın Node karşılığı;
 * makbuz doğrulamasında da aynı kurallar geçerli).
 *
 * @param {Function} [consumeNonce] async (nonce, expiresAt) => boolean
 *        `false` dönerse nonce daha önce kullanılmış demektir.
 * @returns {Promise<{ ok:boolean, reason?:string }>}
 */
export async function verifySignedEnvelope({
  manifestHash,
  headers = {},
  secret,
  tenantId,
  documentId,
  revisionId,
  connectorType,
  now = Date.now(),
  consumeNonce = null,
  windowSeconds = TIMESTAMP_WINDOW_SECONDS,
}) {
  const timestamp = Number(headers['x-okami-timestamp']);
  const nonce = headers['x-okami-nonce'];
  const signature = headers['x-okami-signature'];
  const hash = headers['x-okami-hash'];

  if (!Number.isFinite(timestamp) || !nonce || !signature || !hash) {
    return { ok: false, reason: 'missing_headers' };
  }

  // ⚠️ HASH KARŞILAŞTIRMASI İMZADAN ÖNCE: başlıktaki hash gövdeyle uyuşmuyorsa
  //    imza doğru olsa bile paket bizim beklediğimiz içerik değildir.
  if (hash !== manifestHash) return { ok: false, reason: 'hash_mismatch' };

  const drift = Math.abs(Math.floor(now / 1000) - timestamp);
  if (drift > windowSeconds) return { ok: false, reason: 'timestamp_out_of_window' };

  const canonical = canonicalString({ manifestHash, timestamp, nonce, tenantId, documentId, revisionId, connectorType });
  let expected;
  try {
    expected = sign(canonical, secret);
  } catch {
    return { ok: false, reason: 'secret_invalid' };
  }
  if (!signaturesMatch(expected, signature)) return { ok: false, reason: 'signature_mismatch' };

  // ⚠️ NONCE EN SONDA TÜKETİLİR. Önce tüketseydik, imzası geçersiz bir istek
  //    geçerli bir nonce"u yakardı: saldırgan geçersiz imzalarla nonce tablosunu
  //    doldurup meşru istekleri düşürebilirdi.
  if (consumeNonce) {
    const fresh = await consumeNonce(nonce, new Date((now + NONCE_TTL_SECONDS * 1000)));
    if (!fresh) return { ok: false, reason: 'replay_detected' };
  }

  return { ok: true };
}

/**
 * Connector"ın döndürdüğü MAKBUZU doğrular.
 *
 * ⚠️ Makbuz da imzalı olmak zorunda: imzasız bir makbuz "uyguladım" diyen
 *    herhangi biri tarafından üretilebilir ve dağıtımı DELIVERED"a taşırdı.
 */
export function verifyReceipt({ receipt, manifestHash, secret, now = Date.now(), windowSeconds = TIMESTAMP_WINDOW_SECONDS }) {
  if (!receipt || typeof receipt !== 'object') return { ok: false, reason: 'missing_receipt' };

  const { appliedHash, appliedAt, signature, nonce } = receipt;
  if (!appliedHash || !signature || !nonce) return { ok: false, reason: 'missing_fields' };
  if (appliedHash !== manifestHash) return { ok: false, reason: 'hash_mismatch' };

  const timestamp = Math.floor(new Date(appliedAt || 0).getTime() / 1000);
  if (!Number.isFinite(timestamp) || timestamp <= 0) return { ok: false, reason: 'invalid_timestamp' };
  if (Math.abs(Math.floor(now / 1000) - timestamp) > windowSeconds) {
    return { ok: false, reason: 'timestamp_out_of_window' };
  }

  const canonical = [`receipt-v${MANIFEST_VERSION}`, appliedHash, String(timestamp), nonce].join('\n');
  let expected;
  try {
    expected = sign(canonical, secret);
  } catch {
    return { ok: false, reason: 'secret_invalid' };
  }
  if (!signaturesMatch(expected, signature)) return { ok: false, reason: 'signature_mismatch' };

  return { ok: true };
}

/** Connector tarafında makbuz imzalamak için (WordPress eklentisinin PHP karşılığı burada JS). */
export function signReceipt({ manifestHash, secret, connectorVersion = null, installationId = null, now = Date.now() }) {
  const timestamp = Math.floor(now / 1000);
  const nonce = newNonce();
  const canonical = [`receipt-v${MANIFEST_VERSION}`, manifestHash, String(timestamp), nonce].join('\n');
  return {
    appliedHash: manifestHash,
    appliedAt: new Date(timestamp * 1000).toISOString(),
    nonce,
    signature: sign(canonical, secret),
    ...(connectorVersion ? { connectorVersion } : {}),
    ...(installationId ? { installationId } : {}),
  };
}

export default {
  MANIFEST_VERSION,
  TIMESTAMP_WINDOW_SECONDS,
  NONCE_TTL_SECONDS,
  MIN_SECRET_LENGTH,
  canonicalString,
  sign,
  signaturesMatch,
  newNonce,
  newSharedSecret,
  hashSecret,
  buildSignedEnvelope,
  verifySignedEnvelope,
  verifyReceipt,
  signReceipt,
};
