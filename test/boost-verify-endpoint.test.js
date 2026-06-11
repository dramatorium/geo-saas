/**
 * verifyBoostRunHandler guard'ları (ağsız): 404 + 409. Mutlu yol canlı site
 * çektiği için boostVerifier akış testleriyle + canlıda kapsanır.
 */

import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { verifyBoostRunHandler } from '../controllers/boostController.js';
import { cacheConnection, connection } from '../services/queue/connection.js';

// boostController → runService → redisCache paylaşılan ioredis bağlantısını açar;
// süreç temiz kapansın diye kapat (yoksa node --test asılı kalır — bkz. edge-key testi).
after(() => {
  connection.disconnect();
  cacheConnection.disconnect();
});

function makeRes() {
  return { code: null, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
}

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('tenant', [{ id: 't1', url: 'https://x.com', name: 'X', workspaceId: 'w1' }]);
});

test('verify: olmayan boost → 404', async () => {
  await assert.rejects(
    () => verifyBoostRunHandler({ params: { id: 't1', runId: 'yok' } }, makeRes()),
    (err) => err.statusCode === 404,
  );
});

test('verify: zaten sonuçlanmış (VERIFIED) boost → 409', async () => {
  prisma.__seed('boostRun', [{ id: 'b1', tenantId: 't1', status: 'VERIFIED', beforeAssets: [], afterAssets: [] }]);
  await assert.rejects(
    () => verifyBoostRunHandler({ params: { id: 't1', runId: 'b1' } }, makeRes()),
    (err) => err.statusCode === 409,
  );
});

test('verify: DEPLOYED boost dağıtım tarihini sıfırlamadan doğrudan etki ölçümüne geçer', async () => {
  const deployedAt = new Date('2026-06-01T00:00:00.000Z');
  prisma.__seed('boostRun', [{
    id: 'b-deployed',
    tenantId: 't1',
    status: 'DEPLOYED',
    targetQueries: ['q1'],
    beforeAssets: [],
    afterAssets: [],
    deployedAt,
  }]);
  const res = makeRes();

  await verifyBoostRunHandler({ params: { id: 't1', runId: 'b-deployed' } }, res);

  assert.equal(res.code, 200);
  assert.deepEqual(res.body.deploy, { status: 'DEPLOYED', reason: 'already_deployed' });
  assert.equal((await prisma.boostRun.findUnique({ where: { id: 'b-deployed' } })).deployedAt.toISOString(), deployedAt.toISOString());
});
