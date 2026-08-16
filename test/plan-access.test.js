import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { requirePlanFeature, requireTenantInjectorAccess } from '../middleware/planAccess.js';
import { RAKIP_HEPSI, getPlanLimits } from '../config/plans.js';
import { mockReq, mockRes, runMiddleware } from './helpers/http.js';

const WS = 'ws-plan-access';
const TENANT = 'tnt-plan-access';

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'Plan Access', plan: 'FREE' }]);
  prisma.__seed('tenant', [{ id: TENANT, name: 'T', url: 'https://t.com', workspaceId: WS }]);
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
  /* ADMIN tavanı = AGENCY kademesi. Sabit sayı yazmıyoruz: 08-14'te AGENCY
     rakip tavanı 10'dan `RAKIP_HEPSI`ye çıktı ve kopyalanmış 10'lar (bu satır +
     tenantController) sessizce geride kalmıştı. */
  assert.equal(req.planLimits.competitorsPerSite, getPlanLimits('AGENCY').competitorsPerSite);
  assert.equal(req.planLimits.competitorsPerSite, RAKIP_HEPSI);
});

// requireTenantInjectorAccess: injector TENANT'ın workspace planıyla kapılanır;
// edge-serving ile tutarlı + ADMIN rol bypass'ı UYGULANMAZ (tutarsızlık düzeltmesi).
const injectorGate = () => requireTenantInjectorAccess((req) => req.params.tenantId);

test('requireTenantInjectorAccess: FREE tenant → 403 PLAN_UPGRADE_REQUIRED', async () => {
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS }, params: { tenantId: TENANT } });
  const err = await runMiddleware(injectorGate(), req, mockRes());
  assert.equal(err.statusCode, 403);
  assert.equal(err.details.code, 'PLAN_UPGRADE_REQUIRED');
  assert.equal(err.details.feature, 'injector');
});

test('requireTenantInjectorAccess: PRO tenant → geçer', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS }, params: { tenantId: TENANT } });
  const err = await runMiddleware(injectorGate(), req, mockRes());
  assert.equal(err, undefined);
});

test('requireTenantInjectorAccess: ADMIN caller FREE tenant\'ta YİNE 403 (rol bypass YOK — tutarlılık)', async () => {
  const req = mockReq({ user: { role: 'ADMIN' }, params: { tenantId: TENANT } });
  const err = await runMiddleware(injectorGate(), req, mockRes());
  assert.equal(err.statusCode, 403); // edge 403 verecekken dashboard "izinli" dememeli
  assert.equal(err.details.code, 'PLAN_UPGRADE_REQUIRED');
});

test('requireTenantInjectorAccess: olmayan tenant → 404', async () => {
  const req = mockReq({ user: { role: 'ADMIN' }, params: { tenantId: 'yok' } });
  const err = await runMiddleware(injectorGate(), req, mockRes());
  assert.equal(err.statusCode, 404);
});

test('requireTenantInjectorAccess: workspace\'siz tenant (admin/pilot) → geçer (plan friction yok)', async () => {
  // ADMIN-onboard edilen tenant workspaceId=null alır; CLIENT'ler hep workspace'li
  // olduğundan workspace'siz = admin-sahipli → injector açık (pilot için manuel PRO gerekmez).
  prisma.__seed('tenant', [{ id: 'tnt-pilot', name: 'Pilot', url: 'https://pilot.example', workspaceId: null }]);
  const req = mockReq({ user: { role: 'ADMIN' }, params: { tenantId: 'tnt-pilot' } });
  const err = await runMiddleware(injectorGate(), req, mockRes());
  assert.equal(err, undefined); // FREE-gated DEĞİL — workspace'siz olduğu için geçer
});
