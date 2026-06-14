import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildProofLoopProgress } from '../../services/boost/deployStatus.js';

test('buildProofLoopProgress: site+tarama+deploy var, kanıt yok → 3/4 (%75)', () => {
  const p = buildProofLoopProgress({ hasScan: true, deployStatus: 'live', hasProof: false });
  assert.equal(p.total, 4);
  assert.equal(p.done, 3);
  assert.equal(p.percent, 75);
  assert.equal(p.steps.find((s) => s.key === 'verified').done, false);
});

test('buildProofLoopProgress: yeni tenant → yalnız "added" (%25)', () => {
  const p = buildProofLoopProgress({});
  assert.equal(p.done, 1);
  assert.equal(p.percent, 25);
});

test('buildProofLoopProgress: hepsi tamam → %100', () => {
  const p = buildProofLoopProgress({ hasScan: true, deployStatus: 'live', hasProof: true });
  assert.equal(p.percent, 100);
});
