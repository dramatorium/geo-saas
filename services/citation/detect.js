/**
 * Citation Engine — Tespit (v1)
 *
 * Bir AI cevabı + kaynak listesi verildiğinde, markanın:
 *   - cited     : domaini kaynaklar arasında geçiyor mu? (en güçlü sinyal)
 *   - mentioned : adı/takma adı cevap metninde geçiyor mu?
 *   - competitorsFound : hangi rakip markalar geçmiş?
 * sorularını deterministik olarak yanıtlar.
 *
 * v1 iyileştirmeleri (v0 alt-dize eşleşmesinin yanlış pozitiflerini kapatır):
 *   - Anılma artık KELİME-SINIRI bazlı: "Acme" → "Acme'nin"/"Acmeyi"/"Acme'de"
 *     yakalanır ama "Acmexyz" YAKALANMAZ. Türkçe çekim ekleri için sınırlı ek
 *     toleransı (curated suffix listesi) + çok kelimeli ad desteği.
 *   - cited artık host bazlı: "notacme.com", "acme.com" ile eşleşmez (alt-dize
 *     değil; tam host veya alt-alan adı).
 * Public API (normalizeTr, domainOf, detectBrand) korunur.
 */

/** Türkçe-duyarlı normalizasyon: küçük harf + sadece harf/rakam/boşluk/nokta. */
function normalizeTr(value) {
  return String(value || '')
    .toLocaleLowerCase('tr-TR')
    .replace(/[^\p{L}\p{N}\s.]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Bir metin/URL içinden ilk alan adını ayıklar (www. atılır). */
function domainOf(text) {
  const match = String(text || '').match(/([a-z0-9-]+\.)+[a-z]{2,}/i);
  return match ? match[0].toLowerCase().replace(/^www\./, '') : '';
}

/** URL'den hostname (www. atılır); parse edilemezse domainOf'a düşer. */
function hostOf(uri) {
  try {
    return new URL(String(uri)).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return domainOf(uri);
  }
}

// Türkçe çekim ekleri (apostrofsuz yazılan adlara eklenenleri yakalamak için).
// "Acmeyi"→acme+yi yakalanır; "Acmexyz"→acme+xyz yakalanmaz (xyz ek değil).
const TR_SUFFIXES = new Set([
  // belirtme (accusative)
  'i', 'ı', 'u', 'ü', 'yi', 'yı', 'yu', 'yü',
  // yönelme (dative)
  'e', 'a', 'ye', 'ya',
  // bulunma (locative)
  'de', 'da', 'te', 'ta',
  // ayrılma (ablative)
  'den', 'dan', 'ten', 'tan',
  // tamlayan (genitive)
  'in', 'ın', 'un', 'ün', 'nin', 'nın', 'nun', 'nün',
  // araç (instrumental)
  'le', 'la', 'yle', 'yla', 'ile',
  // çoğul + çoğul-çekim
  'ler', 'lar', 'leri', 'ları', 'lerin', 'ların',
  'lerde', 'larda', 'lerden', 'lardan', 'lere', 'lara',
  // iyelik
  'si', 'sı', 'su', 'sü',
]);

/** Normalize edip boşluğa göre token'lara ayırır. */
function tokenize(value) {
  return normalizeTr(value).split(' ').filter(Boolean);
}

/**
 * Bir cevap-token'ı bir ad-token'ıyla eşleşiyor mu?
 * Tam eşleşme VEYA ad + geçerli Türkçe ek (curated liste). Kısa adlarda (<3)
 * ek toleransı yok (gürültüyü önler).
 */
function tokenMatches(hayToken, needleToken) {
  if (hayToken === needleToken) return true;
  if (needleToken.length < 3) return false;
  if (!hayToken.startsWith(needleToken)) return false;
  return TR_SUFFIXES.has(hayToken.slice(needleToken.length));
}

/**
 * needle token dizisi, hay token dizisinde BİTİŞİK alt-dizi olarak geçiyor mu?
 * Son token ek-toleranslı; önceki token'lar tam eşleşme.
 */
function phrasePresent(hayTokens, needleTokens) {
  const n = needleTokens.length;
  if (!n) return false;
  const last = n - 1;
  for (let i = 0; i + n <= hayTokens.length; i += 1) {
    let ok = true;
    for (let j = 0; j < n; j += 1) {
      const match = j === last
        ? tokenMatches(hayTokens[i + j], needleTokens[j])
        : hayTokens[i + j] === needleTokens[j];
      if (!match) {
        ok = false;
        break;
      }
    }
    if (ok) return true;
  }
  return false;
}

/** Ad (tek/çok kelimeli) cevap token'larında kelime-sınırı bazlı geçiyor mu? */
function mentionsName(answerTokens, name) {
  const needle = tokenize(name);
  return needle.length > 0 && phrasePresent(answerTokens, needle);
}

/** Bir kaynak (uri/title) markanın domain'iyle host bazlı eşleşiyor mu? */
function sourceMatchesDomain(source, domain) {
  if (!domain) return false;
  const host = hostOf(source.uri || '');
  if (host && (host === domain || host.endsWith(`.${domain}`))) return true;
  const titleDomain = domainOf(source.title);
  if (titleDomain && (titleDomain === domain || titleDomain.endsWith(`.${domain}`))) return true;
  return false;
}

/**
 * Markanın bir cevapta görünürlüğünü tespit eder.
 * @param {object} args
 * @param {string} args.answer
 * @param {Array<{uri:string,title:string}>} [args.sources]
 * @param {{ name:string, domain?:string, aliases?:string[], competitors?:string[] }} args.brand
 * @returns {{ cited:boolean, mentioned:boolean, competitorsFound:string[] }}
 */
export function detectBrand({ answer, sources = [], brand }) {
  const domain = (brand.domain || '').toLowerCase().replace(/^www\./, '');
  const names = [brand.name, ...(brand.aliases || [])].filter(Boolean);
  const answerTokens = tokenize(answer);

  // cited? — domain herhangi bir kaynağın host'unda/title'ında geçiyor mu (host bazlı).
  const cited = Boolean(domain) && sources.some((s) => sourceMatchesDomain(s, domain));

  // mentioned? — marka adı/takma adı cevap metninde KELİME-SINIRI bazlı geçiyor mu.
  const mentioned = names.some((n) => mentionsName(answerTokens, n));

  // hangi rakipler geçmiş? (aynı kelime-sınırı mantığı)
  const competitorsFound = (brand.competitors || []).filter((c) => mentionsName(answerTokens, c));

  return { cited, mentioned, competitorsFound };
}

export default { detectBrand };
