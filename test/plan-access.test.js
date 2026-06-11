import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { requirePlanFeature } from '../middleware/planAccess.js';
import { mockReq, mockRes, runMiddleware } from './helpers/http.js';

const WS = 'ws-plan-access';

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'Plan Access', plan: 'FREE' }]);
});

test('FREE workspace cannot access injector feature', async () => {
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS } });
  const err = await runMiddleware(requirePlanFeature('injector'), req, mockRes());
  assert.equal(err.statusCode, 403);
  assert.equal(err.details.code, 'PLAN_UPGRADE_REQUIRED');
});

test('PRO workspace can access injector feature', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS } });
  const err = await runMiddleware(requirePlanFeature('injector'), req, mockRes());
  assert.equal(err, undefined);
  assert.equal(req.plan, 'PRO');
  assert.equal(req.planLimits.injector, true);
});

test('global ADMIN bypasses plan feature checks', async () => {
  const req = mockReq({ user: { role: 'ADMIN' } });
  const err = await runMiddleware(requirePlanFeature('injector'), req, mockRes());
  assert.equal(err, undefined);
  assert.equal(req.plan, 'ADMIN');
  assert.equal(req.planLimits.competitorsPerSite, 10);
});
