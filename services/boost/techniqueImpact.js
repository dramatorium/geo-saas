/**
 * Tier 4 — Teknik-bazlı A/B etki analizi ("doğrulanmış GEO"yu teknik düzeyinde doğrula).
 *
 * "Hangi GEO tekniği (kaynak/istatistik/alıntı/SSS) AI görünürlüğünü ne kadar
 * artırdı?" sorusunu, boost geçmişindeki GERÇEK önce/sonra ölçümlerinden yanıtlar:
 * her dağıtımda saklanan `deployment.geoTechniques.signals` (teknik VAR/YOK) ile
 * `impact.avgDelta` (ölçülen görünürlük farkı) korelasyonu.
 *
 * DÜRÜSTLÜK İLKELERİ:
 *  - Yalnız GERÇEKTEN ölçülmüş boost'ları kullanır (impact.measured > 0).
 *  - Sadece VERIFIED'leri DEĞİL: flat/worse dahil tüm ölçülenleri alır — yoksa
 *    yalnız kazananları sayıp etkiyi şişiririz (survivorship bias).
 *  - Bir teknik için "yardımcı oldu" demek için hem VAR hem YOK grubunda yeterli
 *    koşu olmalı (kontrol grubu); yoksa "yetersiz" der, uydurma kesinlik yok.
 *  - Küçük örneklemde güven açıkça düşük işaretlenir.
 *
 * SAF: ağsız, DB'siz → kolay test. Boost run dizisi alır.
 */

const TECHNIQUES = ['citations', 'statistics', 'quotations', 'faq'];
const TECH_LABEL = {
  citations: 'Kaynak gösterme',
  statistics: 'İstatistik',
  quotations: 'Alıntı',
  faq: 'SSS / soru-cevap',
};
// Princeton GEO (2023) referans lift — bağlam içindir, BİZİM ölçümümüz değildir.
const PRINCETON_REF_PCT = { citations: 115, statistics: 41, quotations: 28, faq: null };
const LIFT_THRESHOLD_PCT = 3; // ±3 puan: gürültüden ayır
const MIN_GROUP = 2; // bir grupta en az 2 koşu olmadan kıyaslama yapma

function round1(n) {
  return Math.round((Number(n) || 0) * 10) / 10;
}
function mean(arr) {
  return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
}

/** Bir boost run'ı analiz edilebilir mi: teknik sinyalleri + GERÇEK ölçülmüş etki var mı. */
export function isAnalyzableRun(run) {
  const signals = run?.deployment?.geoTechniques?.signals;
  const impact = run?.impact;
  return Boolean(
    signals && typeof signals === 'object'
    && impact && Number(impact.measured) > 0 && typeof impact.avgDelta === 'number',
  );
}

/**
 * @param {Array} runs  BoostRun kayıtları (deployment.geoTechniques.signals + impact içeren).
 * @returns {{analyzedRuns:number, techniques:Array, topTechnique:object|null,
 *            confidence:'low'|'medium'|'high', note:string|null, source:string}}
 */
export function analyzeTechniqueImpact(runs = []) {
  const usable = (Array.isArray(runs) ? runs : []).filter(isAnalyzableRun);
  // avgDelta 0-1 oranı → yüzde puanına çevir (panelde okunur).
  const samples = usable.map((r) => ({
    signals: r.deployment.geoTechniques.signals,
    liftPct: r.impact.avgDelta * 100,
  }));

  const techniques = TECHNIQUES.map((tech) => {
    const withGroup = samples.filter((s) => s.signals[tech] === true).map((s) => s.liftPct);
    const withoutGroup = samples.filter((s) => s.signals[tech] === false).map((s) => s.liftPct);
    const comparable = withGroup.length >= MIN_GROUP && withoutGroup.length >= MIN_GROUP;
    const marginalLift = comparable ? round1(mean(withGroup) - mean(withoutGroup)) : null;
    let verdict;
    if (!comparable) verdict = 'insufficient';
    else if (marginalLift > LIFT_THRESHOLD_PCT) verdict = 'helps';
    else if (marginalLift < -LIFT_THRESHOLD_PCT) verdict = 'hurts';
    else verdict = 'neutral';
    return {
      technique: tech,
      label: TECH_LABEL[tech],
      withCount: withGroup.length,
      withoutCount: withoutGroup.length,
      avgLiftWith: withGroup.length ? round1(mean(withGroup)) : null,
      avgLiftWithout: withoutGroup.length ? round1(mean(withoutGroup)) : null,
      marginalLift,
      verdict,
      princetonRefPct: PRINCETON_REF_PCT[tech],
    };
  });

  // En etkili teknik: kıyaslanabilir + en yüksek pozitif marjinal lift.
  const top = techniques
    .filter((t) => t.verdict === 'helps')
    .sort((a, b) => b.marginalLift - a.marginalLift)[0] || null;

  const confidence = usable.length >= 8 ? 'high' : usable.length >= 4 ? 'medium' : 'low';
  const note = usable.length < 4
    ? `Yalnız ${usable.length} ölçülmüş boost var — teknik kıyası için örneklem düşük; sonuçlar yön gösterir, kesin değildir.`
    : null;

  return {
    analyzedRuns: usable.length,
    techniques,
    topTechnique: top,
    confidence,
    note,
    source: 'geo-saas-ab + princeton-geo-2023',
  };
}

export default { analyzeTechniqueImpact, isAnalyzableRun };
