import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizeBoostProof } from '../../services/boost/boostVerifier.js';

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
  },
};

test('summarizeBoostProof: VERIFIED impact → önce/sonra yüzde + gün', () => {
  const p = summarizeBoostProof(verifiedRun);
  assert.equal(p.beforePct, 10); // (0.2+0)/2
  assert.equal(p.afterPct, 50);  // (0.6+0.4)/2
  assert.equal(p.deltaPct, 40);
  assert.equal(p.measuredQueries, 2);
  assert.equal(p.days, 7);
});

test('summarizeBoostProof: VERIFIED değil / impact yok / ölçülen yok → null', () => {
  assert.equal(summarizeBoostProof(null), null);
  assert.equal(summarizeBoostProof({ status: 'DEPLOYED', impact: { queries: [{ measured: true, before: 0, after: 1 }] } }), null);
  assert.equal(summarizeBoostProof({ status: 'VERIFIED', impact: null }), null);
  assert.equal(summarizeBoostProof({ status: 'VERIFIED', impact: { queries: [{ measured: false }] } }), null);
});
