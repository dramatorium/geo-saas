/**
 * Üstel backoff'lu yeniden deneme — dış-çağrı dayanıklılığı (LLM/SerpApi).
 * Geçici hatalarda (429 / 5xx / timeout / ağ) baseDelay*2^n bekleyip tekrar dener;
 * kalıcı hatalarda hemen fırlatır. `sleep` enjekte edilebilir → test ağsız + hızlı.
 *
 * Saf + bağımsız (DB/log yok); çağıran tarafın hata yutması kendi sorumluluğunda.
 */

/** Hata geçici mi (yeniden denenebilir mi)? Status/code/mesaj örüntüsünden karar verir. */
export function isTransientError(err) {
  if (!err) return false;
  // insufficient_quota = KALICI (fatura/plan kotası bitti). OpenAI bunu 429 ile döner
  // ama tekrar denemek FAYDASIZ (boş istek + ~1.2s gecikme israfı) → aşağıdaki 'quota'
  // transient regex'inden ve 429 kontrolünden ÖNCE non-retryable ele.
  const qCode = String(err.code || err.error?.code || err.response?.data?.error?.code || '').toLowerCase();
  const qType = String(err.type || err.error?.type || err.response?.data?.error?.type || '').toLowerCase();
  if (qCode === 'insufficient_quota' || qType === 'insufficient_quota'
      || String(err.message || '').toLowerCase().includes('insufficient_quota')) {
    return false;
  }
  const status = err.status || err.statusCode || err.response?.status || 0;
  if (status === 429 || (status >= 500 && status < 600)) return true;
  const code = String(err.code || '');
  if (['ETIMEDOUT', 'ECONNRESET', 'ECONNREFUSED', 'EAI_AGAIN', 'ENETUNREACH', 'ECONNABORTED'].includes(code)) return true;
  const msg = String(err.message || '').toLowerCase();
  return /timeout|timed out|rate.?limit|too many requests|quota|\b429\b|\b503\b|temporar/.test(msg);
}

/**
 * Sağlayıcının "şu kadar bekle" dediği süre (ms). Söylemediyse `null`.
 *
 * ⚠️⚠️ BU BİLGİ ESKİDEN KAYBOLUYORDU (2026-09-06). `Retry-After` yalnız
 *    `services/citation/gemini.js` içindeki İÇ döngüde okunuyordu; atıf
 *    taraması o döngüyü kapatınca (tekrar politikası tek katmana indi) başlık
 *    tamamen okunmaz hâle gelecekti. Sağlayıcı bize kaç saniye susmamızı
 *    söylüyorsa, kör üstel backoff'tan DAHA İYİ bir bilgidir.
 *
 * ⚠️ Hem sayı (saniye) hem HTTP-date biçimi kabul ediliyor; RFC 9110 ikisine de
 *    izin veriyor ve sağlayıcılar arasında biçim tutarlı değil.
 */
export function retryAfterMs(err) {
  const basliklar = err?.response?.headers || {};
  const ham = basliklar['retry-after'] ?? basliklar['Retry-After'];
  if (ham === undefined || ham === null || ham === '') return null;
  const saniye = Number(ham);
  if (Number.isFinite(saniye)) return saniye > 0 ? saniye * 1000 : null;
  const an = Date.parse(String(ham));
  if (!Number.isFinite(an)) return null;
  const fark = an - Date.now();
  return fark > 0 ? fark : null;
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * fn'i en fazla (retries+1) kez dener. Yalnız shouldRetry(err) true ise tekrar.
 * @returns fn'in çözümü; tüm denemeler tükenirse SON hatayı fırlatır.
 */
export async function withRetry(fn, {
  retries = 2,
  baseDelayMs = 300,
  maxDelayMs = 20_000,
  shouldRetry = isTransientError,
  sleep = defaultSleep,
} = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await fn(attempt);
    } catch (err) {
      lastErr = err;
      if (attempt >= retries || !shouldRetry(err)) break;
      /* Kendi üstel beklememiz tavanla sınırlanıyor: uzun bir tarama içinde tek
         bir çağrı için dakikalarca beklemek, ölçümü kurtarmaz, yalnız geciktirir. */
      const ustel = Math.min(baseDelayMs * (2 ** attempt), maxDelayMs);
      const sunucununDedigi = retryAfterMs(err);
      /* ⚠️⚠️ SAĞLAYICI TAVANDAN UZUN BEKLEME İSTİYORSA HİÇ TEKRAR ETMİYORUZ.
         "Bize 90 saniye sus" denmişken 20 saniye sonra tekrar vurmak, hız
         sınırını uzatmaktan başka bir işe yaramaz; asıl sorumluluğumuz
         ölçemediğimizi DÜRÜSTÇE bildirmek (`coverage.failedEngines`), sağlayıcıyı
         zorlamak değil. Kısa kesip hatayı fırlatıyoruz. */
      if (sunucununDedigi !== null && sunucununDedigi > maxDelayMs) break;
      /* Sağlayıcı bizden DAHA KISA beklememizi istese bile üstel süre korunuyor:
         baskıyı azaltmak isteyen taraf biziz ve erken dönmenin kazancı yok. */
      await sleep(sunucununDedigi === null ? ustel : Math.max(sunucununDedigi, ustel));
    }
  }
  throw lastErr;
}

export default { withRetry, isTransientError, retryAfterMs };
