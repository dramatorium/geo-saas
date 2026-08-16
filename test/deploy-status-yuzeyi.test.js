/**
 * DAĞITIM DURUMU API YÜZEYİ (08-14 doğrulaması).
 *
 * Panel `deployNeeded` boolean'ına bakıp "hiç varlık yok" durumunu "canlı" diye
 * okuyordu. Panel tarafı üç durumlu `status` dizesini tüketecek şekilde
 * düzeltildi; bu dosya SUNUCUNUN o dizeyi gerçekten dışarı verdiğini kilitler.
 * Boolean'ın anlamı bilerek değiştirilmedi (pilotEmail dürtme akışı ona bağlı),
 * bu yüzden ikisinin BİRLİKTE döndüğü de doğrulanıyor.
 */

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { getPortfolio } from '../controllers/dashboardController.js';
import { computeDeployNudge } from '../services/boost/deployStatus.js';
import { mockReq, mockRes } from './helpers/http.js';

const GUN = 86_400_000;
const ŞİMDİ = new Date('2026-08-14T09:00:00Z').getTime();

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('tenant', [
    // t1: hiç boost yok → no_assets (eski hatada "canlı" görünen durum)
    { id: 't1', name: 'A', url: 'https://a.com', workspaceId: 'ws1', trackedQueries: [], createdAt: new Date('2026-06-01') },
    // t2: canlı
    { id: 't2', name: 'B', url: 'https://b.com', workspaceId: 'ws1', trackedQueries: [], createdAt: new Date('2026-06-01') },
    // t3: varlık var, eski, dağıtılmamış → nudge
    { id: 't3', name: 'C', url: 'https://c.com', workspaceId: 'ws1', trackedQueries: [], createdAt: new Date('2026-06-01') },
  ]);
  prisma.__seed('boostRun', [
    { id: 'b2', tenantId: 't2', status: 'VERIFIED', createdAt: new Date('2026-08-01') },
    { id: 'b3', tenantId: 't3', status: 'GENERATED', createdAt: new Date('2026-08-01') },
  ]);
});

test('portföy yanıtı deployStatus dizesini veriyor (boolean tek başına yeterli değil)', async () => {
  const res = mockRes();
  await getPortfolio(mockReq({ user: { role: 'CLIENT', workspaceId: 'ws1' }, method: 'GET' }), res);
  const satır = Object.fromEntries(res.body.tenants.map((t) => [t.id, t]));

  assert.equal(satır.t1.deployStatus, 'no_assets');
  assert.equal(satır.t1.deployNeeded, false); // ⚠️ boolean "canlı" DEMEK DEĞİL
  assert.equal(satır.t2.deployStatus, 'live');
  assert.equal(satır.t3.deployStatus, 'not_deployed');
  assert.equal(satır.t3.deployNeeded, true);
});

test('computeDeployNudge her dalda bir status dizesi döndürür (tüketici dizeye güvenebilir)', () => {
  const dallar = [
    [[], 'no_assets'],
    [[{ status: 'VERIFIED', createdAt: new Date(ŞİMDİ) }], 'live'],
    [[{ status: 'DEPLOYED', createdAt: new Date(ŞİMDİ) }], 'live'],
    [[{ status: 'FAILED', createdAt: new Date(ŞİMDİ - GUN) }], 'deploy_failed'],
    [[{ status: 'GENERATED', createdAt: new Date(ŞİMDİ - 3 * GUN) }], 'not_deployed'],
    [[{ status: 'GENERATED', createdAt: new Date(ŞİMDİ) }], 'pending_install'],
    [[{ status: 'PENDING', createdAt: new Date(ŞİMDİ) }], 'unknown'],
  ];
  for (const [runs, beklenen] of dallar) {
    const r = computeDeployNudge(runs, { now: ŞİMDİ });
    assert.equal(r.status, beklenen);
    assert.equal(typeof r.needed, 'boolean');
  }
});
