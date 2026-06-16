/**
 * E-posta kayıt guard'ı — sahte/geçici e-postalara karşı çok-katmanlı savunma.
 *
 * Katmanlar (e-posta DOĞRULAMA akışının ÜSTÜNE — o zaten gerçek kutuya erişim ister):
 *   1) Format     — geçerli e-posta şekli.
 *   2) Disposable OFFLINE — `disposable-email-domains` (~121k domain, ağsız) + curated ek
 *      + `EXTRA_BLOCKED_EMAIL_DOMAINS`. Bilinen geçici sağlayıcıları anında reddeder.
 *   3) Disposable API (ops.) — validator.pizza (anahtarsız/ücretsiz): offline listenin
 *      KAÇIRDIĞI YENİ domainleri yakalar (statik liste yarışı kaybeder; örn. hotkev.com
 *      121k listede YOK ama API yakalıyor). FAIL-OPEN (API down/limit → meşru kullanıcı geçer).
 *   4) MX (ops.)   — domain mail alabiliyor mu (DNS).
 *
 * Yapılandırılabilir (env). SAF parçalar ağsız (test); API+MX enjekte edilebilir (fetchFn/resolveMx).
 */

import { promises as dnsPromises } from 'node:dns';
import { createRequire } from 'node:module';

// `disposable-email-domains` main'i index.json (düz JSON dizisi). ESM'de JSON import'u
// import-attribute ister; createRequire ile CJS require JSON'u doğal/güvenli parse eder.
const require = createRequire(import.meta.url);
const disposableDomainList = require('disposable-email-domains');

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

// Listede OLMAYAN ama gözle yakalanan YENİ geçici domainler (API kapalıyken de yakalansın).
// Yeni gördüklerini buraya VEYA EXTRA_BLOCKED_EMAIL_DOMAINS env'ine ekle.
const CURATED_EXTRA = [
  'hotkev.com', 'preparmy.com', 'temp-mail.io', 'tempmailo.com', 'mailpoof.com', 'inboxkitten.com',
  'tmpmail.org', 'tmpmail.net', 'tmpeml.com', 'minuteinbox.com', 'moakt.com',
];

// ~121k bilinen geçici domain (paket) + curated ek → Set (O(1) arama). Alt-domain suffix
// eşleşmesiyle (foo.mailinator.com) da yakalanır.
const DISPOSABLE_DOMAINS = new Set([
  ...(Array.isArray(disposableDomainList) ? disposableDomainList : []),
  ...CURATED_EXTRA,
].map((d) => String(d || '').toLowerCase().trim()).filter(Boolean));

export function isDisposableEmail(email, extraBlocked = []) {
  const d = emailDomain(email);
  if (!d) return false;
  if (DISPOSABLE_DOMAINS.has(d)) return true;
  const matches = (base) => d === base || d.endsWith(`.${base}`);
  // Alt-domain: parçaları geriye doğru dene (yalnız liste-üyesi tabanlar için hızlı).
  const parts = d.split('.');
  for (let i = 1; i < parts.length - 1; i += 1) {
    if (DISPOSABLE_DOMAINS.has(parts.slice(i).join('.'))) return true;
  }
  const extra = (Array.isArray(extraBlocked) ? extraBlocked : [])
    .map((x) => String(x || '').toLowerCase().trim()).filter(Boolean);
  return extra.some(matches);
}

const DEFAULT_API_URL = 'https://www.validator.pizza/email';

/**
 * Gerçek-zamanlı disposable kontrolü (validator.pizza; anahtarsız). Offline listenin
 * kaçırdığı YENİ domainleri yakalar. fetchFn enjekte edilebilir (test).
 * @returns {Promise<boolean|null>} true=disposable, false=değil, null=bilinmiyor (FAIL-OPEN)
 */
