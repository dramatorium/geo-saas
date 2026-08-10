/**
 * Olgusal doğruluk / halüsinasyon monitörü (D1).
 *
 * AI yanıtlarındaki marka iddialarını, tenant'ın DOĞRULANMIŞ verisiyle karşılaştırır
 * ve çelişkileri işaretler — "AI seni yanlış anlatıyor olabilir". Rakiplerin yapmadığı,
 * "doğrulanmış GEO" kamasını OLGUSAL DOĞRULUK boyutuna taşıyan katman.
 *
 * DÜRÜSTLÜK: yalnız doğrulanabilir tenant verisinden (kuruluş yılı, Google puanı,
 * sektör terimleri); UYDURMA yok. Heuristik olduğu için iddialar "kesin hata" değil
 * "doğrulanmalı/olası" diye sunulur (yanlış-pozitif riskine karşı şeffaf). Sinyali
 * yüksek-hassasiyetli tutar (emin değilse işaretlemez).
 *
 * SAF: ağsız, DB'siz → kolay test.
 */

function norm(value) {
  return String(value || '')
    .toLocaleLowerCase('tr')
    .replace(/[^\p{L}\p{N}\s.,/]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const FOUNDING_CONTEXT_RE = /(kuruldu|kurulmuş|kurulan|kuruluş|founded|established|since|faaliyete)/i;
const YEAR_RE = /\b(?:19|20)\d{2}\b/g;
const RATING_RE = /(\d(?:[.,]\d)?)\s*(?:\/\s*5|puan|yıldız|star|stars|rating|üzerinden)/i;
const CONTEXT_MISMATCH_MIN_LEN = 240; // kısa anılmalarda bağlam-uyuşmazlığı işaretleme

/**
 * Tenant'tan doğrulanabilir gerçekler kümesi (SAF).
 * @returns {{name,foundingYear,rating,city,sectorTerms:string[],hasAny:boolean}}
 */
export function buildFactSet(tenant) {
  const sectorTerms = [
    norm(tenant?.businessType),
    ...((Array.isArray(tenant?.industryKeywords) ? tenant.industryKeywords : []).map(norm)),
  ].filter((t) => t && t.length >= 3);
  const foundingYear = Number(tenant?.foundingYear);
  const rating = typeof tenant?.googleRating === 'number' ? tenant.googleRating : null;
  return {
    name: tenant?.name || '',
    foundingYear: Number.isFinite(foundingYear) && foundingYear > 1900 ? foundingYear : null,
    rating,
    city: norm(tenant?.city),
    sectorTerms: [...new Set(sectorTerms)],
    hasAny: Boolean((Number.isFinite(foundingYear) && foundingYear > 1900) || rating != null || sectorTerms.length),
  };
}

/**
 * Bir AI yanıtını tenant gerçekleriyle karşılaştırır → olası tutarsızlık bayrakları.
 * @param {string} answer
 * @param {object} factSet  buildFactSet çıktısı
 * @param {{mentioned?:boolean}} opts  marka yanıtta geçiyor mu (geçmiyorsa iddia markaya ait değildir)
 * @returns {Array<{type,confidence,message,claim?,expected?}>}
 */
export function checkAnswerFactuality(answer, factSet, { mentioned = true } = {}) {
  const flags = [];
  const text = String(answer || '');
  if (!text || !factSet || !factSet.hasAny || !mentioned) return flags;
  const low = norm(text);
  const year = new Date().getFullYear();

  // 1) Kuruluş yılı (yüksek hassasiyet): kuruluş bağlamında farklı bir yıl.
  if (factSet.foundingYear && FOUNDING_CONTEXT_RE.test(text)) {
    const years = (text.match(YEAR_RE) || []).map(Number).filter((y) => y >= 1900 && y <= year);
    const wrong = years.find((y) => Math.abs(y - factSet.foundingYear) >= 1);
    if (wrong) {
      flags.push({
        type: 'founding_year', confidence: 'medium', claim: String(wrong), expected: String(factSet.foundingYear),
        message: `AI kuruluş yılını ${wrong} gösteriyor olabilir; doğrusu ${factSet.foundingYear}.`,
      });
    }
  }

  // 2) Google puanı (yüksek hassasiyet): farklı bir puan değeri.
  if (factSet.rating != null) {
    const m = text.match(RATING_RE);
    if (m) {
      const claimed = Number(String(m[1]).replace(',', '.'));
      if (Number.isFinite(claimed) && claimed <= 5 && Math.abs(claimed - factSet.rating) > 0.3) {
        flags.push({
          type: 'rating', confidence: 'medium', claim: String(claimed), expected: String(factSet.rating),
          message: `AI puanını ${claimed} gösteriyor olabilir; doğrusu ${factSet.rating}.`,
        });
      }
    }
  }

  // 3) Bağlam uyuşmazlığı (düşük güven, yüksek recall): marka anılıyor ama hiçbir
  //    sektör terimi yanıtta yok → AI farklı bir işletmeyle karıştırıyor olabilir.
  if (factSet.sectorTerms.length && text.length >= CONTEXT_MISMATCH_MIN_LEN) {
    const anySector = factSet.sectorTerms.some((t) => low.includes(t));
    if (!anySector) {
      flags.push({
        type: 'context_mismatch', confidence: 'low',
        message: 'AI markayı iş kolunla ilişkilendirmiyor olabilir (aynı adlı farklı işletmeyle karıştırma riski).',
      });
    }
  }

  return flags;
}

const FLAG_WEIGHT = { founding_year: 3, rating: 3, location: 2, context_mismatch: 1 };
const FLAG_LABEL = {
  founding_year: 'Kuruluş yılı', rating: 'Google puanı', location: 'Konum', context_mismatch: 'Bağlam uyuşmazlığı',
};

/**
 * Koşulardaki factFlags'i özetler → tür kırılımı + en önemli örnek + alarm.
 * @param {Array} runs  metric.selfMentions.runs (factFlags içerir)
 */
export function summarizeFactuality(runs = []) {
  const list = Array.isArray(runs) ? runs : [];
  const byType = {};
  let flaggedRuns = 0;
  let measuredRuns = 0;
  let sample = null;
  let bestWeight = -1;

  for (const run of list) {
    if (!(run && (run.visible || run.mentioned || run.cited))) continue;
    measuredRuns += 1;
    const flags = Array.isArray(run.factFlags) ? run.factFlags : [];
    if (!flags.length) continue;
    flaggedRuns += 1;
    for (const f of flags) {
      byType[f.type] = (byType[f.type] || 0) + 1;
      const weight = (FLAG_WEIGHT[f.type] || 0) + (f.confidence === 'medium' ? 1 : 0);
      if (weight > bestWeight) {
        bestWeight = weight;
        sample = { type: f.type, message: f.message, query: run.query, engine: run.engineLabel || run.engine || null, confidence: f.confidence };
      }
    }
  }

  const flagTypes = Object.entries(byType)
    .map(([type, count]) => ({ type, label: FLAG_LABEL[type] || type, count }))
    .sort((a, b) => b.count - a.count);

  return {
    measuredRuns,
    flaggedRuns,
    flagTypes,
    sample,
    alarm: flaggedRuns > 0,
    source: 'fact-check-heuristic',
  };
}

export default { buildFactSet, checkAnswerFactuality, summarizeFactuality };
