/**
 * Admin "veri sağlığı" (data health) sinyalleri: stale rezervasyon + süresi dolmuş
 * (kullanılmamış) davet + süresi dolmuş paylaşılan rapor sayımı.
 */
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { getAdminOverview } from '../controllers/adminController.js';
import { mockReq, mockRes } from './helpers/http.js';
// adminController → dlq.js → Redis bağlantısı açılır; alt-süreç asılmasın diye kapat
// (claude_task CI-hang tuzağı; asset-generation-policy.test.js ile aynı desen).
import { cacheConnection, connection } from '../services/queue/connection.js';

after(() => {
  connection.disconnect();
  cacheConnection.disconnect();
});

beforeEach(() => prisma.__reset());

test('getAdminOverview: dataHealth stale rezervasyon + süresi dolmuş davet/rapor sayar', async () => {
  const sevenHoursAgo = new Date(Date.now() - 7 * 60 * 60 * 1000);
  const past = new Date(Date.now() - 60 * 1000);
  const future = new Date(Date.now() + 60 * 60 * 1000);
  prisma.__seed('usageReservation', [
    { id: 'r1', status: 'RESERVED', createdAt: sevenHoursAgo, workspaceId: 'w' }, // stale
    { id: 'r2', status: 'RESERVED', createdAt: new Date(), workspaceId: 'w' },     // taze → sayılmaz
  ]);
  prisma.__seed('workspaceInvite', [
    { id: 'i1', workspaceId: 'w', tokenHash: 'h1', role: 'CLIENT', acceptedAt: null, expiresAt: past },   // expired
    { id: 'i2', workspaceId: 'w', tokenHash: 'h2', role: 'CLIENT', acceptedAt: null, expiresAt: future }, // geçerli → sayılmaz
  ]);
  prisma.__seed('sharedReport', [
    { id: 's1', token: 't1', tenantId: null, data: {}, expiresAt: past },   // expired
    { id: 's2', token: 't2', tenantId: null, data: {}, expiresAt: future }, // geçerli → sayılmaz
  ]);

  const res = mockRes();
  await getAdminOverview(mockReq({ user: { role: 'ADMIN' }, query: {} }), res);

  assert.equal(res.body.dataHealth.staleReservations, 1);
  assert.equal(res.body.dataHealth.expiredInvites, 1);
  assert.equal(res.body.dataHealth.expiredReports, 1);
  assert.equal(res.body.dataHealth.duplicateGroups, 0);
});
