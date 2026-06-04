/**
 * creditGuard middleware — admin sınırsızlığı + CLIENT kredi koruması.
 */

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { creditGuard } from '../middleware/creditGuard.js';
import { CREDIT_COSTS } from '../services/billing/creditService.js';
import { mockReq, mockRes, runMiddleware } from './helpers/http.js';

const WS = 'ws_guard';

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'W', plan: 'PRO', credits: 10 }]);
});

test('ADMIN is unlimited: passes without a workspace, no reservation, no debit', async () => {
  const req = mockReq({ user: { role: 'ADMIN' } }); // no workspaceId
  const guard = creditGuard(CREDIT_COSTS.ONBOARDING, { operation: 'ONBOARDING' });
  const err = await runMiddleware(guard, req, mockRes());
  assert.equal(err, undefined);
  assert.equal(req.creditCost, 0);
  assert.equal(req.creditReservation, undefined);
  // No reservation row was created.
  assert.equal(prisma.creditReservation.rows.length, 0);
});

test('CLIENT with enough credits reserves and debits', async () => {
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS } });
  const guard = creditGuard(CREDIT_COSTS.ONBOARDING, { operation: 'ONBOARDING' });
  const err = await runMiddleware(guard, req, mockRes());
  assert.equal(err, undefined);
  assert.equal(req.creditCost, 5);
  assert.ok(req.creditReservation?.id);
  assert.equal((await prisma.workspace.findUnique({ where: { id: WS } })).credits, 5);
});

test('CLIENT without enough credits is blocked with 402', async () => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'W', plan: 'FREE', credits: 2 }]);
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS } });
  const guard = creditGuard(CREDIT_COSTS.ONBOARDING, { operation: 'ONBOARDING' });
  const err = await runMiddleware(guard, req, mockRes());
  assert.equal(err.statusCode, 402);
});

test('CLIENT without a workspace is blocked with 403', async () => {
  const req = mockReq({ user: { role: 'CLIENT' } });
  const guard = creditGuard(CREDIT_COSTS.SCAN, { operation: 'CITATION_SCAN' });
  const err = await runMiddleware(guard, req, mockRes());
  assert.equal(err.statusCode, 403);
});
