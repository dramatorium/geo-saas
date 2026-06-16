import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidEmailFormat, isDisposableEmail, hasMxRecord, validateRegistrationEmail, emailDomain,
  checkDisposableViaApi,
} from '../../services/auth/emailGuard.js';

/** validator.pizza yanıtını taklit eden fetch. */
function fakeFetch(body, { ok = true } = {}) {
  return async () => ({ ok, json: async () => body });
}

test('isValidEmailFormat: şekil kontrolü', () => {
  assert.equal(isValidEmailFormat('user@example.com'), true);
  assert.equal(isValidEmailFormat('a.b+tag@sub.example.co.uk'), true);
  assert.equal(isValidEmailFormat('notanemail'), false);   // @ yok
  assert.equal(isValidEmailFormat('a@b'), false);          // TLD/nokta yok
  assert.equal(isValidEmailFormat('a b@c.com'), false);    // boşluk
  assert.equal(isValidEmailFormat(''), false);
  assert.equal(isValidEmailFormat(`${'x'.repeat(250)}@example.com`), false); // >254
});

test('emailDomain: domaini ayıklar (lowercase)', () => {
  assert.equal(emailDomain('User@Example.COM'), 'example.com');
  assert.equal(emailDomain('bad'), '');
});

test('isDisposableEmail: 121k offline liste + curated ek + alt-domain + ek liste; meşru reddetmez', () => {
  assert.equal(isDisposableEmail('x@mailinator.com'), true);       // pakette
  assert.equal(isDisposableEmail('x@foo.mailinator.com'), true);   // alt-domain
  assert.equal(isDisposableEmail('x@yopmail.com'), true);
  assert.equal(isDisposableEmail('x@hotkev.com'), true);           // curated ek (pakette YOK)
  assert.equal(isDisposableEmail('x@preparmy.com'), true);         // curated ek (pakette YOK)
  assert.equal(isDisposableEmail('x@gmail.com'), false);           // meşru
  assert.equal(isDisposableEmail('x@sirket.com.tr'), false);
  assert.equal(isDisposableEmail('x@kotu.test', ['kotu.test']), true); // ek liste
});

test('checkDisposableViaApi: enjekte fetch — disposable/değil/fail-open', async () => {
  assert.equal(await checkDisposableViaApi('x@new.com', { fetchFn: fakeFetch({ disposable: true }) }), true);
  assert.equal(await checkDisposableViaApi('x@gmail.com', { fetchFn: fakeFetch({ disposable: false }) }), false);
  // 429/5xx (!ok) → bilinmiyor → fail-open null
  assert.equal(await checkDisposableViaApi('x@new.com', { fetchFn: fakeFetch({}, { ok: false }) }), null);
  // ağ hatası → fail-open null
  assert.equal(await checkDisposableViaApi('x@new.com', { fetchFn: async () => { throw new Error('net'); } }), null);
  // alan yoksa → null
  assert.equal(await checkDisposableViaApi('x@new.com', { fetchFn: fakeFetch({ foo: 1 }) }), null);
});

test('checkDisposableViaApi: cache hit → fetch tekrar çağrılmaz (rate-limit koruması)', async () => {
  const store = new Map();
  const cache = { get: async (k) => (store.has(k) ? store.get(k) : null), set: async (k, v) => { store.set(k, v); } };
  let calls = 0;
  const ff = () => { calls += 1; return Promise.resolve({ ok: true, json: async () => ({ disposable: true }) }); };
  assert.equal(await checkDisposableViaApi('a@new1.com', { fetchFn: ff, cache }), true);  // API + cache'ler
  assert.equal(calls, 1);
  assert.equal(await checkDisposableViaApi('b@new1.com', { fetchFn: ff, cache }), true);  // aynı domain → cache
  assert.equal(calls, 1); // fetch ARTMADI
});

test('validateRegistrationEmail: API katmanı offline kaçırınca yeni domaini yakalar', async () => {
  // Offline temiz (new-temp.com listede yok) ama API disposable diyor → reddet.
  const r = await validateRegistrationEmail('x@new-temp.com', { useApi: true, fetchFn: fakeFetch({ disposable: true }) });
  assert.equal(r.code, 'EMAIL_DISPOSABLE');
  // API değil diyor → geçer.
  const ok = await validateRegistrationEmail('real@gmail.com', { useApi: true, fetchFn: fakeFetch({ disposable: false }) });
  assert.equal(ok.ok, true);
  // API down (fail-open) → geçer (meşru kullanıcıyı bloklama).
  const failOpen = await validateRegistrationEmail('x@new-temp.com', { useApi: true, fetchFn: async () => { throw new Error('down'); } });
  assert.equal(failOpen.ok, true);
});

test('validateRegistrationEmail: format → disposable → ok', async () => {
  assert.equal((await validateRegistrationEmail('notanemail')).code, 'EMAIL_INVALID');
  assert.equal((await validateRegistrationEmail('x@mailinator.com')).code, 'EMAIL_DISPOSABLE');
  assert.equal((await validateRegistrationEmail('real@gmail.com')).ok, true);
  // blockDisposable kapalıyken disposable geçer
  assert.equal((await validateRegistrationEmail('x@mailinator.com', { blockDisposable: false })).ok, true);
});

test('hasMxRecord: enjekte resolveMx — kayıt var/yok/geçici hata (fail-open)', async () => {
  assert.equal(await hasMxRecord('example.com', { resolveMx: async () => [{ exchange: 'mx.example.com', priority: 10 }] }), true);
  const nx = async () => { const e = new Error('not found'); e.code = 'ENOTFOUND'; throw e; };
  assert.equal(await hasMxRecord('yokdomain.test', { resolveMx: nx }), false);
  const transient = async () => { const e = new Error('timeout'); e.code = 'ETIMEOUT'; throw e; };
  assert.equal(await hasMxRecord('example.com', { resolveMx: transient }), true); // fail-open
});

test('validateRegistrationEmail: blockedDomainCheck (otomatik kara liste) → EMAIL_BLOCKED', async () => {
  const r = await validateRegistrationEmail('x@blocked.io', { blockedDomainCheck: async (d) => d === 'blocked.io' });
  assert.equal(r.code, 'EMAIL_BLOCKED');
  const ok = await validateRegistrationEmail('real@gmail.com', { blockedDomainCheck: async () => false });
  assert.equal(ok.ok, true);
  // lookup patlarsa bloklamayı bozma (fail-open)
  const failOpen = await validateRegistrationEmail('real@gmail.com', { blockedDomainCheck: async () => { throw new Error('db'); } });
  assert.equal(failOpen.ok, true);
});

test('validateRegistrationEmail: requireMx → MX yoksa EMAIL_NO_MX', async () => {
  const nx = async () => { const e = new Error('nx'); e.code = 'ENOTFOUND'; throw e; };
  const r = await validateRegistrationEmail('user@yokdomain.test', { requireMx: true, resolveMx: nx });
  assert.equal(r.code, 'EMAIL_NO_MX');
  const okMx = async () => [{ exchange: 'mx', priority: 1 }];
  const r2 = await validateRegistrationEmail('user@realdomain.com', { requireMx: true, resolveMx: okMx });
  assert.equal(r2.ok, true);
});
