import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildVerificationLoopProgress } from '../../services/boost/deployStatus.js';

test('buildVerificationLoopProgress: site+tarama+deploy var, sonuç yok → 3/4 (%75)', () => {
  const p = buildVerificationLoopProgress({ hasScan: true, deployStatus: 'live', hasResult: false });
  assert.equal(p.total, 4);
  assert.equal(p.done, 3);
  assert.equal(p.percent, 75);
  assert.equal(p.steps.find((s) => s.key === 'verified').done, false);
});

test('buildVerificationLoopProgress: yeni tenant → yalnız "added" (%25)', () => {
  const p = buildVerificationLoopProgress({});
  assert.equal(p.done, 1);
  assert.equal(p.percent, 25);
});

test('buildVerificationLoopProgress: hepsi tamam → %100', () => {
  const p = buildVerificationLoopProgress({ hasScan: true, deployStatus: 'live', hasResult: true });
  assert.equal(p.percent, 100);
});
