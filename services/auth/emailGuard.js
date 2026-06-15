/**
 * E-posta kayıt guard'ı — sahte/geçici e-postalara karşı çok-katmanlı savunma.
 *
 * Katmanlar (e-posta DOĞRULAMA akışının ÜSTÜNE — o zaten gerçek kutuya erişim ister):
 *   1) Format    — geçerli e-posta şekli (eskiden hiç kontrol yoktu; "notanemail" geçerdi).
 *   2) Disposable — bilinen tek-kullanımlık/geçici sağlayıcı domainleri (mailinator, yopmail…).
 *   3) MX (ops.)  — domain gerçekten mail alabiliyor mu (DNS MX); ağ hatasında FAIL-OPEN.
 *
 * Yapılandırılabilir (env): BLOCK_DISPOSABLE_EMAILS · EXTRA_BLOCKED_EMAIL_DOMAINS · REQUIRE_EMAIL_MX.
 * Format+disposable AĞSIZ (saf, hızlı, test edilir); MX enjekte edilebilir (resolveMx) → testte ağsız.
 */

import { promises as dnsPromises } from 'node:dns';

// Pratik e-posta format regex'i: tek @, domain'de nokta, TLD ≥2, boşluksuz, ≤254 char.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isValidEmailFormat(email) {
  const e = String(email || '').trim();
  return e.length > 0 && e.length <= 254 && EMAIL_RE.test(e);
}

export function emailDomain(email) {
  const s = String(email || '').trim().toLowerCase();
  const at = s.lastIndexOf('@');
  return at >= 0 ? s.slice(at + 1) : '';
}

// Bilinen geçici/tek-kullanımlık e-posta domainleri (curated; en yaygınlar). Alt-domain
// (örn. foo.mailinator.com) suffix eşleşmesiyle de yakalanır.
const DISPOSABLE_DOMAINS = new Set([
  'mailinator.com', 'guerrillamail.com', 'guerrillamail.net', 'guerrillamail.org', 'guerrillamail.biz',
  'guerrillamailblock.com', 'sharklasers.com', 'grr.la', 'spam.la',
  '10minutemail.com', '10minutemail.net', '10minutemail.org', '20minutemail.com', '20email.eu',
  'temp-mail.org', 'temp-mail.io', 'temp-mail.com', 'tempmail.com', 'tempmail.net', 'tempmailo.com',
  'tempmailaddress.com', 'tempr.email', 'tempinbox.com', 'tempemail.net', 'tmail.io', 'tmpmail.org',
  'tmpmail.net', 'tmpeml.com', 'minuteinbox.com', 'mailtemp.info', 'mailtemporaire.fr', 'mail-temporaire.fr',
  'throwawaymail.com', 'throwaway.email', 'getnada.com', 'nada.email', 'getairmail.com', 'mailnesia.com',
  'maildrop.cc', 'mailcatch.com', 'dispostable.com', 'trashmail.com', 'trashmail.net', 'trash-mail.com',
  'trashmail.de', 'fakeinbox.com', 'fakemailgenerator.com', 'fakemail.net', 'emailfake.com', 'emailondeck.com',
  'emailtemporanea.net', 'generator.email', 'mohmal.com', 'mintemail.com', 'mailexpire.com', 'mailimate.com',
  'spamgourmet.com', 'spam4.me', 'mytemp.email', 'mailpoof.com', 'burnermail.io', 'anonbox.net',
  'discard.email', 'discardmail.com', 'jetable.org', 'jetable.com', 'mailde.de', 'einrot.com', 'cuvox.de',
  'dayrep.com', 'gustr.com', 'armyspy.com', 'fleckens.hu', 'rhyta.com', 'superrito.com', 'teleworm.us',
  '33mail.com', 'harakirimail.com', 'inboxbear.com', 'luxusmail.org', 'tafmail.com', 'emltmp.com',
  'vomoto.com', 'spambog.com', 'spambog.de', 'spambog.ru', 'mailnull.com', 'e4ward.com', 'incognitomail.org',
  'sneakemail.com', 'owlymail.com', 'mailsac.com', 'inboxkitten.com', 'yopmail.com', 'yopmail.net',
  'yopmail.fr', 'cool.fr.nf', 'jetable.fr.nf', 'nospam.ze.tc', '1secmail.com', '1secmail.org', '1secmail.net',
  'kzccv.com', 'qiott.com', 'wuuvo.com', 'spambox.us', 'mt2015.com', 'mvrht.com', 'mailcuk.com',
  'moakt.com', 'disposablemail.com', 'tempemails.io', 'crazymailing.com', 'easytrashmail.com',
]);

/**
 * @param {string} email
 * @param {string[]} [extraBlocked] env EXTRA_BLOCKED_EMAIL_DOMAINS'dan ek domainler
 * @returns {boolean}
 */
export function isDisposableEmail(email, extraBlocked = []) {
  const d = emailDomain(email);
  if (!d) return false;
  const matches = (base) => d === base || d.endsWith(`.${base}`);
  for (const base of DISPOSABLE_DOMAINS) { if (matches(base)) return true; }
  const extra = (Array.isArray(extraBlocked) ? extraBlocked : [])
    .map((x) => String(x || '').toLowerCase().trim()).filter(Boolean);
  return extra.some(matches);
}

/**
 * Domain MX kaydı var mı (mail alabiliyor mu). resolveMx enjekte edilebilir (test).
 * NXDOMAIN/kayıt yok → false; GEÇİCİ DNS hatası → FAIL-OPEN (true; meşru kullanıcıyı bloklama).
 */
export async function hasMxRecord(domain, { resolveMx } = {}) {
  const d = String(domain || '').trim().toLowerCase();
  if (!d) return false;
  const lookup = resolveMx || dnsPromises.resolveMx;
  try {
    const records = await lookup(d);
    return Array.isArray(records) && records.length > 0;
  } catch (err) {
    const code = err && err.code;
    if (code === 'ENOTFOUND' || code === 'ENODATA' || code === 'NXDOMAIN') return false;
    return true; // geçici hata → bloklama
  }
}

/**
 * Kayıt e-postasını çok-katmanlı doğrular.
 * @param {string} email  (önceden normalize edilmiş — trim+lowercase beklenir)
 * @param {object} [opts] { blockDisposable=true, extraBlocked=[], requireMx=false, resolveMx }
 * @returns {Promise<{ok:boolean, code?:string, message?:string}>}
 */
export async function validateRegistrationEmail(email, opts = {}) {
  const { blockDisposable = true, extraBlocked = [], requireMx = false, resolveMx } = opts;
  if (!isValidEmailFormat(email)) {
    return { ok: false, code: 'EMAIL_INVALID', message: 'Geçerli bir e-posta adresi girin.' };
  }
  if (blockDisposable && isDisposableEmail(email, extraBlocked)) {
    return { ok: false, code: 'EMAIL_DISPOSABLE', message: 'Geçici/tek-kullanımlık e-posta adresleri kabul edilmiyor. Lütfen kalıcı bir e-posta kullanın.' };
  }
  if (requireMx) {
    const ok = await hasMxRecord(emailDomain(email), { resolveMx });
    if (!ok) return { ok: false, code: 'EMAIL_NO_MX', message: 'Bu e-posta alan adı posta alamıyor görünüyor; adresi kontrol edin.' };
  }
  return { ok: true };
}

export default { isValidEmailFormat, emailDomain, isDisposableEmail, hasMxRecord, validateRegistrationEmail };
