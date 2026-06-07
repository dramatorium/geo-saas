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

export default {
  incompleteMeasurementEngines,
  summarizeMetricCoverage,
  isCompleteMetric,
  completeMetrics,
  latestCompleteMetric,
};
