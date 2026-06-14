import { test } from 'node:test';
import assert from 'node:assert/strict';
import { metricScoreForEngines, commonEngines, comparableScoreSeries } from '../../services/citation/measurement.js';

// engines + eşit totalRuns → isCompleteMetric true.
const metric = (scores, runs = 15) => ({
  scannedAt: new Date(),
  selfMentions: {
    engines: Object.keys(scores),
    byEngine: Object.fromEntries(Object.entries(scores).map(([id, score]) => [id, { score, totalRuns: runs }])),
  },
});

test('metricScoreForEngines: yalnız verilen motorların ortalaması', () => {
  const m = metric({ gemini: 30, openai: 70, perplexity: 10 });
  assert.equal(metricScoreForEngines(m, ['gemini', 'openai']), 50);
  assert.equal(metricScoreForEngines(m, ['yok']), null);
});

test('commonEngines: tüm metriklerde ortak motorlar', () => {
  const a = metric({ gemini: 1, openai: 1, perplexity: 1, ai_overview: 1 });
  const b = metric({ gemini: 1, openai: 1 }, 9);
  assert.deepEqual(commonEngines([a, b]).sort(), ['gemini', 'openai']);
});

test('comparableScoreSeries: artefakt yerine ortak motor trendi (56→40 senaryosu)', () => {
  const newest = metric({ gemini: 33, openai: 47, perplexity: 60, ai_overview: 20 }, 15);
  const oldest = metric({ gemini: 56, openai: 56 }, 9);
  const r = comparableScoreSeries([newest, oldest]); // yeni→eski
  assert.equal(r.available, true);
  assert.deepEqual(r.engines.sort(), ['gemini', 'openai']);
  assert.equal(r.baseline, 56);
  assert.equal(r.current, 40);
  assert.equal(r.delta, -16);
});

test('comparableScoreSeries: <2 metrik veya ortak motor yok → available false', () => {
  assert.equal(comparableScoreSeries([metric({ gemini: 50 })]).available, false);
  assert.equal(comparableScoreSeries([metric({ gemini: 50 }), metric({ openai: 50 })]).available, false);
});
