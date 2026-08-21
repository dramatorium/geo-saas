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

const LEGAL_TAIL_PATTERNS = [
  /\banonim\s+şirketi$/u,
  /\blimited\s+şirketi$/u,
  /\bltd\s+şti$/u,
  /\bltd$/u,
  /\bşti$/u,
  /\ba\s*ş$/u,
  /\bas$/u,
];

const GENERIC_FIRST_TOKENS = new Set([
  'ajans', 'akademi', 'anaokulu', 'avukat', 'banka', 'bilisim', 'bilişim',
  'cicek', 'çiçek', 'cicekcilik', 'çiçekçilik', 'danismanlik', 'danışmanlık',
  'dental', 'dis', 'diş', 'doktor', 'emlak', 'hastane', 'hotel', 'insaat',
  'inşaat', 'klinik', 'kolej', 'kuafor', 'kuaför', 'market', 'medikal',
  'mimarlik', 'mimarlık', 'mobilya', 'muhasebe', 'nakliyat', 'otel',
  'restoran', 'saglik', 'sağlık', 'sanayi', 'servis', 'sigorta', 'teknik',
  'ticaret', 'turizm', 'veteriner', 'yapi', 'yapı', 'yazilim', 'yazılım',
]);

function legalSuffixStrippedName(name) {
  let out = normalizeTr(name).replace(/\./g, ' ').replace(/\s+/g, ' ').trim();
  let changed = true;
  while (changed) {
    changed = false;
    for (const pattern of LEGAL_TAIL_PATTERNS) {
      const next = out.replace(pattern, '').replace(/\s+/g, ' ').trim();
      if (next !== out) {
        out = next;
        changed = true;
      }
    }
  }
  return out;
}

