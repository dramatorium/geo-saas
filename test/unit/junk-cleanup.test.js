import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanupJunkAccounts, isDomainBlocked, blockEmailDomain } from '../../services/auth/junkCleanup.js';

/** Prisma'sız mock db (cleanup mantığını ağsız test eder).
 *
 * ⚠️ `paymentCounts` / `tenantCounts` / `plans` 08-17'de EKLENDİ: silme artık
 *    DEĞER TAŞIYAN workspace'i (ödeme, tenant ya da ücretli plan) koruyor.
 *    Varsayılanları boş, yani mevcut senaryolar aynı davranıyor. */
function mockDb({ users = [], otherUserCounts = {}, paymentCounts = {}, tenantCounts = {}, plans = {} } = {}) {
  const state = { deletedUsers: [], deletedWorkspaces: [], deletedTenantsFor: [], blocked: [] };
  const db = {
    user: {
      findMany: async () => users,
      count: async ({ where }) => otherUserCounts[where.workspaceId] || 0,
      delete: async ({ where }) => { state.deletedUsers.push(where.id); },
    },
    payment: { count: async ({ where }) => paymentCounts[where.workspaceId] || 0 },
    tenant: {
      count: async ({ where }) => tenantCounts[where.workspaceId] || 0,
      deleteMany: async ({ where }) => { state.deletedTenantsFor.push(where.workspaceId); },
    },
    workspace: {
      findUnique: async ({ where }) => ({ plan: plans[where.id] || 'FREE' }),
      delete: async ({ where }) => { state.deletedWorkspaces.push(where.id); },
    },
    blockedEmailDomain: { upsert: async ({ create }) => { state.blocked.push(create.domain); } },
    $transaction: async (fn) => fn(db),
  };
  return { db, state };
}

test('cleanupJunkAccounts: disposable+doğrulanmamış silinir+bloklanır; meşru atlanır; paylaşılan ws korunur', async () => {
  const { db, state } = mockDb({
    users: [
      { id: 'u1', email: 'a@temp.xyz', workspaceId: 'w1' },     // disposable, sole-üye → sil + ws sil
      { id: 'u2', email: 'real@gmail.com', workspaceId: 'w2' }, // meşru → ATLA
      { id: 'u3', email: 'b@temp.xyz', workspaceId: 'w3' },     // disposable, paylaşılan → user sil, ws KORU
    ],
    otherUserCounts: { w3: 2 },
  });
  const isDisposable = (e) => String(e).endsWith('@temp.xyz');
  const r = await cleanupJunkAccounts({ db, isDisposable, olderThanDays: 7 });

  assert.equal(r.scanned, 3);
  assert.equal(r.deleted, 2);                                   // u1 + u3 (u2 meşru atlandı)
  assert.deepEqual(state.deletedUsers.sort(), ['u1', 'u3']);
  assert.deepEqual(state.deletedWorkspaces, ['w1']);            // yalnız sole-üye workspace
  assert.deepEqual(state.deletedTenantsFor, ['w1']);
  assert.equal(r.blockedDomains.length, 2);
  assert.ok(r.blockedDomains.every((d) => d === 'temp.xyz'));
});

test('cleanupJunkAccounts: hiç disposable aday yoksa silme yok', async () => {
  const { db, state } = mockDb({ users: [{ id: 'x', email: 'a@gmail.com', workspaceId: 'w' }] });
  const r = await cleanupJunkAccounts({ db, isDisposable: () => false });
  assert.equal(r.deleted, 0);
  assert.equal(state.deletedUsers.length, 0);
});

test('isDomainBlocked: model yoksa defansif false; varsa lookup', async () => {
  assert.equal(await isDomainBlocked('x.com', {}), false);                 // model yok
  const db = { blockedEmailDomain: { findUnique: async ({ where }) => (where.domain === 'bad.com' ? { domain: 'bad.com' } : null) } };
  assert.equal(await isDomainBlocked('BAD.com', db), true);                // lowercase normalize
  assert.equal(await isDomainBlocked('ok.com', db), false);
});

test('blockEmailDomain: upsert çağrılır (idempotent); model yoksa false', async () => {
  let upserted = null;
  const db = { blockedEmailDomain: { upsert: async ({ create }) => { upserted = create; } } };
  assert.equal(await blockEmailDomain('Foo.com', { reason: 'r', db }), true);
  assert.equal(upserted.domain, 'foo.com');
  assert.equal(await blockEmailDomain('x.com', { db: {} }), false);
});

test('cleanupJunkAccounts: DEGER TASIYAN workspace silinmez (odeme / tenant / ucretli plan)', async () => {
  /* ⚠️⚠️ Bu dosyanin basligi silmenin guvenli oldugunu su gerekcyle savunuyordu:
     "dogrulanmamis hesap zaten login olamaz -> tenant/aktivite yok".
     08-10 ve 08-14 gevsek-kapi kararlarindan sonra o cumlenin UC AYAGI DA
     yanlis: `authenticateOnboarding` dogrulanmamis kullaniciyi geciriyor ve o
     kullanici site ekleyebiliyor, ODEME yapabiliyor, tarama baslatabiliyor.
     Olculdu: PRO planli, tenant'li bir workspace plan/abonelik hic sorulmadan
     tenant'lariyla birlikte siliniyordu; workspace cascade'i Payment ve kullanim
     satirlarini da goturuyor.
     ⚠️ Kullanici kaydi YINE siliniyor (disposable + dogrulanmamis); korunan sey
        DEGER TASIYAN workspace. Yanlis silmenin bedeli, fazladan duran bos bir
        workspace'ten kat kat agir. */
  const { db, state } = mockDb({
    users: [
      { id: 'p1', email: 'a@temp.xyz', workspaceId: 'ws-odeme' },
      { id: 'p2', email: 'b@temp.xyz', workspaceId: 'ws-tenant' },
      { id: 'p3', email: 'c@temp.xyz', workspaceId: 'ws-plan' },
      { id: 'p4', email: 'd@temp.xyz', workspaceId: 'ws-bos' },
    ],
    paymentCounts: { 'ws-odeme': 1 },
    tenantCounts: { 'ws-tenant': 3 },
    plans: { 'ws-plan': 'PRO' },
  });
  const isDisposable = (e) => String(e).endsWith('@temp.xyz');
  await cleanupJunkAccounts({ db, isDisposable, olderThanDays: 7 });

  // Dordunun de KULLANICISI siliniyor.
  assert.deepEqual(state.deletedUsers.sort(), ['p1', 'p2', 'p3', 'p4']);

  // Ama yalniz DEGER TASIMAYAN workspace siliniyor.
  assert.deepEqual(state.deletedWorkspaces, ['ws-bos'], 'deger tasiyan workspace silinmis');
  assert.deepEqual(state.deletedTenantsFor, ['ws-bos'], 'deger tasiyan workspace"in tenant"lari silinmis');
});
