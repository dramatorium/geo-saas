/** Genel skor ancak aktif motorların tamamı beklenen sayıda çalıştıysa geçerlidir. */
export function incompleteMeasurementEngines(enabledEngineIds, byEngine, expectedRunsPerEngine) {
  if (!Array.isArray(enabledEngineIds) || !enabledEngineIds.length) return ['no-enabled-engine'];
  if (!Number.isFinite(expectedRunsPerEngine) || expectedRunsPerEngine <= 0) return [...enabledEngineIds];
  return enabledEngineIds.filter((engineId) => {
    const stat = byEngine?.[engineId];
    return !stat || stat.error || stat.totalRuns !== expectedRunsPerEngine;
  });
}

/**
 * `coverage.failedEngines` iki biçimde yazılmış olabilir.
 *   · `['openai', …]`                    (eski / elle kurulan kayıtlar)
 *   · `[{ id:'openai', error:'429' }, …]` (citationScannerProcessor bugün böyle yazıyor)
 * İkisini de tek şekle indirger; tanımadığı girdiyi düşürür (uydurma id üretmez).
 */
function hataliMotorKaydi(giris) {
  if (typeof giris === 'string' && giris.trim()) return { id: giris.trim(), error: null };
  if (giris && typeof giris === 'object' && typeof giris.id === 'string' && giris.id.trim()) {
    return { id: giris.id.trim(), error: typeof giris.error === 'string' ? giris.error : null };
  }
  return null;
}

/**
 * KAYDIN KENDİ YAZDIĞI KAPSAMI okur (tek doğruluk kaynağı).
 *
 * ⚠️⚠️ NEDEN VAR (08-19, bu sınıfın 7. çıkışı). `citationScannerProcessor`
 *    ölçümü dürüstçe yazıyor: `coverage.complete`, `coverage.enabledEngines`,
 *    `coverage.failedEngines`. AMA `selfMentions.engines` alanını YALNIZ ölçümü
 *    TAMAMLAYAN motorlara daraltıyor (skorun hangi motorlardan geldiğini
 *    söylemek için) ve aşağıdaki türetme tam da o daraltılmış listeden tamamlık
 *    çıkarıyordu. Tanım gereği tutarlı, tanım gereği YANLIŞ.
 *    ÖLÇÜLDÜ (işlemcinin gerçekten yazdığı satırla): 8 motorun 7'si 429 ile
 *    düşmüş bir taramada kayıt `coverage.complete:false` +
 *    `failedEngines:[7 motor]` diyor, `summarizeMetricCoverage` ise
 *    `{complete:true, configuredEngines:['gemini'], failedEngines:[]}`.
 *    Zinciri: panelin "Son tarama eksik kapsamlıydı" başlığı hiçbir metrik için
 *    tetiklenemiyordu; `latestCompleteMetric` kısmi bir taramayı taban seçiyor,
 *    yani `impactService`in "TAMAMLANMAMIŞ ÖLÇÜM BASELINE OLAMAZ" kuralı ve
 *    `boostVerifier` (para-iade garantisinin girdisi) o tabana dayanıyordu.
 * ⚠️ `enabledEngines` YOKSA null döner: 08-17 öncesi kayıtlarda bu alan hiç
 *    yazılmamış (o dönemde `coverage.complete` de koşulsuz `true` idi), onlar
 *    eski türetmeye düşmeli. Yeni okuma eski veriyi geçmişe dönük "eksik" ilan
 *    etmiyor.
 * ⚠️ `complete` İKİ KAYNAĞIN VE'Sİ (fail-closed): kayıt "tam" dese bile motor
 *    listesi eksik gösteriyorsa eksik sayılır. Ölçümü olduğundan iyi göstermek
 *    bu depoda altı kez para/itibar kaybettirdi; ters yön (fazladan "eksik"
 *    demek) yalnız skoru yayınlamamaya yol açar.
 * ⚠️ `failedEngines` DIŞARIYA `string[]`: `controllers/insightsController.js`
 *    başlıkta `measurement.failedEngines.join(', ')` yapıyor, nesne dizisi
 *    verirsek müşteriye "[object Object] ölçülemedi" yazardı. Hata METNİ
 *    `engines[].error` içinde taşınıyor (panel oradan okuyor).
 */
