import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assessGuarantee } from '../../services/growth/guarantee.js';

test('assessGuarantee: sonuç yok → no_data', () => {
  assert.equal(assessGuarantee(null).status, 'no_data');
  assert.equal(assessGuarantee({}).status, 'no_data');
  assert.equal(assessGuarantee(null).eligibleForRefund, false);
});

test('assessGuarantee: anlamlı +artış → met', () => {
  const r = assessGuarantee({ deltaPct: 18, significant: true, measuredQueries: 12 });
  assert.equal(r.status, 'met');
  assert.equal(r.eligibleForRefund, false);
  assert.match(r.headline, /karşılandı/i);
});

test('assessGuarantee: olumlu ama anlamlı değil → on_track', () => {
  const r = assessGuarantee({ deltaPct: 6, significant: false });
  assert.equal(r.status, 'on_track');
  assert.equal(r.eligibleForRefund, false);
});

test('assessGuarantee: artış yok → not_met + iade hakkı (dürüst)', () => {
  const r = assessGuarantee({ deltaPct: 0, significant: false });
  assert.equal(r.status, 'not_met');
  assert.equal(r.eligibleForRefund, true);
  const neg = assessGuarantee({ deltaPct: -3, significant: false });
  assert.equal(neg.status, 'not_met');
  assert.equal(neg.eligibleForRefund, true);
});

test('assessGuarantee: anlamlı ama küçük artış (<5 puan) → met DEĞİL', () => {
  const r = assessGuarantee({ deltaPct: 3, significant: true });
  assert.notEqual(r.status, 'met'); // eşik MIN_DELTA=5
});
