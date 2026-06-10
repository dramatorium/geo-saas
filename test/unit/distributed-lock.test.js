import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { acquireLock, releaseLock, withLock } from '../../services/queue/distributedLock.js';
import { tenantBoostLockKey, withTenantBoostLock } from '../../services/boost/tenantBoostLock.js';
import { cacheConnection, connection } from '../../services/queue/connection.js';

// distributedLock modülü üst seviyede paylaşılan ioredis bağlantısını içe aktarır;
// testler sahte istemci kullansa da bu bağlantı açılır. Süreç temiz kapansın diye
// kapatıyoruz (edge-key/complete-metric-surfaces testlerindeki kalıp).
after(() => {
  connection.disconnect();
  cacheConnection.disconnect();
});

/**
 * Gerçek Redis'in `SET NX PX` + Lua compare-and-delete semantiğini taklit eden
 * minimal sahte istemci. distributedLock yalnız set/eval kullanır.
 */
function createFakeRedis() {
  const store = new Map();
  return {
    store,
    async set(key, value, ...args) {
      const nx = args.includes('NX');
      if (nx && store.has(key)) return null;
      store.set(key, value);
      return 'OK';
    },
    async eval(script, _numKeys, key, token /*, ttl */) {
      const current = store.get(key);
      if (script.includes('del')) {
        if (current === token) {
          store.delete(key);
          return 1;
        }
        return 0;
      }
      if (script.includes('pexpire')) {
        return current === token ? 1 : 0;
      }
      return 0;
    },
  };
}

test('acquireLock NX ile ikinci alımı engeller, serbest bırakınca tekrar alınabilir', async () => {
  const client = createFakeRedis();

  const first = await acquireLock('k', 1000, client);
  assert.ok(first, 'ilk alım token döndürmeli');

  const second = await acquireLock('k', 1000, client);
  assert.equal(second, null, 'kilit tutuluyorken ikinci alım başarısız olmalı');

  await releaseLock('k', first, client);
  const third = await acquireLock('k', 1000, client);
  assert.ok(third, 'serbest bırakıldıktan sonra tekrar alınabilmeli');
});

test('releaseLock yalnız kendi token sahibinin kilidini düşürür', async () => {
  const client = createFakeRedis();
  const token = await acquireLock('k', 1000, client);

  await releaseLock('k', 'baska-token', client); // yabancı token: silmemeli
  assert.equal(client.store.get('k'), token, 'yabancı token kilidi düşürmemeli');

  await releaseLock('k', token, client);
  assert.equal(client.store.has('k'), false);
});

test('withLock kilidi alır, fn bir kez çalışır ve sonunda kilit serbest kalır', async () => {
  const client = createFakeRedis();
  let calls = 0;

  const { acquired, result } = await withLock('k', { ttlMs: 1000, client }, async () => {
    calls += 1;
    return 42;
  });

  assert.equal(acquired, true);
  assert.equal(result, 42);
  assert.equal(calls, 1);
  assert.equal(client.store.has('k'), false, 'fn bittikten sonra kilit serbest kalmalı');
});

test('withLock: kilit başka instansta tutuluyorken fn HİÇ çalışmaz', async () => {
  const client = createFakeRedis();
  const held = await acquireLock('k', 5000, client); // başka worker tutuyor
  assert.ok(held);

  let calls = 0;
  const { acquired, result } = await withLock('k', { ttlMs: 1000, client }, async () => {
    calls += 1;
    return 'should-not-run';
  });

  assert.equal(acquired, false);
  assert.equal(result, null);
  assert.equal(calls, 0, 'kilit alınamadığında iş çalıştırılmamalı (çift-çalıştırma önlenir)');
  assert.equal(client.store.get('k'), held, 'mevcut kilit dokunulmadan kalmalı');
});

test('withLock: aynı anda iki çağrıdan yalnız biri kilidi alır', async () => {
  const client = createFakeRedis();
  let concurrent = 0;
  let maxConcurrent = 0;
  let ranCount = 0;

  const work = () =>
    withLock('k', { ttlMs: 1000, client }, async () => {
      ranCount += 1;
      concurrent += 1;
      maxConcurrent = Math.max(maxConcurrent, concurrent);
      await new Promise((r) => setImmediate(r));
      concurrent -= 1;
    });

  const [a, b] = await Promise.all([work(), work()]);

  assert.equal(ranCount, 1, 'iki eşzamanlı tetiklemeden yalnız biri çalışmalı');
  assert.equal(maxConcurrent, 1);
  assert.equal([a.acquired, b.acquired].filter(Boolean).length, 1);
});

test('withLock fn fırlatırsa kilit yine serbest bırakılır', async () => {
  const client = createFakeRedis();

  await assert.rejects(
    withLock('k', { ttlMs: 1000, client }, async () => {
      throw new Error('boom');
    }),
    /boom/
  );

  assert.equal(client.store.has('k'), false, 'hata durumunda da kilit serbest kalmalı');
  const reacquire = await acquireLock('k', 1000, client);
  assert.ok(reacquire);
});

test('tenant Boost kilidi aynı tenant işlerini sıraya alır', async () => {
  const client = createFakeRedis();
  let releaseFirst;
  const firstMayFinish = new Promise((resolve) => { releaseFirst = resolve; });
  const order = [];
  const lockFn = (key, options, fn) => withLock(key, { ...options, client }, fn);
  const options = {
    lockFn,
    waitMs: 1000,
    pollMs: 1,
    sleep: () => new Promise((resolve) => setImmediate(resolve)),
  };

  const first = withTenantBoostLock('tenant-a', async () => {
    order.push('first-start');
    await firstMayFinish;
    order.push('first-end');
  }, options);
  await new Promise((resolve) => setImmediate(resolve));
  const second = withTenantBoostLock('tenant-a', async () => {
    order.push('second-start');
  }, options);
  await new Promise((resolve) => setImmediate(resolve));

  assert.deepEqual(order, ['first-start']);
  releaseFirst();
  await Promise.all([first, second]);
  assert.deepEqual(order, ['first-start', 'first-end', 'second-start']);
  assert.equal(client.store.has(tenantBoostLockKey('tenant-a')), false);
});