function kayitliKapsamOzeti(coverage, byEngine) {
  if (!coverage || typeof coverage !== 'object' || Array.isArray(coverage)) return null;
  const configuredEngines = (Array.isArray(coverage.enabledEngines) ? coverage.enabledEngines : [])
    .filter((id) => typeof id === 'string' && id.trim())
    .map((id) => id.trim());
  if (!configuredEngines.length) return null;

  const hatalar = new Map();
  for (const ham of (Array.isArray(coverage.failedEngines) ? coverage.failedEngines : [])) {
    const kayit = hataliMotorKaydi(ham);
    if (kayit) hatalar.set(kayit.id, kayit.error);
  }
  /* `completedEngines` yazılmışsa o belirler; yazılmamışsa "hatalı listesinde
     değilse tamamlandı" varsayımı (eski bir yazıcı yalnız failedEngines yazmış
     olabilir). Motor kırılımı `byEngine`de daraltılmış olduğu için buradaki
     karar ONA BAKMIYOR: bakarsa aynı daraltma tuzağına yeniden düşerdi. */
  const tamamlananKaydi = Array.isArray(coverage.completedEngines)
    ? new Set(coverage.completedEngines.filter((id) => typeof id === 'string' && id))
    : null;

  const engines = configuredEngines.map((id) => {
    const stat = (byEngine && byEngine[id]) || {};
    const hataliMi = hatalar.has(id);
    return {
      id,
      label: stat.label || id,
      score: typeof stat.score === 'number' ? stat.score : null,
      totalRuns: Number(stat.totalRuns || 0),
      error: (hataliMi ? hatalar.get(id) : stat.error) || null,
      complete: hataliMi ? false : (tamamlananKaydi ? tamamlananKaydi.has(id) : true),
    };
  });
  const completedEngines = engines.filter((engine) => engine.complete).map((engine) => engine.id);
  const failedEngines = engines.filter((engine) => !engine.complete).map((engine) => engine.id);
  const kayitliTam = typeof coverage.complete === 'boolean' ? coverage.complete : true;

  return {
    complete: kayitliTam && failedEngines.length === 0,
    expectedRunsPerEngine: Number(coverage.expectedRunsPerEngine) > 0 ? Number(coverage.expectedRunsPerEngine) : 0,
    configuredEngines,
    completedEngines,
    failedEngines,
    engines,
  };
}

/** Yeni coverage alanı olmayan eski metriklerde de motor kapsamını güvenli biçimde çıkarır. */
export function summarizeMetricCoverage(metric) {
  const self = metric?.selfMentions || {};
  const byEngineHam = self.byEngine && typeof self.byEngine === 'object' ? self.byEngine : {};
  /* ⚠️ SIRA: önce kaydın kendi kapsamı, sonra türetme. Ters sıra bu bulgunun
     ta kendisiydi (daraltılmış listeden tamamlık çıkarmak). */
  const kayitli = kayitliKapsamOzeti(self.coverage, byEngineHam);
  if (kayitli) return kayitli;

  const configuredEngines = Array.isArray(self.engines) ? self.engines : [];
  const byEngine = byEngineHam;
  const explicitExpected = Number(self.coverage?.expectedRunsPerEngine || 0);
  const inferredExpected = Math.max(0, ...configuredEngines.map((id) => Number(byEngine[id]?.totalRuns || 0)));
  const expectedRunsPerEngine = explicitExpected || inferredExpected;

  if (!configuredEngines.length) {
    const complete = Number(self.totalRuns || 0) > 0
      || (Array.isArray(self.runs) && self.runs.length > 0);
    return { complete, configuredEngines: [], completedEngines: [], failedEngines: [], engines: [] };
  }

  const engines = configuredEngines.map((id) => {
    const stat = byEngine[id] || {};
    const complete = !stat.error
      && expectedRunsPerEngine > 0
      && Number(stat.totalRuns || 0) === expectedRunsPerEngine;
    return {
      id,
      label: stat.label || id,
      score: typeof stat.score === 'number' ? stat.score : null,
      totalRuns: Number(stat.totalRuns || 0),
      error: stat.error || null,
      complete,
    };
  });
  const completedEngines = engines.filter((engine) => engine.complete).map((engine) => engine.id);
  const failedEngines = engines.filter((engine) => !engine.complete).map((engine) => engine.id);

  return {
    complete: failedEngines.length === 0,
    expectedRunsPerEngine,
    configuredEngines,
    completedEngines,
    failedEngines,
    engines,
  };
}

export function isCompleteMetric(metric) {
  return summarizeMetricCoverage(metric).complete;
}

/** Sıralamayı koruyarak yalnız yayınlanabilir, tam kapsamlı metrikleri döndürür. */
export function completeMetrics(metrics) {
  return Array.isArray(metrics) ? metrics.filter(isCompleteMetric) : [];
}

/** Yeni -> eski sıralı bir listeden en güncel yayınlanabilir metriği seçer. */
export function latestCompleteMetric(metrics) {
  return completeMetrics(metrics)[0] || null;
}

function normQuery(s) {
  return String(s || '').replace(/\s+/g, ' ').trim().toLocaleLowerCase('tr');
}

/** Bir metriğin ölçtüğü (normalize) sorgu kümesi. */
export function metricQuerySet(metric) {
  const runs = Array.isArray(metric?.selfMentions?.runs) ? metric.selfMentions.runs : [];
  return new Set(runs.map((r) => normQuery(r?.query)).filter(Boolean));
}

function setsEqual(a, b) {
  if (a.size !== b.size) return false;
  for (const v of a) if (!b.has(v)) return false;
  return true;
}

/**
 * Sorgu seti drift tespiti: tracked sorgu seti, ölçülen metriklerin sorgu setinden
 * saparsa GENEL skor zaman serisi apples-to-oranges olur. Boost impact'i sabit
 * targetQueries kullandığı için bundan ETKİLENMEZ; bu uyarı genel skor trendi içindir.
 * @returns {{drifted:boolean, addedCount:number, removedCount:number, seriesChanged:boolean, currentCount:number, lastMeasuredCount:number}}
 */
