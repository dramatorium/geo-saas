/**
 * GEO içerik-tekniği analizi — AI görünürlüğünü en çok artıran içerik desenlerinin
 * bir sayfada VAR olup olmadığını tespit eder ve eksikleri önerir.
 *
 * Kaynak: "GEO: Generative Engine Optimization" (Princeton/GaTech/AI2/IIT-Delhi, 2023)
 * + 2026 sektör pratiği. En etkili teknikler:
 *   - Kaynak gösterme (cite sources): düşük-sıralı sayfalarda +%115, genel +%30-40
 *   - İstatistik ekleme: +%41
 *   - Alıntı ekleme: +%28
 *   - SSS/soru-cevap: AI cevaplarının doğrudan alıntıladığı format
 *
 * SAF (ağsız, DB'siz) → kolay test. HTML alır; metin + yapı sinyallerini çıkarır.
 */

import * as cheerio from 'cheerio';

// %12, 12%, 1.200, 3,5 milyon gibi sayısal/oransal ifadeler.
const STAT_RE = /(\d+(?:[.,]\d+)?\s?%|%\s?\d+(?:[.,]\d+)?|\b\d{2,}(?:[.,]\d{3})*(?:[.,]\d+)?\b)/g;
// Kaynak/otorite ima eden ifadeler (TR + EN).
const CITE_PHRASE_RE = /(göre|kaynak|araştırma|çalışma|rapor|istatistik|according to|study|research|\bsource\b|report)/i;
// En az 12 karakterlik tırnaklı ifade = alıntı.
const QUOTE_RE = /[“"][^"”]{12,}[”"]/;

const WEIGHTS = { citations: 0.4, statistics: 0.3, quotations: 0.2, faq: 0.1 };

/** @param {string} html  Sayfa HTML'i. @returns {{score,grade,signals,recommendations,source}} */
export function analyzeGeoTechniques(html) {
  const $ = cheerio.load(String(html || ''));
  $('script, style, nav, footer, header, noscript').remove();
  const text = ($('body').text() || $.root().text() || '').replace(/\s+/g, ' ').trim();

  const externalLinks = $('a[href^="http"]').length;
  const blockquotes = $('blockquote, q').length;
  const faqSchema = $('[itemtype*="FAQPage"]').length > 0 || /faqpage/i.test($.html());
  const questionCount = (text.match(/\?/g) || []).length;

  const signals = {
    statistics: (text.match(STAT_RE) || []).length >= 2,
    citations: externalLinks >= 2 || CITE_PHRASE_RE.test(text),
    quotations: blockquotes > 0 || QUOTE_RE.test(text),
    faq: faqSchema || questionCount >= 3,
  };

  const score = Math.round(
    Object.entries(WEIGHTS).reduce((s, [k, w]) => s + (signals[k] ? w : 0), 0) * 100,
  );
  const grade = score >= 75 ? 'good' : score >= 40 ? 'warning' : 'critical';

  const recommendations = [];
  if (!signals.citations) recommendations.push('Kaynak gösterin: iddiaları adlı bir araştırma/otorite/yayına bağlayın — AI görünürlüğünü en çok artıran teknik (Princeton: +%115).');
  if (!signals.statistics) recommendations.push('İstatistik ekleyin: somut sayı/yüzde içeren cümleler kullanın (Princeton: +%41).');
  if (!signals.quotations) recommendations.push('Alıntı ekleyin: uzman/müşteri sözü veya tırnaklı ifade (Princeton: +%28).');
  if (!signals.faq) recommendations.push('SSS bölümü ekleyin: AI cevaplarının doğrudan alıntıladığı soru-cevap formatı.');

  return { score, grade, signals, recommendations, source: 'princeton-geo-2023' };
}

export default { analyzeGeoTechniques };
