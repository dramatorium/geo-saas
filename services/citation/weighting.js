/**
 * Sorgu ağırlıklandırma (#10) — SAF fonksiyonlar (DB/ağ yok, kolay test).
 *
 * Kullanıcı sorgularına görece "önem" ataması yapabilir. Görünürlük skoru,
 * per-query anılma oranlarının ağırlıklı ortalamasıdır. KRİTİK: ağırlık verilmez
 * (hepsi 1) ise sonuç, eşit-ağırlıklı ortalamaya eşittir → mevcut davranışla
 * birebir uyumlu, zaman serisi bozulmaz. Stored CitationMetric.score'a DOKUNMAZ;
 * bu yalnızca okuma-anında türetilen bir görünüm değeridir.
 */

/** Ağırlığı makul aralığa çeker; geçersiz/eksik → 1.0. */
export function normalizeWeight(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 1;
  return Math.min(10, Math.max(0.1, Math.round(n * 10) / 10));
}

/** Ağırlık haritasında 1'den farklı en az bir değer var mı? (UI: "özelleştirilmiş mi") */
export function hasCustomWeights(weights) {
  if (!weights || typeof weights !== 'object' || Array.isArray(weights)) return false;
  return Object.values(weights).some((w) => normalizeWeight(w) !== 1);
}

/**
 * Bir metriğin per-query görünürlük oranlarını queryWeights ile ağırlıklı ortalar.
 * @param {object} metric   CitationMetric (selfMentions.runs: [{query, visible|mentioned|cited}])
 * @param {object} weights  { "<sorgu>": ağırlık }
 * @returns {number|null}   0-100 ağırlıklı görünürlük; run yoksa null
 */
export function weightedVisibility(metric, weights) {
  const runs = metric?.selfMentions?.runs;
  if (!Array.isArray(runs) || !runs.length) return null;
  const w = weights && typeof weights === 'object' && !Array.isArray(weights) ? weights : {};

  const byQuery = new Map();
  for (const run of runs) {
    const q = String(run?.query || '').replace(/\s+/g, ' ').trim();
    if (!q) continue;
    const cur = byQuery.get(q) || { total: 0, visible: 0 };
    cur.total += 1;
    if (run?.visible || run?.mentioned || run?.cited) cur.visible += 1;
    byQuery.set(q, cur);
  }
  if (!byQuery.size) return null;

  let weightSum = 0;
  let acc = 0;
  for (const [q, { total, visible }] of byQuery) {
    const weight = normalizeWeight(w[q]);
    const rate = total ? visible / total : 0;
    weightSum += weight;
    acc += weight * rate;
  }
  return weightSum ? Math.round((acc / weightSum) * 100) : null;
}

export default { weightedVisibility, normalizeWeight, hasCustomWeights };
