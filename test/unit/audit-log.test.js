import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recordAudit, listAuditLogs, pruneAuditLogs } from '../../services/audit/auditLog.js';

function mockDb() {
  const rows = [];
  return {
    rows,
    auditLog: {
      create: async ({ data }) => { rows.push(data); return data; },
      findMany: async ({ where = {}, take = 100 } = {}) => rows
        .filter((r) => (!where.action || r.action === where.action) && (!where.userId || r.userId === where.userId))
        .slice(0, take),
      deleteMany: async ({ where }) => {
        const cut = where.createdAt.lt;
        const before = rows.length;
        for (let i = rows.length - 1; i >= 0; i -= 1) if (rows[i].createdAt < cut) rows.splice(i, 1);
        return { count: before - rows.length };
      },
    },
  };
}

test('recordAudit: yazar + alanları kırpar; action yoksa/model yoksa false', async () => {
  const db = mockDb();
  assert.equal(await recordAudit({ action: 'login', userId: 'u1', ip: '1.2.3.4', meta: { role: 'CLIENT' } }, db), true);
  assert.equal(db.rows.length, 1);
  assert.equal(db.rows[0].action, 'login');
  assert.equal(db.rows[0].userId, 'u1');
  assert.equal(await recordAudit({ userId: 'x' }, db), false);   // action yok
  assert.equal(await recordAudit({ action: 'x' }, {}), false);   // model yok → defansif
});

test('recordAudit: db patlarsa ASLA fırlatmaz (best-effort)', async () => {
  const db = { auditLog: { create: async () => { throw new Error('db down'); } } };
  assert.equal(await recordAudit({ action: 'login' }, db), false); // throw yutuldu
});

test('listAuditLogs: en yeniler + action/userId filtresi; model yoksa []', async () => {
  const db = mockDb();
  await recordAudit({ action: 'login', userId: 'u1' }, db);
  await recordAudit({ action: 'login_failed', userId: 'u2' }, db);
  assert.equal((await listAuditLogs({}, db)).length, 2);
  assert.equal((await listAuditLogs({ action: 'login_failed' }, db)).length, 1);
  assert.deepEqual(await listAuditLogs({}, {}), []); // model yok
});

test('pruneAuditLogs: eskileri siler; model yoksa 0', async () => {
  const db = mockDb();
  db.rows.push({ action: 'old', createdAt: new Date(Date.now() - 400 * 86400000) });
  db.rows.push({ action: 'new', createdAt: new Date() });
  const deleted = await pruneAuditLogs({ retentionDays: 365, db });
  assert.equal(deleted, 1);
  assert.equal(db.rows.length, 1);
  assert.equal(db.rows[0].action, 'new');
  assert.equal(await pruneAuditLogs({ db: {} }), 0);
});
