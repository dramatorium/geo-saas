// Kod incelemesi turu — saf düzeltmelerin regresyon koruması.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeConversionValue } from '../../services/attribution/aiTraffic.js';
import { isTransientError } from '../../services/withRetry.js';
import { revokeToken } from '../../services/gsc/oauth.js';

// #3 — AI dönüşüm değeri üst-clamp (ROI raporu şişmesin)
test('normalizeConversionValue: 9.999.999,99 üstünü clamp eder', () => {
  assert.equal(normalizeConversionValue(50_000_000), 9_999_999.99);
  assert.equal(normalizeConversionValue(1234.5), 1234.5); // normal değer aynen
  assert.equal(normalizeConversionValue(9_999_999.99), 9_999_999.99);
  assert.equal(normalizeConversionValue(-5), null); // geçersiz
  assert.equal(normalizeConversionValue('abc'), null);
});

// #7 — insufficient_quota KALICI (429 olsa bile fail-fast, retry yok)
test('isTransientError: insufficient_quota retry edilmez (code/type/message)', () => {
  assert.equal(isTransientError({ code: 'insufficient_quota', status: 429 }), false);
  assert.equal(isTransientError({ message: 'You exceeded your current quota (insufficient_quota)' }), false);
  assert.equal(isTransientError({ response: { data: { error: { type: 'insufficient_quota' } } } }), false);
});
test('isTransientError: gerçek geçici hatalar hâlâ retry edilir', () => {
  assert.equal(isTransientError({ status: 429 }), true); // saf rate-limit
  assert.equal(isTransientError({ status: 503 }), true);
  assert.equal(isTransientError({ code: 'ETIMEDOUT' }), true);
  assert.equal(isTransientError({ message: 'rate limit exceeded' }), true);
});

// #5 — GSC token Google'da revoke (idempotent)
test('revokeToken: 200/400 idempotent OK; 5xx false; boş token false', async () => {
  const calls = [];
  const ok200 = async (url, opts) => { calls.push({ url, opts }); return { ok: true, status: 200 }; };
  assert.equal(await revokeToken('tok', { fetchFn: ok200 }), true);
  assert.equal(calls[0].url, 'https://oauth2.googleapis.com/revoke');
  assert.match(calls[0].opts.body, /token=tok/);
  assert.equal(await revokeToken('tok', { fetchFn: async () => ({ ok: false, status: 400 }) }), true);
  assert.equal(await revokeToken('tok', { fetchFn: async () => ({ ok: false, status: 500 }) }), false);
  assert.equal(await revokeToken('', { fetchFn: async () => ({ ok: true, status: 200 }) }), false);
});
