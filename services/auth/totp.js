/**
 * 2FA / TOTP (zaman-tabanlı tek-kullanımlık parola) — #4.
 *
 * Saf: kripto + otpauth (ağsız, DB'siz). TOTP secret base32; çağıran taraf onu
 * `secretBox` (AES-256-GCM) ile ŞİFRELİ saklar (login'de çözer). Yedek kurtarma
 * kodları sha256 hash'li saklanır (yüksek-entropili rastgele → bcrypt gerekmez).
 */

import { createHash, randomBytes } from 'node:crypto';
import * as OTPAuth from 'otpauth';

const ISSUER = 'Okami';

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

/* ⚠️ Kod normalleştirme TEK YERDE: üretim ve tüketim aynı kuralı kullanmak
   zorunda, ayrışırsa üretilen kod hiç eşleşmez. Harf ve rakam dışındaki her
   şey atılıyor (boşluk, tire, görünmez karakter), sonra küçük harfe iniyor.
   ⚠️ Eski (tiresiz, 10 hex) kodlar bu kuraldan DEĞİŞMEDEN geçiyor, yani
      depoda duran hash'ler geçerliliğini koruyor. */
const normalize = (s) => String(s || '').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();

/**
 * n yedek kurtarma kodu üretir → { codes:[düz metin, BİR KEZ gösterilir], hashes:[sha256] }.
 *
 * ⚠️⚠️ ENTROPİ 40 BİTTEN 80 BİTE ÇIKARILDI (2026-08-28 güvenlik bulgusu).
 *    Eskiden `randomBytes(5)` idi, yani 10 hex karakter = 2^40 arama uzayı, ve
 *    saklama TUZSUZ tek tur sha256. Bu depoda her yerde kabul edilen tehdit
 *    modeli veritabanı sızıntısı (`services/authTokens.js` ve
 *    `services/auth/workspaceInvites.js` aynı gerekçeyi yazıyor). O modelde
 *    2^40 tam olarak taranabilir ve hash tuzsuz olduğu için TEK tarama tüm
 *    kullanıcıların kodlarını aynı anda çözüyordu: parola hash'i (bcrypt
 *    maliyet 12) ve TOTP sırrı (AES-256-GCM) dayansa bile 2FA yedek kod
 *    üzerinden komple atlanıyordu. Ölçüm: tek çekirdek node ile ~117 saat,
 *    GPU mertebesinde saniyeler.
 *    Kıyas: aynı tabloda duran refresh token, auth token ve edge anahtarı 32
 *    bayt, davet jetonu 24 bayt. Yedek kod en zayıf sırdı.
 *
 * ⚠️ TUZSUZ SHA-256 BİLEREK KALDI, tembellik değil. Tuz ve KDF, DÜŞÜK entropili
 *    sırları (parola) kaba kuvvetten korumak içindir; 80 bit rastgelede
 *    tarama zaten imkânsız ve bcrypt'e geçmek DEPODA DURAN eski hash'leri
 *    geçersiz kılardı (2FA'sı açık kullanıcı kilitlenirdi). Karşılaştırma
 *    `indexOf` ile yapılıyor, yani zamanlama sinyali de sırrın kendisini
 *    değil listedeki KONUMUNU sızdırıyor; o bilgi saldırgana bir şey vermiyor.
 *
 * ⚠️⚠️ AÇIK KALAN: 08-28'den ÖNCE üretilmiş kodlar hâlâ 40 bit ve geçerli.
 *    Onları toptan geçersiz kılmak 2FA'sı açık kullanıcıyı yedeksiz bırakırdı,
 *    o yüzden yapılmadı; kullanıcı 2FA'yı yeniden kurduğunda kendiliğinden
 *    yenileniyor. Eski kodları zorla iptal etmek ÜRÜN KARARI.
 *
 * ⚠️ BİÇİM: 20 hex karakter, okunabilirlik için beşerli gruplanmış
 *    (`abcde-fghij-klmno-pqrst`). Tire yalnız GÖSTERİM; `consumeBackupCode`
 *    girdiden harf ve rakam dışını atıyor, yani kullanıcı tireyle de tiresiz
 *    de yazabiliyor ve ESKİ tiresiz kodlar da aynen çalışıyor.
 */
export function generateBackupCodes(n = 10) {
  const codes = [];
  const hashes = [];
  for (let i = 0; i < n; i += 1) {
    const ham = randomBytes(10).toString('hex'); // 20 hex karakter = 80 bit
    const c = ham.match(/.{1,5}/g).join('-');
    codes.push(c);
    /* ⚠️ Hash NORMALLEŞTİRİLMİŞ değerin: `consumeBackupCode` girdiyi aynı
       kurala sokuyor, ikisi ayrışırsa üretilen kod hiç çalışmaz. */
    hashes.push(sha256(normalize(c)));
  }
  return { codes, hashes };
}

/**
 * Yedek kodu tüketir (tek-kullanımlık). Eşleşirse o hash listeden çıkarılır.
 * @returns {{ok:boolean, hashes:string[]}} ok ise hashes = güncellenmiş (kod silinmiş) liste
 */
export function consumeBackupCode(input, hashes = []) {
  const list = Array.isArray(hashes) ? hashes : [];
  const h = sha256(normalize(input));
  const idx = list.indexOf(h);
  if (idx === -1) return { ok: false, hashes: list };
  const remaining = list.slice();
  remaining.splice(idx, 1);
  return { ok: true, hashes: remaining };
}

export default { generateTotpSecret, buildOtpAuthUrl, verifyTotp, generateBackupCodes, consumeBackupCode };
