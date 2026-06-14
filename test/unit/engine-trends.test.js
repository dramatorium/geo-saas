import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildEngineTrends } from '../../services/citation/measurement.js';

const metric = (scores, runs = 10) => ({
  scannedAt: new Date(),
  selfMentions: {
    engines: Object.keys(scores),
    byEngine: Object.fromEntries(Object.entries(scores).map(([id, score]) => [id, { score, totalRuns: runs, label: id.toUpperCase() }])),
  },
});

test('buildEngineTrends: motor-bazlı kronolojik seri + delta (yeni→eski girdi)', () => {
  const metrics = [metric({ gemini: 50, openai: 70 }), metric({ gemini: 40, openai: 60 }), metric({ gemini: 30, openai: 80 })];
  const trends = buildEngineTrends(metrics);
  const g = trends.find((t) => t.engine === 'gemini');
  assert.deepEqual(g.points, [30, 40, 50]); // eski→yeni
  assert.equal(g.latest, 50);
  assert.equal(g.delta, 20);
});

test('buildEngineTrends: <2 tam metrik → boş', () => {
  assert.deepEqual(buildEngineTrends([metric({ gemini: 50 })]), []);
});
