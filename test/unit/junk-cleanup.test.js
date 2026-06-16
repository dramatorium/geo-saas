import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanupJunkAccounts, isDomainBlocked, blockEmailDomain } from '../../services/auth/junkCleanup.js';

/** Prisma'sız mock db (cleanup mantığını ağsız test eder). */
function mockDb({ users = [], otherUserCounts = {} } = {}) {
  const state = { deletedUsers: [], deletedWorkspaces: [], deletedTenantsFor: [], blocked: [] };
  const db = {
    user: {
      findMany: async () => users,
      count: async ({ where }) => otherUserCounts[where.workspaceId] || 0,
      delete: async ({ where }) => { state.deletedUsers.push(where.id); },
    },
    tenant: { deleteMany: async ({ where }) => { state.deletedTenantsFor.push(where.workspaceId); } },
    workspace: { delete: async ({ where }) => { state.deletedWorkspaces.push(where.id); } },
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
