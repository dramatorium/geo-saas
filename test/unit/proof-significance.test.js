import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeQueryImpact } from '../../services/boost/boostVerifier.js';

test('computeQueryImpact: belirgin artış + yeterli örneklem → aggregate.significant true', () => {
  const before = { q1: { query: 'q1', visible: 2, total: 12, rate: 2 / 12 }, q2: { query: 'q2', visible: 0, total: 12, rate: 0 } };
  const after = { q1: { query: 'q1', visible: 10, total: 12, rate: 10 / 12 }, q2: { query: 'q2', visible: 8, total: 12, rate: 8 / 12 } };
  const r = computeQueryImpact(before, after, ['q1', 'q2']);
  assert.equal(r.verdict, 'improved');
  assert.equal(r.aggregate.before.total, 24);
  assert.equal(r.aggregate.after.total, 24);
  assert.equal(r.aggregate.significant, true); // Wilson CI'lar çakışmıyor
});

test('computeQueryImpact: küçük örneklem / çakışan CI → significant false', () => {
  const before = { q1: { query: 'q1', visible: 1, total: 3, rate: 1 / 3 } };
  const after = { q1: { query: 'q1', visible: 2, total: 3, rate: 2 / 3 } };
  const r = computeQueryImpact(before, after, ['q1']);
  assert.equal(r.aggregate.significant, false);
});

test('computeQueryImpact: ölçülen yoksa aggregate güvenli (significant false)', () => {
  const r = computeQueryImpact({}, {}, ['q1']);
  assert.equal(r.measured, 0);
  assert.equal(r.aggregate.significant, false);
});
