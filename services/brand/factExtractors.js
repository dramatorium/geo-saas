/**
 * Metinden DETERMİNİSTİK olgu çıkarımı (telefon, e-posta, para, yüzde, yıl).
 *
 * Bu modül saf ve ağsızdır. Doğrulayıcı bunun üstünde çalışır.
 *
 * ⚠️ NEDEN "ÇIKAR VE KARŞILAŞTIR": doğrulamayı bir LLM"e sormak, uyduran
 *    sistemin kendi uydurmasını denetlemesi olurdu. Sayı, telefon ve tarih gibi
 *    mekanik olarak ÇIKARILABİLİR olgular mekanik olarak çıkarılıyor ve profille
 *    KARŞILAŞTIRILIYOR; burada olasılık yok.
 *
 * ⚠️ MEKANİK OLARAK ÇIKARILAMAYAN İDDİALAR (yeni hizmet, yeni sertifika, yeni
 *    kişi/marka) düz metinden güvenilir biçimde çıkarılamaz. Onlar için üretici
 *    katmanı yapılandırılmış bir `claims` bloğu BEYAN ETMEK ZORUNDA
 *    (services/brand/validator.js → checkDeclaredClaims). Prozadan tahmin etmek
 *    hem yanlış pozitif hem sessiz kaçak üretirdi; beyan ettirmek ikisini de
 *    kapatıyor.
 */

/** Türkiye ve uluslararası telefon kalıpları (gevşek; normalize ederek karşılaştırıyoruz). */
const PHONE_RE = /(?:\+?\d[\d\s().-]{8,}\d)/g;

const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;

/** Para: "1.250 TL", "1250TL", "₺1.250", "1.250,50 lira", "250 USD", "$250", "€250". */
const MONEY_RE = /(?:[₺$€£]\s?\d[\d.,]*)|(?:\d[\d.,]*\s?(?:tl|try|usd|eur|gbp|lira|dolar|euro|avro)\b)/gi;

/** Yüzde: "%20", "20%", "yüzde 20". */
const PERCENT_RE = /(?:%\s?\d{1,3}(?:[.,]\d+)?)|(?:\d{1,3}(?:[.,]\d+)?\s?%)|(?:yüzde\s+\d{1,3})/gi;

/** Dört haneli makul yıl. */
const YEAR_RE = /\b(1[89]\d{2}|20\d{2}|21\d{2})\b/g;

/**
 * KURULUŞ/DENEYİM iddiası taşıyan yıl kalıpları.
 * "1998'den beri", "1998 yılında kurulduk", "2010 yılından bu yana".
 */