export async function checkDisposableViaApi(email, { fetchFn, apiUrl = DEFAULT_API_URL, timeoutMs = 4000, cache } = {}) {
  const e = String(email || '').trim().toLowerCase();
  if (!e) return null;
  const domain = emailDomain(e);
  const cacheKey = domain ? `disp:${domain}` : '';
  // Cache: aynı domaini tekrar sormayız → ücretsiz API rate-limit'i her kayıtta YEME.
  // (Yaygın meşru sağlayıcılar gmail/outlook bir kez sorulur, sonra cache'ten gelir.)
  if (cache?.get && cacheKey) {
    try { const hit = await cache.get(cacheKey); if (hit === true || hit === false) return hit; } catch { /* cache opsiyonel */ }
  }
  const doFetch = fetchFn || globalThis.fetch;
  if (typeof doFetch !== 'function') return null;
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await doFetch(`${apiUrl}/${encodeURIComponent(e)}`, controller ? { signal: controller.signal } : {});
    if (!res || !res.ok) return null; // 429/5xx/ağ → bilinmiyor → fail-open (cache'lenMEZ → tekrar denenir)
    const data = await res.json().catch(() => null);
    if (data && typeof data.disposable === 'boolean') {
      if (cache?.set && cacheKey) { try { await cache.set(cacheKey, data.disposable); } catch { /* best-effort */ } }
      return data.disposable;
    }
    return null;
  } catch {
    return null; // timeout/ağ hatası → fail-open
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Kayıt e-postasını çok-katmanlı doğrular.
 * @returns {Promise<{ok:boolean, code?:string, message?:string}>}
 */
export async function validateRegistrationEmail(email, opts = {}) {
  const {
    blockDisposable = true, extraBlocked = [], requireMx = false,
    useApi = false, apiUrl, fetchFn, resolveMx, cache, blockedDomainCheck,
  } = opts;

  if (!isValidEmailFormat(email)) {
    return { ok: false, code: 'EMAIL_INVALID', message: 'Geçerli bir e-posta adresi girin.' };
  }
  // Otomatik büyüyen kara liste (junk-cleanup silinen disposable domainleri ekler).
  if (typeof blockedDomainCheck === 'function') {
    try {
      if (await blockedDomainCheck(emailDomain(email))) {
        return { ok: false, code: 'EMAIL_BLOCKED', message: 'Geçici/tek-kullanımlık e-posta adresleri kabul edilmiyor. Lütfen kalıcı bir e-posta kullanın.' };
      }
    } catch { /* lookup opsiyonel; bloklamayı bozma */ }
  }
  if (blockDisposable && isDisposableEmail(email, extraBlocked)) {
    return { ok: false, code: 'EMAIL_DISPOSABLE', message: 'Geçici/tek-kullanımlık e-posta adresleri kabul edilmiyor. Lütfen kalıcı bir e-posta kullanın.' };
  }
  // Offline liste kaçırdıysa gerçek-zamanlı API (yeni domainler). Yalnız offline temizken çağrılır.
  if (blockDisposable && useApi) {
    const apiDisposable = await checkDisposableViaApi(email, { fetchFn, apiUrl, cache });
    if (apiDisposable === true) {
      return { ok: false, code: 'EMAIL_DISPOSABLE', message: 'Geçici/tek-kullanımlık e-posta adresleri kabul edilmiyor. Lütfen kalıcı bir e-posta kullanın.' };
    }
  }
  if (requireMx) {
    const ok = await hasMxRecord(emailDomain(email), { resolveMx });
    if (!ok) return { ok: false, code: 'EMAIL_NO_MX', message: 'Bu e-posta alan adı posta alamıyor görünüyor; adresi kontrol edin.' };
  }
  return { ok: true };
}

/**
 * Domain MX kaydı var mı. resolveMx enjekte edilebilir (test). NXDOMAIN → false;
 * GEÇİCİ DNS hatası → FAIL-OPEN (true).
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
    return true;
  }
}

export default {
  isValidEmailFormat, emailDomain, isDisposableEmail, checkDisposableViaApi, hasMxRecord, validateRegistrationEmail,
};
