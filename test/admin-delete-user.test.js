/**
 * Admin kullanıcı silme (fake DB): guardrail'ler — kendini silemez, son ADMIN
 * silinemez, bulunamayan 404. controllers/adminController.deleteUser.
 */

import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { deleteUser } from '../controllers/adminController.js';
// adminController → dlq → queue → connection.js (ioredis) modül-yükünde açılır.
// CI'da (Redis yok) süreç asılmasın diye paylaşılan bağlantıları kapat (suite kalıbı).
import { connection, cacheConnection } from '../services/queue/connection.js';

function makeRes() {
  return {
    statusCode: null,
    body: null,
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
  };
}

const ADMIN_A = 'admin-a';
const ADMIN_B = 'admin-b';
const CLIENT = 'client-1';

function seedUsers(rows) {
  prisma.__seed('user', rows);
}

beforeEach(() => {
  prisma.__reset();
});

after(() => {
  connection.disconnect();
  cacheConnection.disconnect();
});

test('deleteUser: CLIENT hesabı silinir → 200 + DB\'den kaldırılır', async () => {
  seedUsers([
    { id: ADMIN_A, email: 'admin@okamihub.com', role: 'ADMIN' },
    { id: CLIENT, email: 'musteri@firma.com', role: 'CLIENT' },
  ]);

  const res = makeRes();
  await deleteUser({ params: { userId: CLIENT }, user: { sub: ADMIN_A } }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.error, false);
  assert.equal(res.body.deleted.id, CLIENT);
  assert.equal(res.body.deleted.email, 'musteri@firma.com');
  assert.equal(await prisma.user.count({}), 1);
  assert.equal(await prisma.user.findUnique({ where: { id: CLIENT } }), null);
});

test('deleteUser: kendi hesabını silemez → 400', async () => {
  seedUsers([
    { id: ADMIN_A, email: 'admin@okamihub.com', role: 'ADMIN' },
    { id: ADMIN_B, email: 'admin@okamihub.com', role: 'ADMIN' },
  ]);

  const res = makeRes();
  await assert.rejects(
    () => deleteUser({ params: { userId: ADMIN_A }, user: { sub: ADMIN_A } }, res),
    (err) => err.statusCode === 400 && /kendi/i.test(err.message),
  );
  assert.equal(await prisma.user.count({}), 2); // hiçbiri silinmedi
});

test('deleteUser: bulunamayan kullanıcı → 404', async () => {
  seedUsers([{ id: ADMIN_A, email: 'admin@okamihub.com', role: 'ADMIN' }]);
  await assert.rejects(
    () => deleteUser({ params: { userId: 'yok' }, user: { sub: ADMIN_A } }, makeRes()),
    (err) => err.statusCode === 404,
  );
});

test('deleteUser: son ADMIN silinemez → 400', async () => {
  seedUsers([
    { id: ADMIN_A, email: 'admin@okamihub.com', role: 'ADMIN' },
    { id: CLIENT, email: 'musteri@firma.com', role: 'CLIENT' },
  ]);
  // Tek ADMIN var; başka bir admin (kendisi değil) onu silmeye çalışırsa da bloklanır.
  await assert.rejects(
    () => deleteUser({ params: { userId: ADMIN_A }, user: { sub: CLIENT } }, makeRes()),
    (err) => err.statusCode === 400 && /son admin/i.test(err.message),
  );
  assert.equal(await prisma.user.count({ where: { role: 'ADMIN' } }), 1);
});

test('deleteUser: iki ADMIN varken biri silinebilir → 200 (son-admin guard tetiklenmez)', async () => {
  seedUsers([
    { id: ADMIN_A, email: 'admin@okamihub.com', role: 'ADMIN' },
    { id: ADMIN_B, email: 'admin@okamihub.com', role: 'ADMIN' },
  ]);

  const res = makeRes();
  await deleteUser({ params: { userId: ADMIN_B }, user: { sub: ADMIN_A } }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.deleted.email, 'admin@okamihub.com');
  assert.equal(await prisma.user.count({ where: { role: 'ADMIN' } }), 1);
  assert.equal((await prisma.user.findUnique({ where: { id: ADMIN_A } })).email, 'admin@okamihub.com');
});
