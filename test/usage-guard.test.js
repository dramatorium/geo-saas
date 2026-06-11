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

test('CLIENT without a workspace is blocked with 403', async () => {
  const req = mockReq({ user: { role: 'CLIENT' } });
  const err = await runMiddleware(usageGuard(USAGE_OPERATIONS.MANUAL_SCAN), req, mockRes());
  assert.equal(err.statusCode, 403);
});
