import { buildVisibilityAlerts } from '/Users/dragonlord/Desktop/geo-saas/services/citation/visibilityAlerts.js';
import { isCompleteMetric, summarizeMetricCoverage, comparableScoreSeries } from '/Users/dragonlord/Desktop/geo-saas/services/citation/measurement.js';

// SENARYO: 2 motor etkin (gemini + openai), 5 sorgu x 3 tekrar = 15 kosu/motor.
// Hafta 1: gemini %20, openai %100  -> havuz skor 60
// Hafta 2: openai insufficient_quota -> motorTara stat.error, kosulari DUSUYOR
//          gemini yine %20 -> havuz skor 20.  GERCEK gorunurluk DEGISMEDI.
const mk = (byEngine, engines, score, visible, total) => ({
  score, scannedAt: new Date(),
  selfMentions: {
    engines, byEngine, totalRuns: total, visibilityRate: visible/total,
    coverage: { complete: true, expectedRunsPerEngine: 15, completedEngines: engines, totalEngines: engines.length },
    runs: [],
  },
});

const hafta1 = mk(
  { gemini: { label:'Gemini', score: 20, totalRuns: 15 }, openai: { label:'OpenAI', score: 100, totalRuns: 15 } },
  ['gemini','openai'], 60, 18, 30);

const hafta2 = mk(
  { gemini: { label:'Gemini', score: 20, totalRuns: 15 } },   // openai kotasi bitti -> kayittan DUSTU
  ['gemini'], 20, 3, 15);

console.log('hafta1 isCompleteMetric :', isCompleteMetric(hafta1));
console.log('hafta2 isCompleteMetric :', isCompleteMetric(hafta2), JSON.stringify(summarizeMetricCoverage(hafta2)));

// citationScannerProcessor.js:489-500 ile BIREBIR ayni cagri
const alerts = buildVisibilityAlerts({
  latest: { score: hafta2.score, visibilityRate: 3/15, totalRuns: 15, competitorMentions: {} },
  previous: hafta1,       // priorComplete = latestCompleteMetric(...)
  factuality: { flaggedRuns: 0 },
});
console.log('URETILEN ALARM       :', JSON.stringify(alerts, null, 2));

// Ayni veriyle kiyaslanabilir seri ne diyor?
console.log('comparableScoreSeries :', JSON.stringify(comparableScoreSeries([hafta2, hafta1])));
