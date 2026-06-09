/**
 * GSC controller — env'siz test edilebilir yollar: yapılandırılmamış guard (503),
 * status (bağlı değil / seeded bağlı), disconnect. (OAuth/HTTP yolları Faz 2 saf
 * testlerinde + canlıda doğrulanır.)
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { gscConnect, gscStatus, gscDisconnect } from '../controllers/gscController.js';

const TENANT_ID = 'tenant-gsc';

function makeRes() {
  return {
    statusCode: null,
    body: null,
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
  };
}

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('tenant', [{ id: TENANT_ID, name: 'GSC Tenant', url: 'https://example.com', workspaceId: 'ws-1' }]);
});

test('gscConnect: GSC yapılandırılmamışken 503', async () => {
  await assert.rejects(
    () => gscConnect({ params: { tenantId: TENANT_ID }, user: { sub: 'u1' } }, makeRes()),
    (err) => err.statusCode === 503,
  );
});

test('gscStatus: bağlantı yokken connected:false + not_connected sinyali', async () => {
  const res = makeRes();
  await gscStatus({ params: { tenantId: TENANT_ID } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.connected, false);
  assert.equal(res.body.configured, false); // testte OAuth/enc env yok
  assert.equal(res.body.signal.state, 'not_connected');
});

test('gscStatus: seeded bağlantı + sorunlu özet → problem sinyali döner', async () => {
  prisma.__seed('gscConnection', [{
    id: 'gsc-1',
    tenantId: TENANT_ID,
    propertyUrl: 'sc-domain:example.com',
    refreshTokenEnc: 'v1:x:y:z',
    status: 'CONNECTED',
    lastResult: { checked: 1, indexed: 0, problems: [{ url: 'https://example.com', verdict: 'FAIL' }] },
    lastSyncedAt: new Date(),
  }]);

  const res = makeRes();
  await gscStatus({ params: { tenantId: TENANT_ID } }, res);
  assert.equal(res.body.connected, true);
  assert.equal(res.body.propertyUrl, 'sc-domain:example.com');
  assert.equal(res.body.signal.state, 'problem');
  assert.equal(res.body.signal.severity, 'critical');
});

test('gscDisconnect: bağlantıyı siler', async () => {
  prisma.__seed('gscConnection', [{ id: 'gsc-1', tenantId: TENANT_ID, propertyUrl: 'sc-domain:example.com', refreshTokenEnc: 'v1:x:y:z', status: 'CONNECTED' }]);
  const res = makeRes();
  await gscDisconnect({ params: { tenantId: TENANT_ID } }, res);
  assert.equal(res.body.disconnected, true);
  assert.equal(await prisma.gscConnection.count(), 0);
});
