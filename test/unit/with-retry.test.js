import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withRetry, isTransientError } from '../../services/withRetry.js';

const noSleep = async () => {}; // test ağsız/hızlı

test('isTransientError: 429/5xx/timeout/kota → true; kalıcı → false', () => {
  assert.equal(isTransientError({ status: 429 }), true);
  assert.equal(isTransientError({ response: { status: 503 } }), true);
  assert.equal(isTransientError({ code: 'ETIMEDOUT' }), true);
  assert.equal(isTransientError(new Error('Rate limit exceeded')), true);
  assert.equal(isTransientError({ status: 400 }), false);
  assert.equal(isTransientError(new Error('geçersiz anahtar')), false);
});

test('withRetry: geçici hatada tekrar dener, sonunda başarılı', async () => {
  let calls = 0;
  const r = await withRetry(async () => {
    calls += 1;
    if (calls < 3) throw { status: 429 };
    return 'ok';
  }, { retries: 3, sleep: noSleep });
  assert.equal(r, 'ok');
  assert.equal(calls, 3);
});

test('withRetry: kalıcı hatada tekrar DENEMEZ (hemen fırlatır)', async () => {
  let calls = 0;
  await assert.rejects(withRetry(async () => { calls += 1; throw { status: 400, message: 'bad' }; }, { retries: 3, sleep: noSleep }));
  assert.equal(calls, 1);
});

test('withRetry: tüm denemeler tükenince son hatayı fırlatır', async () => {
  let calls = 0;
  await assert.rejects(
    withRetry(async () => { calls += 1; throw new Error('timeout'); }, { retries: 2, sleep: noSleep }),
    /timeout/,
  );
  assert.equal(calls, 3); // 1 + 2 retry
});
