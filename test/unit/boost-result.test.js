import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizeBoostResult } from '../../services/boost/boostVerifier.js';

const verifiedRun = {
  status: 'VERIFIED',
  deployedAt: new Date('2026-06-01T00:00:00Z'),
  verifiedAt: new Date('2026-06-08T00:00:00Z'),
  impact: {
    verdict: 'improved',
    queries: [
      { query: 'a', before: 0.2, after: 0.6, delta: 0.4, measured: true },
      { query: 'b', before: 0.0, after: 0.4, delta: 0.4, measured: true },
      { query: 'c', before: null, after: null, delta: null, measured: false }, // ölçülmedi → hariç
    ],
    aggregate: { before: { visible: 2, total: 24 }, after: { visible: 18, total: 24 }, significant: true },
  },
};

test('summarizeBoostResult: VERIFIED impact → önce/sonra yüzde + gün + anlamlılık', () => {
  const p = summarizeBoostResult(verifiedRun);
  assert.equal(p.beforePct, 10); // (0.2+0)/2
  assert.equal(p.afterPct, 50);  // (0.6+0.4)/2
  assert.equal(p.deltaPct, 40);
  assert.equal(p.measuredQueries, 2);
  assert.equal(p.days, 7);
  assert.equal(p.significant, true);  // aggregate.significant yansır
  assert.equal(p.sampleRuns, 24);     // after.total
});

test('summarizeBoostResult: VERIFIED değil / impact yok / ölçülen yok → null', () => {
  assert.equal(summarizeBoostResult(null), null);
  assert.equal(summarizeBoostResult({ status: 'DEPLOYED', impact: { queries: [{ measured: true, before: 0, after: 1 }] } }), null);
  assert.equal(summarizeBoostResult({ status: 'VERIFIED', impact: null }), null);
  assert.equal(summarizeBoostResult({ status: 'VERIFIED', impact: { queries: [{ measured: false }] } }), null);
});
