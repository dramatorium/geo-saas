import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeHoldout } from '../../services/boost/holdout.js';

// per-query görünürlük haritaları (normalize sorgu anahtarlı, rate 0-1)
const baseline = {
  t1: { total: 4, rate: 0.2 }, t2: { total: 4, rate: 0.1 },
  c1: { total: 4, rate: 0.3 }, c2: { total: 4, rate: 0.4 },
};

test('computeHoldout: treatment >> control → causal', () => {
  const after = {
    t1: { total: 4, rate: 0.7 }, t2: { total: 4, rate: 0.6 },   // +50, +50 → ort +50
    c1: { total: 4, rate: 0.32 }, c2: { total: 4, rate: 0.42 }, // +2, +2 → ort +2
  };
  const r = computeHoldout(baseline, after, ['t1', 't2'], ['c1', 'c2']);
  assert.equal(r.treatmentDeltaPct, 50);
  assert.equal(r.controlDeltaPct, 2);
  assert.equal(r.diffInDiff, 48);
  assert.equal(r.verdict, 'causal');
});

test('computeHoldout: ikisi de eşit arttı → trend (boost izole edilemez)', () => {
  const after = {
    t1: { total: 4, rate: 0.5 }, t2: { total: 4, rate: 0.4 },   // +30, +30
    c1: { total: 4, rate: 0.6 }, c2: { total: 4, rate: 0.7 },   // +30, +30
  };
  const r = computeHoldout(baseline, after, ['t1', 't2'], ['c1', 'c2']);
  assert.equal(r.treatmentDeltaPct, 30);
  assert.equal(r.controlDeltaPct, 30);
  assert.equal(r.diffInDiff, 0);
  assert.equal(r.verdict, 'trend');
});

test('computeHoldout: artış yok → flat', () => {
  const after = { t1: { total: 4, rate: 0.2 }, t2: { total: 4, rate: 0.1 }, c1: { total: 4, rate: 0.3 }, c2: { total: 4, rate: 0.4 } };
  assert.equal(computeHoldout(baseline, after, ['t1', 't2'], ['c1', 'c2']).verdict, 'flat');
});

test('computeHoldout: grup <2 ölçülen → insufficient', () => {
  const after = { t1: { total: 4, rate: 0.9 }, c1: { total: 4, rate: 0.5 } };
  // t2/c2 after\'da yok → her grupta 1 ölçülen
  assert.equal(computeHoldout(baseline, after, ['t1', 't2'], ['c1', 'c2']).verdict, 'insufficient');
});
