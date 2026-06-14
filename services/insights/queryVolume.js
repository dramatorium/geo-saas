/**
 * Sorgu hacmi proxy'si (B1) — "Prompt Volumes"a DÜRÜST yaklaşım.
 *
 * Gerçek LLM prompt hacmi tescilli veridir (Profound vb.); biz UYDURMAYIZ. Onun
 * yerine GSC arama gösterimini (impressions) hacim VEKİLİ olarak kullanırız: bir
 * sorgu Google'da kaç kez gösterildi = talep göstergesi. Aksiyonları
 * ROI = (tahmini hacim × alıntı-boşluğu şiddeti) ile sıralarız. Panelde her zaman
 * "tahmini (GSC proxy)" diye etiketlenir → kanıt/dürüstlük kaması bozulmaz.
 *
 * SAF: ağsız, DB'siz → kolay test.
 */

function normalize(value) {
  return String(value || '').replace(/\s+/g, ' ').trim().toLocaleLowerCase('tr');
}

/** GSC searchPerformance.queries → Map<normalizedQuery, impressions>. */
export function buildVolumeIndex(searchPerformance) {
  const rows = Array.isArray(searchPerformance?.queries) ? searchPerformance.queries : [];
  const index = new Map();
  for (const row of rows) {
    const q = normalize(row?.query);
    const imp = Number(row?.impressions);
    if (!q || !Number.isFinite(imp) || imp < 0) continue;
    index.set(q, Math.max(index.get(q) || 0, Math.round(imp)));
  }
  return index;
}

/** Bir sorgunun tahmini hacmi (GSC gösterimi); index'te yoksa null. */
export function estimateVolume(query, index) {
  if (!index || !index.size) return null;
  const v = index.get(normalize(query));
  return Number.isFinite(v) ? v : null;
}

/**
 * Sorguları ROI = tahmini hacim × alıntı-boşluğu şiddeti ile sıralar.
 * gapSeverity = 1 − görünürlük (görünmedikçe yüksek). Hacim yoksa roiScore 0
 * (yine listede ama en sonda) + volumeSource 'none' ile işaretlenir.
 * @param {Array<{query:string,visibilityRate:number}>} queries
 * @param {Map} index  buildVolumeIndex çıktısı
 * @returns {Array<{query,estVolume,volumeSource,gapSeverity,roiScore}>}
 */
export function rankQueriesByRoi(queries, index) {
  return (Array.isArray(queries) ? queries : [])
    .map((item) => {
      const estVolume = estimateVolume(item?.query, index);
      const gapSeverity = Math.max(0, Math.min(1, 1 - (Number(item?.visibilityRate) || 0)));
      const roiScore = estVolume == null ? 0 : Math.round(estVolume * gapSeverity);
      return {
        query: item?.query,
        estVolume,
        volumeSource: estVolume == null ? 'none' : 'gsc',
        gapSeverity: Math.round(gapSeverity * 100) / 100,
        roiScore,
      };
    })
    .sort((a, b) => b.roiScore - a.roiScore || b.gapSeverity - a.gapSeverity);
}

export default { buildVolumeIndex, estimateVolume, rankQueriesByRoi };
