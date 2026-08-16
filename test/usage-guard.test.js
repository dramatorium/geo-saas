import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { usageGuard } from '../middleware/usageGuard.js';
import { USAGE_OPERATIONS } from '../services/billing/usageService.js';
import { mockReq, mockRes, runMiddleware } from './helpers/http.js';

const WS = 'ws-guard';

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'W', plan: 'FREE' }]);
});

test('ADMIN bypasses plan usage reservation', async () => {
  const req = mockReq({ user: { role: 'ADMIN' } });
  const err = await runMiddleware(usageGuard(USAGE_OPERATIONS.MANUAL_SCAN), req, mockRes());
  assert.equal(err, undefined);
  assert.equal(req.usageReservation, undefined);
  assert.equal(await prisma.usageReservation.count(), 0);
});

test('CLIENT reserves an available plan use', async () => {
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS } });
  const err = await runMiddleware(usageGuard(USAGE_OPERATIONS.MANUAL_SCAN), req, mockRes());
  assert.equal(err, undefined);
  assert.ok(req.usageReservation?.id);
});

test('CLIENT is blocked with 402 when plan allowance is full', async () => {
  const first = await prisma.usageEvent.create({
    data: { workspaceId: WS, operation: USAGE_OPERATIONS.MANUAL_SCAN, periodKey: 'lifetime', amount: 1, reason: 'used' },
  });
  assert.ok(first);
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS } });
  const err = await runMiddleware(usageGuard(USAGE_OPERATIONS.MANUAL_SCAN), req, mockRes());
  assert.equal(err.statusCode, 402);
});

/* ⚠️ `reason` VERİTABANINA yazılıyor. Varsayılan `req.originalUrl`di, yani
   `reason` vermeyi unutan bir uç sorgu dizesini (token/e-posta) kalıcı kayda
   düşürebilirdi. Bugün dört çağıranın dördü de açık `reason` veriyor, yani etki
   sıfırdı; kapı yine de kalıp-bazlı hâle getirildi. Bu test ESKİ KODDA DÜŞER. */
test('varsayılan gerekçe sorgu dizesi taşımıyor (rota kalıbı yazılıyor)', async () => {
  const req = mockReq({
    user: { role: 'CLIENT', workspaceId: WS },
    method: 'POST',
    originalUrl: '/api/v1/insights/tnt-1/technical-crawl/run?token=gizli-deger',
  });
  req.baseUrl = '/api/v1/insights';
  req.route = { path: '/:tenantId/technical-crawl/run' };
  const err = await runMiddleware(usageGuard(USAGE_OPERATIONS.MANUAL_SCAN), req, mockRes());
  assert.equal(err, undefined);
  const kayit = await prisma.usageReservation.findUnique({ where: { id: req.usageReservation.id } });
  assert.ok(!kayit.reason.includes('gizli-deger'), 'ESKİ KODDA SORGU DİZESİ DB\'YE YAZILIYORDU');
  assert.equal(kayit.reason, 'MANUAL_SCAN:POST:/api/v1/insights/:tenantId/technical-crawl/run');
});

test('CLIENT without a workspace is blocked with 403', async () => {
  const req = mockReq({ user: { role: 'CLIENT' } });
  const err = await runMiddleware(usageGuard(USAGE_OPERATIONS.MANUAL_SCAN), req, mockRes());
  assert.equal(err.statusCode, 403);
});
