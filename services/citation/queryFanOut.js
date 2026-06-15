/**
 * Query fan-out / alt-soru kapsama analizi (D2).
 *
 * 2026 bulgusu: Google AI Mode (ve LLM'ler) bir sorguyu eşzamanlı ALT-SORULARA
 * böler (query fan-out) ve cevabı bu niyet ağından kurar. İçerik tek anahtarı değil,
 * alt-soruları kapsamazsa AI sayfayı atlar. Bu modül her hedef sorgu için olası
 * alt-soruları (fiyat/kriter/güven/konum/süreç…) türetir ve markanın BİLİNEN içeriğinin
 * (FAQ + hizmetler + tracked sorgular) bunları kapsayıp kapsamadığını ölçer → eksik
 * alt-sorular = içerik boşluğu.
 *
 * DÜRÜST: kapsama, markanın BİLDİĞİMİZ içerik yüzeyine göredir (tam site taraması değil);
 * "kapsamıyor olabilirsin" diye sunulur. SAF: ağsız, DB'siz, deterministik.
 */

function norm(value) {
  return String(value || '')
    .toLocaleLowerCase('tr')
    .replace(/[^\p{L}\p{N}\s.,/₺]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Sorgudan çekirdek konuyu çıkarmak için atılacak fan-out/stop kelimeleri.
const STOP = new Set([
  'en', 'iyi', 'öner', 'önerir', 'tavsiye', 'eder', 'misin', 'mi', 'mı', 'mu', 'mü',
  'hangisi', 'hangi', 'nasıl', 'nerede', 'ne', 'kadar', 'için', 'bir', 've', 'ile',
]);

function coreTopic(query, sector) {
  const tokens = norm(query).split(' ').filter((t) => t && !STOP.has(t));
  const core = tokens.join(' ').trim();
  return core || norm(sector) || 'hizmet';
}

// Alt-soru şablonları (TR fan-out niyetleri) + her birini kapsayan anahtar kelimeler.
const TEMPLATES = [
  { intent: 'price', label: 'Fiyat', build: (c) => `${c} fiyatları ne kadar?`, kw: ['fiyat', 'ücret', 'tl', '₺', 'maliyet', 'kaç para', 'tarife'] },
  { intent: 'criteria', label: 'Seçim kriterleri', build: (c) => `${c} seçerken nelere dikkat edilmeli?`, kw: ['dikkat', 'kriter', 'seçerken', 'nelere', 'nasıl seç'] },
  { intent: 'reviews', label: 'Güven / yorum', build: (c) => `${c} güvenilir mi, yorumlar nasıl?`, kw: ['yorum', 'güvenilir', 'puan', 'referans', 'memnuniyet', 'değerlendirme', 'müşteri'] },
  { intent: 'location', label: 'Konum', build: (c, city) => (city ? `${city} ${c} nerede bulunur?` : `${c} nerede bulunur?`), kw: ['adres', 'nerede', 'konum', 'bölge', 'şehir', 'hizmet bölge'] },
  { intent: 'process', label: 'Süreç / süre', build: (c) => `${c} ne kadar sürer, süreç nasıl işler?`, kw: ['süre', 'sürer', 'teslimat', 'aşama', 'süreç', 'gün', 'randevu'] },
  { intent: 'howto', label: 'Nasıl', build: (c) => `${c} nasıl alınır/yapılır?`, kw: ['nasıl', 'adım', 'rehber', 'başvuru'] },
];

/**
 * Bir sorgunun olası fan-out alt-sorularını üretir (SAF).
 * @returns {Array<{intent,label,question,kw:string[]}>}
 */
export function buildQueryFanOut(query, { sector = '', city = '' } = {}) {
  const core = coreTopic(query, sector);
  const cityN = norm(city);
  return TEMPLATES.map((t) => ({
    intent: t.intent,
    label: t.label,
    question: t.build(core, cityN).replace(/\s+/g, ' ').trim(),
    kw: cityN && t.intent === 'location' ? [...t.kw, cityN] : t.kw,
  }));
}

/**
 * Fan-out alt-sorularının markanın bilinen içeriğinde (corpus) kapsanıp kapsanmadığı.
 * @param {string} query
 * @param {string} corpusText  FAQ + hizmetler + tracked sorgular birleşimi
 * @returns {{query, fanOut:Array<{intent,label,question,covered}>, total, coveredCount, coverageRate, missing:Array}}
 */
export function analyzeFanOutCoverage(query, corpusText, { sector = '', city = '' } = {}) {
  const corpus = norm(corpusText);
  const fan = buildQueryFanOut(query, { sector, city });
  const fanOut = fan.map((f) => ({
    intent: f.intent,
    label: f.label,
    question: f.question,
    covered: Boolean(corpus) && f.kw.some((k) => k && corpus.includes(norm(k))),
  }));
  const coveredCount = fanOut.filter((f) => f.covered).length;
  const total = fanOut.length;
  return {
    query,
    fanOut,
    total,
    coveredCount,
    coverageRate: total ? Math.round((coveredCount / total) * 100) / 100 : 0,
    missing: fanOut.filter((f) => !f.covered).map((f) => ({ intent: f.intent, label: f.label, question: f.question })),
  };
}

export default { buildQueryFanOut, analyzeFanOutCoverage };
