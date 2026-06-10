/**
 * verifyBoostRunHandler guard'ları (ağsız): 404 + 409. Mutlu yol canlı site
 * çektiği için boostVerifier akış testleriyle + canlıda kapsanır.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { verifyBoostRunHandler } from '../controllers/boostController.js';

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
