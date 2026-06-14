import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectQuerySetDrift, metricQuerySet } from '../../services/citation/measurement.js';

// engines alanı yok → summarizeMetricCoverage: runs.length>0 ise complete.
const m = (queries) => ({ selfMentions: { runs: queries.map((q) => ({ query: q, visible: true })) } });

test('detectQuerySetDrift: tracked == ölçülen → drift yok', () => {
  const d = detectQuerySetDrift([m(['a', 'b']), m(['a', 'b'])], ['a', 'b']);
  assert.equal(d.drifted, false);
});

test('detectQuerySetDrift: tracked\'a sorgu eklendi → drift', () => {
  const d = detectQuerySetDrift([m(['a', 'b'])], ['a', 'b', 'c']);
  assert.equal(d.drifted, true);
  assert.equal(d.addedCount, 1);
  assert.equal(d.removedCount, 0);
});

test('detectQuerySetDrift: seri içinde set değişti → drift (seriesChanged)', () => {
  const d = detectQuerySetDrift([m(['a', 'b', 'c']), m(['a', 'b'])], ['a', 'b', 'c']);
  assert.equal(d.seriesChanged, true);
  assert.equal(d.drifted, true);
});

test('detectQuerySetDrift: metrik yok / sorgu yok → drift yok', () => {
  assert.equal(detectQuerySetDrift([], ['a']).drifted, false);
  assert.equal(detectQuerySetDrift([m(['a'])], []).drifted, false);
});

test('metricQuerySet: boşluk/case normalize eder', () => {
  const s = metricQuerySet(m(['  A  b ', 'A B']));
  assert.equal(s.size, 1);
  assert.ok(s.has('a b'));
});
