/**
 * Motor-kapsamı karşılaştırması (ölçüm bütünlüğü).
 *
 * Havuz görünürlük skoru = o taramada GERÇEKTEN koşan motorların ortalaması.
 * Motor seti taramalar arasında değişirse (yeni motor eklenir / biri kota-hatasıyla
 * düşer) iki taramanın havuz %'sini doğrudan kıyaslamak ELMA-ARMUT olur ve sahte
 * "düşüş/artış" üretir. Bu modül before/after'ı yalnız HER İKİ taramada da ölçülen
 * motorların KESİŞİMİNDE kıyaslar (apples-to-apples) + motor-seti değişimini raporlar.
 *
 * SAF (DB/ağ yok) → kolay test.
 */

/** Bir CitationMetric'ten gerçekten koşan motorların {id -> {score,label}} haritası. */
export function engineScores(metric) {
  const byEngine = metric?.selfMentions?.byEngine || {};
  const out = new Map();
  for (const [id, stat] of Object.entries(byEngine)) {
    if (!stat || typeof stat !== 'object') continue;
    const ran = typeof stat.score === 'number'
      && (stat.totalRuns == null || stat.totalRuns > 0)
      && !stat.error;
    if (ran) out.set(id, { score: stat.score, label: stat.label || id });
  }
  return out;
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

/**
 * İki metriğin motor setlerini kıyaslar; ortak motorlarda before/after skoru üretir.
 * @returns {{
 *   comparable:boolean, engineSetChanged:boolean, common:string[],
 *   dropped:{id:string,label:string}[], added:{id:string,label:string}[],
 *   baselineScore:number|null, currentScore:number|null, deltaScore:number|null
 * }}
 *   dropped = baseline'da ölçülmüştü ama güncel taramada YOK (örn. OpenAI kota).
 *   added   = güncelde var ama baseline'da YOKTU (yeni eklenen motor).
 */
export function compareCommonEngines(baselineMetric, currentMetric) {
  const base = engineScores(baselineMetric);
  const cur = engineScores(currentMetric);
  const empty = {
    comparable: false, engineSetChanged: false, common: [],
    dropped: [], added: [], baselineScore: null, currentScore: null, deltaScore: null,
  };
  if (!base.size || !cur.size) return empty;

  const common = [...base.keys()].filter((id) => cur.has(id));
  const dropped = [...base.keys()].filter((id) => !cur.has(id)).map((id) => ({ id, label: base.get(id).label }));
  const added = [...cur.keys()].filter((id) => !base.has(id)).map((id) => ({ id, label: cur.get(id).label }));
  const engineSetChanged = dropped.length > 0 || added.length > 0;

  if (!common.length) {
    return { ...empty, engineSetChanged, dropped, added };
  }
  const avg = (m, ids) => round1(ids.reduce((s, id) => s + m.get(id).score, 0) / ids.length);
  const baselineScore = avg(base, common);
  const currentScore = avg(cur, common);
  return {
    comparable: true,
    engineSetChanged,
    common,
    dropped,
    added,
    baselineScore,
    currentScore,
    deltaScore: round1(currentScore - baselineScore),
  };
}

/**
 * Per-engine görünürlük kırılımı (UI / insights yanıtı için).
 * `engineScores` ile aynı dürüst filtre (yalnız gerçekten koşan motor: skor sayı +
 * totalRuns>0 + error yok) → sahte/0-koşu motor yok. Skor azalan sıralı. Veri yoksa
 * boş dizi → frontend kartı dürüstçe gizler.
 * @param {object|null} metric  CitationMetric (selfMentions.byEngine)
 * @returns {{id:string,label:string,score:number,runs:number|null}[]}
 */
export function engineBreakdown(metric) {
  const byEngine = metric?.selfMentions?.byEngine || {};
  return [...engineScores(metric).entries()]
    .map(([id, { score, label }]) => ({
      id,
      label,
      score: Math.round(score),
      runs: Number(byEngine[id]?.totalRuns) || null,
    }))
    .sort((a, b) => b.score - a.score);
}

export default { engineScores, compareCommonEngines, engineBreakdown };
