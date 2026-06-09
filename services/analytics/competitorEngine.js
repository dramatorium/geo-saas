/**
 * Competitor Comparison Engine — "Sales Closer".
 *
 * Müşterinin yanı sıra rakipleri de denetler ve Görünürlük Açığı (Visibility
 * Gap) üretir: müşteri skoru - rakip ortalaması. Mevcut deterministik GEO
 * skorlama motorunu (geoScoringEngine) yeniden kullanır.
 */

import { safeGet } from '../ssrfGuard.js';
import { htmlWithRenderFallback } from '../render/renderClient.js';
import { calculateGeoScore } from '../geoScoringEngine.js';
import logger from '../logger.js';

/** Tek bir URL için "Light Audit": HTML çek + GEO skorla. Hata -> skor 0. */
async function lightAudit(url) {
  try {
    // SSRF: redirect & DNS-rebinding korumalı fetch
    const res = await safeGet(url, {
      timeout: 8000,
      maxRedirects: 5,
      responseType: 'text',
      validateStatus: (s) => s >= 200 && s < 400,
      headers: { 'User-Agent': 'GEO-SaaS-CompetitorAudit/1.0', Accept: 'text/html' },
    });
    const rawHtml = typeof res.data === 'string' ? res.data : String(res.data ?? '');
    const html = await htmlWithRenderFallback(url, rawHtml);
    const report = calculateGeoScore(url, html);
    return { url, score: report.globalScore, grade: report.grade, fetched: true };
  } catch (err) {
    logger.warn('[competitor] light audit başarısız', { url, error: err.code || err.message });
    return { url, score: 0, grade: 'F', fetched: false, error: err.code || err.message };
  }
}

/**
 * Müşteri + en fazla 3 rakip için karşılaştırma çalıştırır.
 * @param {{ clientUrl:string, competitors?:string[] }} args
 */
export async function runComparison({ clientUrl, competitors = [] }) {
  const top = competitors.filter(Boolean).slice(0, 3);

  const client = await lightAudit(clientUrl);

  const competitorResults = [];
  for (const u of top) {
    // Seri çalıştır (rate-limit dostu).
    // eslint-disable-next-line no-await-in-loop
    competitorResults.push(await lightAudit(u));
  }

  const scored = competitorResults.filter((c) => c.fetched);
  const competitorAverage = scored.length
    ? Math.round((scored.reduce((a, c) => a + c.score, 0) / scored.length) * 100) / 100
    : 0;
  const visibilityGap = Math.round((client.score - competitorAverage) * 100) / 100;

  return {
    clientScore: client.score,
    competitorAverage,
    visibilityGap,
    client,
    competitors: competitorResults,
  };
}

export default { runComparison };