function brandNameVariants(names) {
  const variants = new Set();
  for (const name of names) {
    const clean = legalSuffixStrippedName(name);
    if (!clean) continue;
    variants.add(name);
    variants.add(clean);

    const tokens = clean.split(' ').filter(Boolean);
    if (tokens.length > 1 && tokens[0].length >= 4 && !GENERIC_FIRST_TOKENS.has(tokens[0])) {
      variants.add(tokens[0]);
    }
  }
  return [...variants].filter(Boolean);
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

/** Ad'ın cevap token'larındaki İLK geçiş indeksi (yoksa -1). phrasePresent ile aynı eşleşme. */
function firstNameTokenIndex(hayTokens, name) {
  const needle = tokenize(name);
  const n = needle.length;
  if (!n) return -1;
  const last = n - 1;
  for (let i = 0; i + n <= hayTokens.length; i += 1) {
    let ok = true;
    for (let j = 0; j < n; j += 1) {
      const match = j === last ? tokenMatches(hayTokens[i + j], needle[j]) : hayTokens[i + j] === needle[j];
      if (!match) { ok = false; break; }
    }
    if (ok) return i;
  }
  return -1;
}

/** Markanın yanıttaki SIRASI: kaç rakip ondan önce anılmış + 1. Anılmıyorsa null. */
function computePosition(answerTokens, brandNames, competitors) {
  let brandIdx = -1;
  for (const name of brandNames) {
    const idx = firstNameTokenIndex(answerTokens, name);
    if (idx >= 0 && (brandIdx === -1 || idx < brandIdx)) brandIdx = idx;
  }
  if (brandIdx === -1) return null;
  let ahead = 0;
  for (const c of competitors || []) {
    const idx = firstNameTokenIndex(answerTokens, c);
    if (idx >= 0 && idx < brandIdx) ahead += 1;
  }
  return ahead + 1;
}

// Sözlük-tabanlı duygu (TR+EN). HEURISTIK: kesin değil; yön gösterir. Negasyon
// (örn. "iyi değil") tam çözülmez — panelde "tahmini" diye gösterilir.
const POSITIVE_TERMS = [
  'en iyi', 'çok iyi', 'kaliteli', 'güçlü', 'lider', 'önde gelen', 'güvenilir',
  'başarılı', 'popüler', 'tavsiye', 'öneril', 'tercih edil', 'uygun fiyat',
  'hızlı', 'mükemmel', 'olumlu', 'avantaj', 'best', 'leading', 'top rated',
  'recommended', 'reliable', 'trusted', 'popular', 'high quality', 'excellent',
];
const NEGATIVE_TERMS = [
  'kötü', 'zayıf', 'sorunlu', 'şikayet', 'pahalı', 'yavaş', 'olumsuz',
  'güvenilmez', 'dezavantaj', 'başarısız', 'yetersiz', 'poor', 'bad', 'weak',
  'expensive', 'slow', 'negative', 'unreliable', 'complaint', 'drawback', 'worst',
];

/** Marka anılan yanıtın çevresindeki duygu: positive|neutral|negative (anılmıyorsa null). */
function mentionSentiment(answer, brandNames) {
  const norm = normalizeTr(answer);
  if (!norm) return null;
  // TÜM mention konumlarını topla (yalnız ilk `indexOf` değil): çoklu mention'da
  // sonraki bağlamlar da sayılır → tek-olumlu/sonradan-olumsuz gibi karışık yanıtlar
  // daha doğru sınıflanır. (Tek mention'da sonuç birebir aynı kalır.)
  const positions = [];
  for (const name of brandNames) {
    const term = normalizeTr(name);
    if (!term) continue;
    let idx = norm.indexOf(term);
    while (idx >= 0) {
      positions.push(idx);
      idx = norm.indexOf(term, idx + term.length);
    }
  }
  if (!positions.length) return null;
  let pos = 0; let neg = 0;
  for (const at of positions) {
    const window = norm.slice(Math.max(0, at - 140), at + 140);
    for (const t of POSITIVE_TERMS) if (window.includes(t)) pos += 1;
    for (const t of NEGATIVE_TERMS) if (window.includes(t)) neg += 1;
  }
  if (pos > neg) return 'positive';
  if (neg > pos) return 'negative';
  return 'neutral';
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
/**
 * ⚠️⚠️ ALGILAYICI SÜRÜMÜ. Bu dosyanın kuralları değişirse (kelime sınırı, ek
 *    toleransı, host eşleşmesi) AYNI cevap farklı `cited`/`mentioned` üretir,
 *    yani eski ölçümler yeni ölçümlerle KIYASLANAMAZ hâle gelir. Sürüm ölçümle
 *    birlikte kaydediliyor (`services/citation/protokol.js`); kuralları
 *    değiştiren bu sabiti de artırmak zorunda, yoksa geçmiş veri sessizce
 *    yorumlanamaz olur.
 */
export const ALGILAYICI_SURUMU = 'detect-v1';

export function detectBrand({ answer, sources = [], brand }) {
  const domain = (brand.domain || '').toLowerCase().replace(/^www\./, '');
  const names = brandNameVariants([brand.name, ...(brand.aliases || [])].filter(Boolean));
  const answerTokens = tokenize(answer);

  // cited? — domain herhangi bir kaynağın host'unda/title'ında geçiyor mu (host bazlı).
  const cited = Boolean(domain) && sources.some((s) => sourceMatchesDomain(s, domain));

  // mentioned? — marka adı/takma adı cevap metninde KELİME-SINIRI bazlı geçiyor mu.
  const mentioned = names.some((n) => mentionsName(answerTokens, n));

  // hangi rakipler geçmiş? (aynı kelime-sınırı mantığı)
  const competitorsFound = (brand.competitors || []).filter((c) => mentionsName(answerTokens, c));

  // C2 — yanıt-içi konum (rakiplere göre sıra) + marka çevresi duygusu (heuristik).
  const position = computePosition(answerTokens, names, brand.competitors || []);
  const sentiment = mentioned ? mentionSentiment(answer, names) : null;
  // G1 — rakip-başına duygu: AI rakipleri nasıl anlatıyor (senden daha olumlu mu?).
  const competitorSentiment = competitorsFound.map((c) => ({ name: c, sentiment: mentionSentiment(answer, [c]) }));

  return { cited, mentioned, competitorsFound, position, sentiment, competitorSentiment };
}

export default { detectBrand, ALGILAYICI_SURUMU };