const FOUNDING_YEAR_RE = /\b(1[89]\d{2}|20\d{2})\b\s*(?:['’]?[dt][ae]n\s+(?:beri|bu\s+yana|itibaren)|\s*yılında\s+kurul|\s*yılından\s+(?:beri|bu\s+yana))/gi;

/** "X yıldır", "X yıllık deneyim" — süre iddiası. */
const EXPERIENCE_YEARS_RE = /\b(\d{1,3})\s*(?:\+\s*)?(?:yıl(?:dır|lık)?)\b/gi;

/**
 * GARANTİ / KESİN SONUÇ iddiaları.
 *
 * ⚠️ Liste dar tutuldu, bilerek. "en iyi", "lider", "kaliteli" gibi öznel
 *    pazarlama sıfatları BURADA DEĞİL: onlar yasaklanacaksa markanın kendi
 *    `bannedPhrases` listesine girer. Burada yalnız ÖLÇÜLEBİLİR BİR SÖZ veren,
 *    yani hukuki/ticari yükümlülük doğuran kalıplar var.
 */
const GUARANTEE_PATTERNS = [
  /garanti\s*(?:ediyoruz|ederiz|veriyoruz|altında|li|si|niz)/i,
  /\bgaranti(?:si|niz|liyiz)?\b/i,
  /kesin\s+(?:sonuç|çözüm|başarı|netice)/i,
  /%\s?100\s+(?:başarı|memnuniyet|garanti|sonuç)/i,
  /(?:para|ücret)\s+iade/i,
  /\biade\s+garantisi\b/i,
  /sonuç\s+alamazsanız/i,
  /kesinlikle\s+(?:çözüyoruz|hallediyoruz|başarıyoruz)/i,
];

/** Rakamları normalize eder: yalnız haneler kalır. */
export function normalizePhone(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (digits.length < 7) return null;
  // Ülke kodu ve baştaki 0 farklarını yutmak için SON 10 haneyi karşılaştırıyoruz.
  // "+90 212 000 00 00", "0212 000 00 00" ve "212 000 00 00" aynı numaradır.
  return digits.slice(-10);
}

export function normalizeEmail(value) {
  const text = String(value || '').trim().toLowerCase();
  return text.includes('@') ? text : null;
}

/** Para tutarının sayısal değeri (binlik/ondalık ayırıcı farkına dayanıklı). */
export function normalizeMoney(value) {
  const raw = String(value || '').replace(/[^\d.,]/g, '');
  if (!raw) return null;
  // Son ayırıcı ondalıksa (ardından 1-2 hane) onu koru, diğerlerini at.
  const lastComma = raw.lastIndexOf(',');
  const lastDot = raw.lastIndexOf('.');
  const lastSep = Math.max(lastComma, lastDot);
  let normalized;
  if (lastSep !== -1 && raw.length - lastSep - 1 <= 2 && raw.length - lastSep - 1 >= 1) {
    normalized = `${raw.slice(0, lastSep).replace(/[.,]/g, '')}.${raw.slice(lastSep + 1)}`;
  } else {
    normalized = raw.replace(/[.,]/g, '');
  }
  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

export function extractPhones(text) {
  const out = new Map();
  for (const match of String(text || '').matchAll(PHONE_RE)) {
    const normalized = normalizePhone(match[0]);
    if (normalized && !out.has(normalized)) out.set(normalized, match[0].trim());
  }
  return [...out.entries()].map(([normalized, raw]) => ({ normalized, raw }));
}

export function extractEmails(text) {
  const out = new Map();
  for (const match of String(text || '').matchAll(EMAIL_RE)) {
    const normalized = normalizeEmail(match[0]);
    if (normalized && !out.has(normalized)) out.set(normalized, match[0].trim());
  }
  return [...out.entries()].map(([normalized, raw]) => ({ normalized, raw }));
}

export function extractMoney(text) {
  const out = new Map();
  for (const match of String(text || '').matchAll(MONEY_RE)) {
    const amount = normalizeMoney(match[0]);
    if (amount === null) continue;
    const key = String(amount);
    if (!out.has(key)) out.set(key, { amount, raw: match[0].trim() });
  }
  return [...out.values()];
}

export function extractPercents(text) {
  const out = new Map();
  for (const match of String(text || '').matchAll(PERCENT_RE)) {
    const digits = match[0].replace(/[^\d.,]/g, '').replace(',', '.');
    const value = Number(digits);
    if (!Number.isFinite(value)) continue;
    if (!out.has(String(value))) out.set(String(value), { value, raw: match[0].trim() });
  }
  return [...out.values()];
}

export function extractYears(text) {
  const out = new Set();
  for (const match of String(text || '').matchAll(YEAR_RE)) out.add(Number(match[1]));
  return [...out];
}

/** Yalnız KURULUŞ iddiası taşıyan yıllar (her yıl bir kuruluş yılı değildir). */
export function extractFoundingYears(text) {
  const out = new Set();
  for (const match of String(text || '').matchAll(FOUNDING_YEAR_RE)) out.add(Number(match[1]));
  return [...out];
}

/** "15 yıldır", "20 yıllık deneyim" gibi süre iddiaları. */
export function extractExperienceYears(text) {
  const out = new Set();
  for (const match of String(text || '').matchAll(EXPERIENCE_YEARS_RE)) {
    const value = Number(match[1]);
    if (Number.isFinite(value) && value > 0 && value < 200) out.add(value);
  }
  return [...out];
}

/** Garanti / kesin sonuç iddiası içeren parçalar. */
export function extractGuaranteeClaims(text) {
  const input = String(text || '');
  const hits = [];
  for (const pattern of GUARANTEE_PATTERNS) {
    const match = input.match(pattern);
    if (match) hits.push(match[0].trim());
  }
  return [...new Set(hits)];
}

/**
 * Metinde bir ifade geçiyor mu? Türkçe"ye duyarlı, aksana toleranslı arama.
 *
 * ⚠️ `toLowerCase()` DEĞİL `toLocaleLowerCase('tr')`: Türkçe"de "I" harfinin
 *    küçüğü "ı", "İ" harfinin küçüğü "i"dir. Varsayılan küçültme "İSTANBUL"u
 *    "i̇stanbul" yapar ve yasaklı ifade araması sessizce ıskalardı.
 */
export function containsPhrase(text, phrase) {
  const haystack = String(text || '').toLocaleLowerCase('tr').replace(/\s+/g, ' ');
  const needle = String(phrase || '').toLocaleLowerCase('tr').replace(/\s+/g, ' ').trim();
  if (!needle) return false;
  return haystack.includes(needle);
}

export default {
  normalizePhone,
  normalizeEmail,
  normalizeMoney,
  extractPhones,
  extractEmails,
  extractMoney,
  extractPercents,
  extractYears,
  extractFoundingYears,
  extractExperienceYears,
  extractGuaranteeClaims,
  containsPhrase,
};
