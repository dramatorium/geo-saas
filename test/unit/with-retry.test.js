import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withRetry, isTransientError, retryAfterMs } from '../../services/withRetry.js';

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

/* ==========================================================================
   RETRY-AFTER (2026-09-06). Sağlayıcının "şu kadar bekle" başlığı eskiden
   YALNIZ `services/citation/gemini.js` iç döngüsünde okunuyordu. O iç döngüler
   tekrar-çarpımı bug'ı yüzünden kapatıldı; başlık okunmaya devam etsin diye
   sorumluluk buraya taşındı. Aşağısı o taşımanın nöbetçisi.
   ========================================================================== */

function hataUret(status, basliklar = {}) {
  const err = new Error(`Request failed with status code ${status}`);
  err.response = { status, headers: basliklar, data: {} };
  return err;
}

test('retryAfterMs: saniye biçimini ms\'ye çevirir', () => {
  assert.equal(retryAfterMs(hataUret(429, { 'retry-after': '30' })), 30_000);
  assert.equal(retryAfterMs(hataUret(429, { 'retry-after': 5 })), 5_000);
});

test('retryAfterMs: HTTP-date biçimini de kabul eder (RFC 9110 ikisine de izin veriyor)', () => {
  const ileri = new Date(Date.now() + 12_000).toUTCString();
  const ms = retryAfterMs(hataUret(429, { 'retry-after': ileri }));
  assert.ok(ms > 8_000 && ms <= 13_000, `beklenen ~12sn, gelen ${ms}`);
});

test('retryAfterMs: başlık yoksa / bozuksa / geçmişteyse null (uydurma değer üretmiyor)', () => {
  assert.equal(retryAfterMs(hataUret(429)), null);
  assert.equal(retryAfterMs(hataUret(429, { 'retry-after': '' })), null);
  assert.equal(retryAfterMs(hataUret(429, { 'retry-after': 'yakinda' })), null);
  assert.equal(retryAfterMs(hataUret(429, { 'retry-after': '0' })), null);
  assert.equal(retryAfterMs(hataUret(429, { 'retry-after': new Date(Date.now() - 60_000).toUTCString() })), null);
  assert.equal(retryAfterMs(null), null);
  assert.equal(retryAfterMs(new Error('ağ')), null);
});

test('⚠️ Retry-After TAVANI aşıyorsa hiç tekrar edilmiyor (sağlayıcıyı zorlamak yerine dürüstçe düşüyoruz)', async () => {
  let cagri = 0;
  const uykular = [];
  await assert.rejects(withRetry(
    async () => { cagri += 1; throw hataUret(429, { 'retry-after': '90' }); },
    { retries: 2, baseDelayMs: 3_000, maxDelayMs: 20_000, sleep: async (ms) => { uykular.push(ms); } },
  ));
  assert.equal(cagri, 1, '90 saniye beklemesi istenmişken tekrar denenmemeliydi');
  assert.deepEqual(uykular, [], 'hiç uyunmamalıydı');
});

test('⚠️ Retry-After üstel beklemeden UZUNSA sağlayıcıya uyuluyor', async () => {
  const uykular = [];
  await assert.rejects(withRetry(
    async () => { throw hataUret(429, { 'retry-after': '10' }); },
    { retries: 2, baseDelayMs: 3_000, maxDelayMs: 20_000, sleep: async (ms) => { uykular.push(ms); } },
  ));
  assert.deepEqual(uykular, [10_000, 10_000], 'sağlayıcının dediği süre kullanılmalıydı');
});

test('⚠️ Retry-After üstel beklemeden KISAYSA üstel süre korunuyor (baskıyı azaltan taraf biziz)', async () => {
  const uykular = [];
  await assert.rejects(withRetry(
    async () => { throw hataUret(429, { 'retry-after': '1' }); },
    { retries: 2, baseDelayMs: 3_000, maxDelayMs: 20_000, sleep: async (ms) => { uykular.push(ms); } },
  ));
  assert.deepEqual(uykular, [3_000, 6_000], '1 saniyeye inilmemeliydi');
});

test('withRetry: kendi üstel beklememiz tavanla sınırlanıyor', async () => {
  const uykular = [];
  await assert.rejects(withRetry(
    async () => { throw hataUret(503); },
    { retries: 3, baseDelayMs: 10_000, maxDelayMs: 20_000, sleep: async (ms) => { uykular.push(ms); } },
  ));
  assert.deepEqual(uykular, [10_000, 20_000, 20_000], 'tavan uygulanmalıydı');
});
