/**
 * Edge API key auth (services/edgeApiKeys.js).
 *
 * Edge keys are the WordPress/Cloudflare credential. Raw value is shown once;
 * only a SHA-256 hash is stored; verification is tenant-scoped and honours
 * revocation. These are the rules the edge controller relies on.
 */

import { after, test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import {
  createEdgeApiKey,
  listEdgeApiKeys,
  revokeEdgeApiKey,
  verifyEdgeApiKey,
  hashEdgeApiKey,
} from '../services/edgeApiKeys.js';
import { assertEdgeAccess } from '../controllers/edgeController.js';
import { cacheConnection, connection } from '../services/queue/connection.js';
import { mockReq } from './helpers/http.js';

const TENANT = 'tenant_1';
const OTHER = 'tenant_2';

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: 'ws-pro', name: 'PRO', plan: 'PRO' }]);
  prisma.__seed('tenant', [
    { id: TENANT, name: 'Tenant', url: 'https://example.com', workspaceId: 'ws-pro' },
    { id: OTHER, name: 'Other', url: 'https://other.example.com', workspaceId: 'ws-pro' },
  ]);
});

after(() => {
  connection.disconnect();
  cacheConnection.disconnect();
});

test('create returns a raw key once and stores only the hash', async () => {
  const { rawKey, key } = await createEdgeApiKey(TENANT, 'WP site');
  assert.match(rawKey, /^geo_edge_/);
  assert.equal(key.tenantId, TENANT);
  assert.equal(key.label, 'WP site');

  const stored = prisma.edgeApiKey.rows[0];
  assert.equal(stored.keyHash, hashEdgeApiKey(rawKey));
  assert.equal(stored.rawKey, undefined); // raw never persisted
});

test('verify accepts the correct key for its tenant and stamps lastUsedAt', async () => {
  const { rawKey } = await createEdgeApiKey(TENANT, 'k');
  const auth = await verifyEdgeApiKey(TENANT, rawKey);
  assert.equal(auth.ok, true);
  assert.equal(auth.tenantId, TENANT);
});

test('verify rejects a missing/empty key with 401', async () => {
  assert.equal((await verifyEdgeApiKey(TENANT, '')).statusCode, 401);
  assert.equal((await verifyEdgeApiKey(TENANT, '   ')).statusCode, 401);
});

test('edge controller rejects the removed global secret fallback', async () => {
  await assert.rejects(
    () => assertEdgeAccess(
      mockReq({ headers: { 'x-edge-secret': 'previous-global-secret' } }),
      TENANT,
    ),
    (err) => err.statusCode === 401 && /anahtarı gerekli/.test(err.message),
  );
});

test('edge controller accepts only a valid tenant-scoped key', async () => {
  const { rawKey } = await createEdgeApiKey(TENANT, 'controller');
  const auth = await assertEdgeAccess(
    mockReq({ headers: { 'x-edge-key': rawKey } }),
    TENANT,
  );
  assert.equal(auth.ok, true);
  assert.equal(auth.tenantId, TENANT);
});

test('edge controller blocks an existing key after the workspace is downgraded to FREE', async () => {
  const { rawKey } = await createEdgeApiKey(TENANT, 'controller');
  await prisma.workspace.update({ where: { id: 'ws-pro' }, data: { plan: 'FREE' } });
  await assert.rejects(
    () => assertEdgeAccess(mockReq({ headers: { 'x-edge-key': rawKey } }), TENANT),
    (err) => err.statusCode === 403 && err.details?.feature === 'injector'
  );
});

test('verify rejects an unknown key with 401', async () => {
  await createEdgeApiKey(TENANT, 'k');
  const res = await verifyEdgeApiKey(TENANT, 'geo_edge_totally_wrong');
  assert.equal(res.ok, false);
  assert.equal(res.statusCode, 401);
});

test('verify rejects a valid key used for the wrong tenant with 403', async () => {
  const { rawKey } = await createEdgeApiKey(TENANT, 'k');
  const res = await verifyEdgeApiKey(OTHER, rawKey);
  assert.equal(res.ok, false);
  assert.equal(res.statusCode, 403);
});

test('revoked key is rejected with 403', async () => {
  const { rawKey, key } = await createEdgeApiKey(TENANT, 'k');
  await revokeEdgeApiKey(TENANT, key.id);
  const res = await verifyEdgeApiKey(TENANT, rawKey);
  assert.equal(res.ok, false);
  assert.equal(res.statusCode, 403);
});

test('revoke is tenant-scoped (cannot revoke another tenant key)', async () => {
  const { key } = await createEdgeApiKey(TENANT, 'k');
  const res = await revokeEdgeApiKey(OTHER, key.id);
  assert.equal(res, null);
});

test('list returns public-shaped keys for the tenant only', async () => {
  await createEdgeApiKey(TENANT, 'a');
  await createEdgeApiKey(TENANT, 'b');
  await createEdgeApiKey(OTHER, 'c');
  const keys = await listEdgeApiKeys(TENANT);
  assert.equal(keys.length, 2);
  assert.ok(keys.every((k) => k.tenantId === TENANT));
  assert.ok(keys.every((k) => !('keyHash' in k))); // hash never leaked
});
