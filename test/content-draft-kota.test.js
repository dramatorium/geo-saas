/**
 * İçerik taslağı üretimi: plan kapısı + kota + senkron rezervasyon kapanışı.
 *
 * ⚠️ Bulgu (08-14): `POST /insights/:tid/content-drafts/generate` ne `usageGuard`
 *    ne `requirePlanFeature` taşıyordu; tek fren `dashboardLimiter` (100/dk) idi.
 *    Ömür boyu 1 tarama hakkı olan FREE hesap, panelde bu ucu çağıran ÜÇ düğmeden
 *    birine arka arkaya basarak sınırsız LLM üretimi tetikleyebiliyordu.
 * ⚠️ Aşağıdaki "FREE → 403" ve "rota kapıları" testleri ESKİ KODDA DÜŞER.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import prisma from '../services/db/prisma.js';
import { requirePlanFeature } from '../middleware/planAccess.js';
import { usageGuard } from '../middleware/usageGuard.js';
import { settleUsage } from '../middleware/usageSettle.js';
import { USAGE_OPERATIONS, getWorkspaceUsage } from '../services/billing/usageService.js';
import { mockReq, mockRes, runMiddleware } from './helpers/http.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WS = 'ws-draft';
const TENANT = 'tnt-draft';

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'Draft', plan: 'FREE' }]);
  prisma.__seed('tenant', [{ id: TENANT, name: 'T', url: 'https://t.example', workspaceId: WS }]);
});

test('FREE hesap içerik taslağı üretemez (403 PLAN_UPGRADE_REQUIRED)', async () => {
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS }, params: { tenantId: TENANT } });
  const err = await runMiddleware(requirePlanFeature('contentDrafts'), req, mockRes());
  assert.equal(err?.statusCode, 403, 'ESKİ KODDA KAPI YOKTU: istek geçiyordu');
  assert.equal(err.details.code, 'PLAN_UPGRADE_REQUIRED');
  assert.equal(err.details.feature, 'contentDrafts');
});

test('PRO hesapta taslak üretimi kota rezerve eder ve tarama kotasına DOKUNMAZ', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS }, params: { tenantId: TENANT } });
  const err = await runMiddleware(usageGuard(USAGE_OPERATIONS.CONTENT_DRAFT), req, mockRes());
  assert.equal(err, undefined);
  assert.ok(req.usageReservation?.id);
  assert.equal(req.usageReservation.operation, 'CONTENT_DRAFT');

  const usage = await getWorkspaceUsage(WS);
  assert.equal(usage.contentDrafts.reserved, 1);
  assert.equal(usage.contentDrafts.limit, 30);
  // Satılan "manuel tarama" hakkı taslak üretiminden ETKİLENMEZ.
  assert.equal(usage.manualScans.used, 0);
  assert.equal(usage.manualScans.reserved, 0);
});

test('aylık taslak kotası dolunca 402 (sınırsız LLM üretimi kapandı)', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  const periodKey = new Date().toISOString().slice(0, 7);
  for (let i = 0; i < 30; i += 1) {
    await prisma.usageEvent.create({
      data: {
        workspaceId: WS, operation: USAGE_OPERATIONS.CONTENT_DRAFT, periodKey,
        amount: 1, reason: 'used', reservationId: `r${i}`,
      },
    });
  }
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS }, params: { tenantId: TENANT } });
  const err = await runMiddleware(usageGuard(USAGE_OPERATIONS.CONTENT_DRAFT), req, mockRes());
  assert.equal(err?.statusCode, 402);
  assert.equal(err.details.usage.contentDrafts.remaining, 0);
});

test('settleUsage: başarıda rezervasyon TÜKETİLİR (tam olarak bir kullanım kaydı)', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS }, params: { tenantId: TENANT } });
  await runMiddleware(usageGuard(USAGE_OPERATIONS.CONTENT_DRAFT), req, mockRes());
  const reservationId = req.usageReservation.id;

  const res = mockRes();
  await settleUsage(async (_req, r) => { r.status(201).json({ error: false, drafts: [] }); })(req, res, () => {});

  assert.equal(res.statusCode, 201);
  const reservation = await prisma.usageReservation.findUnique({ where: { id: reservationId } });
  assert.equal(reservation.status, 'CONSUMED');
  assert.equal(await prisma.usageEvent.count({ where: { workspaceId: WS } }), 1);
});

test('settleUsage: hata halinde rezervasyon BIRAKILIR ve hata yukarı gider', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS }, params: { tenantId: TENANT } });
  await runMiddleware(usageGuard(USAGE_OPERATIONS.CONTENT_DRAFT), req, mockRes());
  const reservationId = req.usageReservation.id;

  await assert.rejects(
    () => settleUsage(async () => { throw new Error('LLM patladı'); })(req, mockRes(), () => {}),
    /LLM patladı/,
  );
  const reservation = await prisma.usageReservation.findUnique({ where: { id: reservationId } });
  assert.equal(reservation.status, 'RELEASED');
  assert.equal(await prisma.usageEvent.count({ where: { workspaceId: WS } }), 0);
  // Kota geri açılmalı: kullanıcı hiçbir şey almadığı üretim için ödemez.
  const usage = await getWorkspaceUsage(WS);
  assert.equal(usage.contentDrafts.remaining, 30);
});

test('settleUsage: rezervasyonsuz (ADMIN) çağrıda kullanım kaydı yazılmaz', async () => {
  const req = mockReq({ user: { role: 'ADMIN' }, params: { tenantId: TENANT } });
  const res = mockRes();
  await settleUsage(async (_req, r) => { r.status(201).json({ error: false }); })(req, res, () => {});
  assert.equal(res.statusCode, 201);
  assert.equal(await prisma.usageEvent.count(), 0);
  assert.equal(await prisma.usageReservation.count(), 0);
});

/* Kapılar rota dosyasından silinirse yukarıdaki birim testleri yine geçerdi
   (middleware'ler tek tek çalışıyor). Bu yüzden zincirin gerçekten bağlı olduğu
   kaynaktan doğrulanıyor. */
test('rota: content-drafts/generate plan kapısı + kota + settleUsage taşıyor', () => {
  const source = readFileSync(path.join(ROOT, 'routes', 'insights.js'), 'utf8');
  const start = source.indexOf("'/:tenantId/content-drafts/generate'");
  assert.ok(start > -1, 'rota bulunamadı');
  const block = source.slice(start, source.indexOf('router.', start + 10));
  assert.match(block, /requirePlanFeature\('contentDrafts'\)/);
  assert.match(block, /usageGuard\(USAGE_OPERATIONS\.CONTENT_DRAFT/);
  assert.match(block, /settleUsage\(generateContentDrafts/);
});
