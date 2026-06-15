/**
 * İçerik brief / topic-cluster üreteci (G3) — D2 fan-out'un üstüne.
 *
 * D2 bir sorgunun alt-sorularını + kapsamasını ölçüyor. Bu modül onu EYLEME dönük
 * bir SAYFA İSKELETİNE çevirir: pillar başlık + sıralı H2 bölümleri (her fan-out
 * niyeti bir bölüm) + hangi bölüm zaten kapsanmış/eksik + önerilen SSS + schema
 * ipuçları. "Tek taslak" yerine sistematik konu kümesi (topic cluster) planı —
 * içerik-taslağı hattına girdi olur.
 *
 * DÜRÜST: iskelet, gerçek fan-out + mevcut içerik kapsamasından türer; uydurma
 * içerik/iddia yok (yalnız "şu başlıkları yaz" planı). SAF: ağsız, DB'siz.
 */

import { buildQueryFanOut } from '../citation/queryFanOut.js';

// Fan-out niyeti → H2 başlığı + yazara kısa yönlendirme.
const SECTION = {
  price: { heading: 'Fiyatlar ve maliyet', guidance: 'Net fiyat aralığı/başlangıç fiyatı + neyin dahil olduğu (uydurma fiyat YOK; gerçek bilgi).' },
  criteria: { heading: 'Nasıl seçilir — karar kriterleri', guidance: 'Bu kategoride doğru seçimi yaparken bakılacak somut kriterler (hız, güven, kapsam).' },
  reviews: { heading: 'Güvenilirlik, yorumlar ve referanslar', guidance: 'Gerçek müşteri yorumu/puanı + güven sinyalleri (sertifika, garanti).' },
  location: { heading: 'Konum ve hizmet bölgesi', guidance: 'Hizmet verilen şehir/semtler + adres/iletişim (yerel AEO).' },
  process: { heading: 'Süreç ve teslimat süresi', guidance: 'Adım adım süreç + tipik süre/teslimat — net beklenti.' },
  howto: { heading: 'Adım adım nasıl yapılır/alınır', guidance: 'Sıralı adımlar (HowTo şemasına da uygun) + ipuçları.' },
};

function cap(value) {
  const s = String(value || '').trim();
  return s ? s.charAt(0).toLocaleUpperCase('tr') + s.slice(1) : s;
}

/**
 * @param {string} query
 * @param {object} opts
 * @param {string} [opts.sector]
 * @param {string} [opts.city]
 * @param {object} [opts.coverage]  analyzeFanOutCoverage çıktısı (covered bayrakları için)
 * @returns {{query, pillarTitle, sections, total, coveredCount, missing, suggestedFaq, schemaHints, note}}
 */
export function buildContentBrief(query, { sector = '', city = '', coverage = null } = {}) {
  const fan = (coverage && Array.isArray(coverage.fanOut) && coverage.fanOut.length)
    ? coverage.fanOut
    : buildQueryFanOut(query, { sector, city }).map((f) => ({ ...f, covered: false }));

  const sections = fan.map((f) => ({
    intent: f.intent,
    heading: SECTION[f.intent]?.heading || f.label || f.question,
    question: f.question,
    covered: Boolean(f.covered),
    guidance: SECTION[f.intent]?.guidance || 'Bu alt-soruyu doğrudan ve net cevapla.',
  }));

  const topic = cap(sector || query);
  return {
    query,
    pillarTitle: `${topic}: "${query}" için kapsamlı rehber`,
    sections,
    total: sections.length,
    coveredCount: sections.filter((s) => s.covered).length,
    missing: sections.filter((s) => !s.covered).map((s) => s.heading),
    suggestedFaq: fan.map((f) => f.question),
    schemaHints: ['FAQPage (SSS bölümü için)', 'Article (yazar + yayın tarihi)', 'BreadcrumbList'],
    note: 'Eksik (○) bölümleri ekleyince sayfa, sorgunun tüm alt-niyet ağını kapsar → AI fan-out\'ta seni daha çok seçer. Gerçek bilgiyle doldur; uydurma yok.',
  };
}

export default { buildContentBrief };
