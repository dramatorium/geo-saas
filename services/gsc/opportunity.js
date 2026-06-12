/**
 * CTR-açığı fırsat radarı (RoiGeo fikri) — SAF, ağsız, deterministik.
 *
 * GSC Search Analytics sorgu satırlarından (GscConnection.lastResult.searchPerformance.queries;
 * services/gsc/client.js `buildSearchPerformance` üretir: {query,clicks,impressions,ctr,position})
 * "hızlı kazanım" fırsatlarını skorlar:
 *   - sayfa ZATEN makul sırada (pozisyon ~5-15: ilk sayfa dibi / ikinci sayfa başı),
 *   - YÜKSEK gösterim alıyor,
 *   - ama CTR pozisyona göre BEKLENENİN altında.
 * → Sıralama zaten var; başlık/snippet/schema ile tıklama kazanmak hızlı ve düşük risklidir.
 *
 * Skor = gösterim × (beklenen CTR − gerçek CTR) = "masada kalan" potansiyel ek tıklama.
 * GSC bağlı değil / veri yoksa → boş sonuç (TAMAMEN sessiz; asla fırlatmaz).
 */

const POSITION_MIN = 5; // 1-4 zaten iyi tıklanır → "hızlı kazanım" değil
const POSITION_MAX = 15; // 16+ için önce sıralama gerekir → CTR ikincil
const MIN_IMPRESSIONS = 20; // anlamlı hacim eşiği ("yüksek gösterim")
const MAX_OPPORTUNITIES = 6;

// Pozisyona göre yaklaşık organik CTR eğrisi (beklenen). Kademeli tablo; 1-15 indeksli.
const EXPECTED_CTR_BY_POSITION = [
  0.28, 0.15, 0.10, 0.07, 0.05, // 1-5
  0.042, 0.035, 0.030, 0.026, 0.022, // 6-10
  0.018, 0.016, 0.014, 0.012, 0.011, // 11-15
];

/** Verilen ortalama pozisyon için beklenen organik CTR (0-1). */
export function expectedCtrForPosition(position) {
  const pos = Number(position);
  if (!Number.isFinite(pos) || pos < 1) return 0;
  const idx = Math.min(EXPECTED_CTR_BY_POSITION.length, Math.max(1, Math.round(pos))) - 1;
  return EXPECTED_CTR_BY_POSITION[idx] ?? 0.01;
}

function round(value, digits = 2) {
  const f = 10 ** digits;
  return Math.round((Number(value) || 0) * f) / f;
}

/**
 * @param {{queries?:Array<{query:string,clicks:number,impressions:number,ctr:number,position:number}>}} searchPerformance
 * @returns {{opportunities:Array, summary:{count:number,totalPotentialClicks:number}}}
 */
export function buildCtrOpportunities(searchPerformance, {
  positionMin = POSITION_MIN,
  positionMax = POSITION_MAX,
  minImpressions = MIN_IMPRESSIONS,
  limit = MAX_OPPORTUNITIES,
} = {}) {
  const rows = Array.isArray(searchPerformance?.queries) ? searchPerformance.queries : [];
  const opportunities = [];

  for (const row of rows) {
    const query = String(row?.query || '').trim();
    const position = Number(row?.position);
    const impressions = Number(row?.impressions);
    const ctr = Number(row?.ctr);
    if (!query || !Number.isFinite(position) || !Number.isFinite(impressions) || !Number.isFinite(ctr)) continue;

    const posRounded = Math.round(position);
    if (posRounded < positionMin || posRounded > positionMax) continue; // sweet-spot dışı
    if (impressions < minImpressions) continue; // yeterince gösterim yok

    const expectedCtr = expectedCtrForPosition(position);
    const ctrGap = expectedCtr - ctr;
    if (ctrGap <= 0) continue; // CTR zaten beklenenin üstünde → fırsat değil

    opportunities.push({
      query,
      position: round(position, 1),
      impressions: round(impressions, 0),
      ctr: round(ctr, 4),
      expectedCtr: round(expectedCtr, 4),
      ctrGap: round(ctrGap, 4),
      currentClicks: round(Number(row?.clicks) || 0, 0),
      potentialClicks: round(impressions * ctrGap, 1),
    });
  }

  opportunities.sort((a, b) => b.potentialClicks - a.potentialClicks || b.impressions - a.impressions);
  const top = opportunities.slice(0, limit);

  return {
    opportunities: top,
    summary: {
      count: top.length,
      totalPotentialClicks: round(top.reduce((sum, o) => sum + o.potentialClicks, 0), 1),
    },
  };
}

export default { buildCtrOpportunities, expectedCtrForPosition };
