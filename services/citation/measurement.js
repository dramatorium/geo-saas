/** Genel skor ancak aktif motorların tamamı beklenen sayıda çalıştıysa geçerlidir. */
export function incompleteMeasurementEngines(enabledEngineIds, byEngine, expectedRunsPerEngine) {
  if (!Array.isArray(enabledEngineIds) || !enabledEngineIds.length) return ['no-enabled-engine'];
  if (!Number.isFinite(expectedRunsPerEngine) || expectedRunsPerEngine <= 0) return [...enabledEngineIds];
  return enabledEngineIds.filter((engineId) => {
    const stat = byEngine?.[engineId];
    return !stat || stat.error || stat.totalRuns !== expectedRunsPerEngine;
  });
}

/** Yeni coverage alanı olmayan eski metriklerde de motor kapsamını güvenli biçimde çıkarır. */
export function summarizeMetricCoverage(metric) {
  const self = metric?.selfMentions || {};
  const configuredEngines = Array.isArray(self.engines) ? self.engines : [];
  const byEngine = self.byEngine && typeof self.byEngine === 'object' ? self.byEngine : {};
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

export default {
  incompleteMeasurementEngines,
  summarizeMetricCoverage,
  isCompleteMetric,
  completeMetrics,
  latestCompleteMetric,
  metricQuerySet,
  detectQuerySetDrift,
};
