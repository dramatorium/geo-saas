/**
 * GSC sinyali — index özetinden teşhis öğesi (saf).
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gscSignal } from '../../services/gsc/signal.js';

test('bağlı değil → not_connected (info)', () => {
  const s = gscSignal(null, { connected: false });
  assert.equal(s.state, 'not_connected');
  assert.equal(s.severity, 'info');
});

test('bağlı ama veri yok → pending', () => {
  assert.equal(gscSignal(null, { connected: true }).state, 'pending');
  assert.equal(gscSignal({ checked: 0 }, { connected: true }).state, 'pending');
});

test('hepsi indexli → ok (good)', () => {
  const s = gscSignal({ checked: 2, indexed: 2, problems: [] }, { connected: true });
  assert.equal(s.state, 'ok');
  assert.equal(s.severity, 'good');
});

test('hiçbiri indexli değil → critical', () => {
  const s = gscSignal({ checked: 1, indexed: 0, problems: [{ url: 'a', verdict: 'FAIL' }] }, { connected: true });
  assert.equal(s.state, 'problem');
  assert.equal(s.severity, 'critical');
  assert.match(s.detail, /indexli/i);
});

test('kısmen indexli → warning; robots engeli detayda belirtilir', () => {
  const s = gscSignal({
    checked: 3, indexed: 2,
    problems: [{ url: 'c', verdict: 'NEUTRAL', robotsTxtState: 'DISALLOWED' }],
  }, { connected: true });
  assert.equal(s.severity, 'warning');
  assert.match(s.detail, /robots\.txt/i);
});
