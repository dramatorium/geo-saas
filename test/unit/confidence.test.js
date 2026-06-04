/**
 * Wilson confidence interval (services/citation/confidence.js) — pure math that
 * makes the non-deterministic citation score honest (a band, not one number).
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wilsonInterval, confidenceFromRuns } from '../../services/citation/confidence.js';

test('zero runs yields a zero, non-throwing interval', () => {
  assert.deepEqual(wilsonInterval(0, 0), { rate: 0, low: 0, high: 0, n: 0, z: 1.96 });
});

test('bounds stay within [0,1] even at the extremes', () => {
  const allHit = wilsonInterval(5, 5);
  assert.equal(allHit.rate, 1);
  assert.ok(allHit.low >= 0 && allHit.high <= 1);
  const noHit = wilsonInterval(0, 5);
  assert.equal(noHit.rate, 0);
  assert.ok(noHit.low >= 0 && noHit.high <= 1);
});

test('the point estimate lies inside the interval and the band shrinks with n', () => {
  const small = wilsonInterval(1, 2); // 50% of 2
  const big = wilsonInterval(50, 100); // 50% of 100
  assert.ok(small.low <= 0.5 && 0.5 <= small.high);
  assert.ok(big.low <= 0.5 && 0.5 <= big.high);
  assert.ok((big.high - big.low) < (small.high - small.low), 'more runs => tighter band');
});

test('confidenceFromRuns maps to a 0-100 score band', () => {
  const c = confidenceFromRuns(1, 2);
  assert.equal(c.n, 2);
  assert.equal(c.method, 'wilson95');
  assert.ok(Number.isInteger(c.scoreLow) && Number.isInteger(c.scoreHigh));
  assert.ok(c.scoreLow <= 50 && 50 <= c.scoreHigh);
});