export function detectQuerySetDrift(metrics, currentQueries = []) {
  const complete = completeMetrics(metrics); // yeni→eski sıra korunur
  const current = new Set((Array.isArray(currentQueries) ? currentQueries : []).map(normQuery).filter(Boolean));
  if (!complete.length || !current.size) {
    return { drifted: false, addedCount: 0, removedCount: 0, seriesChanged: false, currentCount: current.size, lastMeasuredCount: 0 };
  }
  const last = metricQuerySet(complete[0]);
  const added = [...current].filter((q) => !last.has(q));
  const removed = [...last].filter((q) => !current.has(q));
  const oldest = metricQuerySet(complete[complete.length - 1]);
  const seriesChanged = complete.length > 1 && !setsEqual(oldest, last);
  return {
    drifted: added.length > 0 || removed.length > 0 || seriesChanged,
    addedCount: added.length,
    removedCount: removed.length,
    seriesChanged,
    currentCount: current.size,
    lastMeasuredCount: last.size,
  };
}

function engineScore(stat) {
  if (!stat || stat.error) return null;
  if (typeof stat.score === 'number') return stat.score;
  if (typeof stat.visibilityRate === 'number') return Math.round(stat.visibilityRate * 100);
  return null;
}

/** Bir metriğin YALNIZ verilen motorlar üzerinden ortalama skoru (karşılaştırılabilir). */
export function metricScoreForEngines(metric, engineIds = []) {
  const byEngine = metric?.selfMentions?.byEngine || {};
  const vals = (Array.isArray(engineIds) ? engineIds : []).map((id) => engineScore(byEngine[id])).filter((v) => typeof v === 'number');
  if (!vals.length) return null;
  return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
}

/** Tüm metriklerde ortak (hatasız, çalışmış) motor kümesi. */
export function commonEngines(metrics = []) {
  const sets = (Array.isArray(metrics) ? metrics : []).map((m) => {
    const be = m?.selfMentions?.byEngine || {};
    return new Set(Object.keys(be).filter((id) => !be[id]?.error && Number(be[id]?.totalRuns) > 0));
  });
  if (!sets.length) return [];
  return [...sets[0]].filter((id) => sets.every((s) => s.has(id)));
}

/**
 * Karşılaştırılabilir skor serisi: etkin-motor seti zamanla büyüyünce (2→3→4) genel
 * skor DÜŞÜYORMUŞ gibi görünür (artefakt — bu oturumda 56→47→40 yanılttı). Bu helper
 * yalnız TÜM metriklerde ORTAK motorlar üzerinden taban→güncel skoru hesaplar →
 * apples-to-apples. @returns {{available, engines, current, baseline, delta}}
 */
export function comparableScoreSeries(metrics) {
  const complete = completeMetrics(metrics); // yeni→eski
  if (complete.length < 2) return { available: false, engines: [], current: null, baseline: null, delta: null };
  const engines = commonEngines(complete);
  if (!engines.length) return { available: false, engines: [], current: null, baseline: null, delta: null };
  const current = metricScoreForEngines(complete[0], engines);
  const baseline = metricScoreForEngines(complete[complete.length - 1], engines);
  const delta = (typeof current === 'number' && typeof baseline === 'number') ? current - baseline : null;
  return { available: true, engines, current, baseline, delta };
}

/**
 * Motor-bazlı görünürlük trendi (A2): her motor için zaman içindeki skor serisi.
 * Genel skordan BAĞIMSIZ → motor seti değişse de motor-bazlı trend güvenilir.
 * @returns {{engine, label, points:(number|null)[], latest, delta}[]} (oldest→newest)
 */
export function buildEngineTrends(metrics, { limit = 8 } = {}) {
  const complete = completeMetrics(metrics).slice(0, limit); // yeni→eski
  if (complete.length < 2) return [];
  const chrono = [...complete].reverse(); // eski→yeni
  const engineIds = new Set();
  for (const m of chrono) for (const id of Object.keys(m?.selfMentions?.byEngine || {})) engineIds.add(id);
  const trends = [];
  for (const id of engineIds) {
    const points = chrono.map((m) => {
      const st = m?.selfMentions?.byEngine?.[id];
      return st && !st.error && typeof st.score === 'number' ? st.score : null;
    });
    const present = points.filter((p) => p !== null);
    if (present.length < 2) continue; // tek nokta = trend değil
    const label = chrono.map((m) => m?.selfMentions?.byEngine?.[id]?.label).find(Boolean) || id;
    trends.push({ engine: id, label, points, latest: present[present.length - 1], delta: present[present.length - 1] - present[0] });
  }
  return trends.sort((a, b) => b.latest - a.latest);
}

export default {
  incompleteMeasurementEngines,
  summarizeMetricCoverage,
  isCompleteMetric,
  completeMetrics,
  latestCompleteMetric,
  metricQuerySet,
  detectQuerySetDrift,
  metricScoreForEngines,
  commonEngines,
  comparableScoreSeries,
  buildEngineTrends,
};
