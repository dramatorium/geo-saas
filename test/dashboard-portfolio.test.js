/**
 * GET /api/dashboard/portfolio (#6) — ajans portföy panosu:
 * workspace scoping + skor/deploy-uyarı zenginleştirmesi.
 */

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { getPortfolio } from '../controllers/dashboardController.js';
import { mockReq, mockRes } from './helpers/http.js';

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('tenant', [
    { id: 't1', name: 'A', url: 'https://a.com', businessType: 'Organization', workspaceId: 'wsA', trackedQueries: ['q1'], createdAt: new Date('2026-06-01') },
    { id: 't2', name: 'B', url: 'https://b.com', businessType: 'Organization', workspaceId: 'wsA', trackedQueries: ['q1'], createdAt: new Date('2026-06-02') },
    { id: 't3', name: 'C', url: 'https://c.com', businessType: 'Organization', workspaceId: 'wsB', trackedQueries: [], createdAt: new Date('2026-06-03') },
  ]);
  prisma.__seed('citationMetric', [
    { id: 'm1', tenantId: 't1', score: 42, scannedAt: new Date('2026-06-10'), competitorMentions: {}, selfMentions: { runs: [{ query: 'q1', visible: true }] } },
  ]);
  prisma.__seed('boostRun', [
    { id: 'b1', tenantId: 't2', status: 'GENERATED', createdAt: new Date('2026-06-02') }, // eski + deploy yok → nudge
  ]);
  prisma.__seed('anomalyLog', [
    { id: 'an1', tenantId: 't1', description: 'Görünürlük düştü', severity: 'CRITICAL', resolved: false, createdAt: new Date('2026-06-11') },
    { id: 'an2', tenantId: 't2', description: 'çözülmüş', severity: 'WARNING', resolved: true, createdAt: new Date('2026-06-09') }, // resolved → rozet YOK
  ]);
});

test('CLIENT wsA: yalnız kendi workspace tenant\'larını skor + uyarı ile görür', async () => {
  const res = mockRes();
  await getPortfolio(mockReq({ user: { role: 'CLIENT', workspaceId: 'wsA' }, method: 'GET' }), res);
  const rows = res.body.tenants;
  assert.equal(rows.length, 2);
  const t1 = rows.find((r) => r.id === 't1');
  assert.equal(t1.score, 42);
  assert.equal(t1.deployNeeded, false); // boost yok → no_assets
  assert.equal(t1.hasAlert, true);       // çözülmemiş CRITICAL anomali
  const t2 = rows.find((r) => r.id === 't2');
  assert.equal(t2.score, null);          // tarama yok
  assert.equal(t2.deployNeeded, true);   // GENERATED eski, deploy yok
  assert.equal(t2.hasAlert, false);      // anomalisi resolved → rozet yok
});

test('ADMIN: tüm workspace tenant\'larını görür', async () => {
  const res = mockRes();
  await getPortfolio(mockReq({ user: { role: 'ADMIN' }, method: 'GET' }), res);
  assert.equal(res.body.tenants.length, 3);
});

test('workspace\'siz CLIENT → boş (sızdırma yok)', async () => {
  const res = mockRes();
  await getPortfolio(mockReq({ user: { role: 'CLIENT' }, method: 'GET' }), res);
  assert.equal(res.body.tenants.length, 0);
});
