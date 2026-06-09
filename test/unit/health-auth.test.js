/**
 * Operasyon health koruması (#19) — /deep public olmamalı.
 * healthAuth: doğru X-Health-Token geçer; token yok/yanlış + JWT yok → 401.
 * (ADMIN-JWT yolu zaten authenticate/checkRole testleriyle kapsanıyor.)
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { healthAuth, checkHealthToken } from '../../middleware/healthAuth.js';

// test/setup.js ile aynı değer.
const TOKEN = 'test-health-check-token-please-change';

function capture() {
  const next = (err) => { next.calls.push(err); };
  next.calls = [];
  return next;
}

test('checkHealthToken sabit-zamanlı eşleşir; boş/uzunluk farkını reddeder', () => {
  assert.equal(checkHealthToken('abc', 'abc'), true);
  assert.equal(checkHealthToken('abc', 'abd'), false);
  assert.equal(checkHealthToken('abc', 'abcd'), false); // uzunluk farkı
  assert.equal(checkHealthToken('', ''), false);         // boş asla geçerli değil
  assert.equal(checkHealthToken(undefined, TOKEN), false);
  assert.equal(checkHealthToken(TOKEN, undefined), false);
});

test('healthAuth doğru X-Health-Token ile hatasız geçer', () => {
  const next = capture();
  healthAuth({ headers: { 'x-health-token': TOKEN } }, {}, next);
  assert.equal(next.calls.length, 1);
  assert.equal(next.calls[0], undefined); // next() — hata yok
});

test('healthAuth yanlış token + JWT yok → 401', () => {
  const next = capture();
  healthAuth({ headers: { 'x-health-token': 'yanlis-token' } }, {}, next);
  assert.equal(next.calls.length, 1);
  assert.ok(next.calls[0] instanceof Error);
  assert.equal(next.calls[0].statusCode, 401);
});

test('healthAuth token yok + JWT yok → 401 (public DEĞİL)', () => {
  const next = capture();
  healthAuth({ headers: {} }, {}, next);
  assert.equal(next.calls.length, 1);
  assert.ok(next.calls[0] instanceof Error);
  assert.equal(next.calls[0].statusCode, 401);
});
