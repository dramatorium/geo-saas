/**
 * Sorgu ağırlıklandırma (#10) — saf fonksiyon testleri.
 * KRİTİK invaryant: ağırlık yoksa ağırlıklı görünürlük = eşit-ağırlıklı ortalama
 * (mevcut skorla uyum, zaman serisi bozulmaz).
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weightedVisibility, normalizeWeight, hasCustomWeights } from '../../services/citation/weighting.js';

test('normalizeWeight clamps to [0.1,10] and defaults invalid to 1', () => {
  assert.equal(normalizeWeight(undefined), 1);
  assert.equal(normalizeWeight(0), 1);
  assert.equal(normalizeWeight(-5), 1);
  assert.equal(normalizeWeight('abc'), 1);
  assert.equal(normalizeWeight(3), 3);
  assert.equal(normalizeWeight(99), 10);
  assert.equal(normalizeWeight(0.05), 0.1);
});

test('hasCustomWeights only true when a weight differs from 1', () => {
  assert.equal(hasCustomWeights(null), false);
  assert.equal(hasCustomWeights({}), false);
  assert.equal(hasCustomWeights({ q: 1 }), false);
  assert.equal(hasCustomWeights({ q: 3 }), true);
});

const metric = {
  selfMentions: {
    runs: [
      { query: 'q1', visible: true }, { query: 'q1', visible: false }, // q1 rate 0.5
      { query: 'q2', visible: true }, { query: 'q2', visible: true },   // q2 rate 1.0
    ],
  },
};

test('no weights → equal-weighted average (backward compatible)', () => {
  assert.equal(weightedVisibility(metric, null), 75); // (0.5 + 1.0)/2
  assert.equal(weightedVisibility(metric, {}), 75);
});

test('weights shift the score toward the heavier query', () => {
  assert.equal(weightedVisibility(metric, { q1: 3 }), 63); // (3*0.5 + 1*1)/4 = 0.625
  assert.equal(weightedVisibility(metric, { q2: 3 }), 88); // (1*0.5 + 3*1)/4 = 0.875
});

test('returns null when there are no runs', () => {
  assert.equal(weightedVisibility({ selfMentions: { runs: [] } }, {}), null);
  assert.equal(weightedVisibility({}, {}), null);
  assert.equal(weightedVisibility(null, {}), null);
});
