/**
 * Paket-bazlı yetki kapıları (08-14 para düzeltmesi).
 *
 * ⚠️ Bulgu: `config/plans.js` her paket için `limitler` övergüsü tanımlıyordu
 *    (`seo-danismanlik` → `injector:false`) ama TÜM kapılar kademeye
 *    (`getPlanLimits(workspace.plan)`) bakıyordu. Üç paketin de kademesi PRO
 *    olduğu için ₺10.000'lik SEO Danışmanlığı müşterisine landing matrisinde ✗
 *    olan injector (eklenti .zip + edge anahtarı) açılıyordu.
 * ⚠️ Bu dosyadaki "seo-danismanlik → 403" testleri ESKİ KODDA DÜŞER (eski kod
 *    hiç hata döndürmezdi). "yapay-zeka/kurumsal → geçer" ve "abonelik yok →
 *    kademe" testleri ise ödeme yapan mevcut müşterinin hakkının kapanmadığını
 *    doğrular (regresyon kapanı).
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { requirePlanFeature, assertTenantInjectorAccess } from '../middleware/planAccess.js';
import { getWorkspacePlanAccess, TERMINAL_ABONELIK_DURUMLARI } from '../services/billing/planLimits.js';
import { TERMINAL_SUBSCRIPTION_STATUSES } from '../services/payments/paymentService.js';
import { tenantDashboard } from '../controllers/dashboardController.js';
import { mockReq, mockRes, runMiddleware } from './helpers/http.js';

const WS = 'ws-paket';
const TENANT = 'tnt-paket';

function abonelikEkle(packageId, status = 'ACTIVE') {
  prisma.__seed('billingSubscription', [{
    id: `sub-${packageId}-${status}`,
    workspaceId: WS,
    provider: 'iyzico',
    packageId,
    plan: 'PRO',
    status,
    subscriptionReferenceCode: `ref-${packageId}-${status}`,
    pricingPlanReferenceCode: 'plan-ref',
  }]);
}

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'Paket', plan: 'PRO' }]);
  prisma.__seed('tenant', [{ id: TENANT, name: 'T', url: 'https://t.example', workspaceId: WS }]);
});

// ───────────── etkin limit çözümü ─────────────

test('SEO Danışmanlığı (PRO kademe) injector VERMEZ, tarama kotasını korur', async () => {
  abonelikEkle('seo-danismanlik');
  const access = await getWorkspacePlanAccess(WS);
  assert.equal(access.plan, 'PRO');
  assert.equal(access.packageId, 'seo-danismanlik');
  assert.equal(access.limits.injector, false, 'satılmayan özellik açılmamalı');
  assert.equal(access.limits.manualScans, 30, 'kademe kotaları aynen durmalı');
});

test('Yapay Zeka Danışmanlığı injector VERİR (ödeme yapan müşterinin hakkı kapanmıyor)', async () => {
  abonelikEkle('yapay-zeka-danismanlik');
  const access = await getWorkspacePlanAccess(WS);
  assert.equal(access.limits.injector, true);
});

test('Kurumsal Danışmanlık GÜNLÜK tarama sıklığı taşır', async () => {
  abonelikEkle('kurumsal-danismanlik');
  const access = await getWorkspacePlanAccess(WS);
  assert.equal(access.limits.taramaSikligi, 'GÜNLÜK');
  assert.equal(access.limits.injector, true);
});

test('abonelik satırı YOKSA yalnız kademe limitleri (eski kayıtların geçiş davranışı)', async () => {
  const access = await getWorkspacePlanAccess(WS);
  assert.equal(access.packageId, null);
  assert.equal(access.limits.injector, true, 'PRO kademesi injector veriyor, kimsenin hakkı kapanmıyor');
});

test('iptal/ödenmemiş abonelik övergüsü UYGULANMAZ (bayat satır özellik açmasın)', async () => {
  // Plan FREE'ye düşürüldü ama BillingSubscription satırı packageId ile duruyor.
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'FREE' } });
  abonelikEkle('yapay-zeka-danismanlik', 'CANCELED');
  const access = await getWorkspacePlanAccess(WS);
  assert.equal(access.packageId, null, 'terminal abonelik paket övergüsü vermez');
  assert.equal(access.limits.injector, false, 'iptal sonrası injector kapalı');
});

test('terminal abonelik durumları paymentService ile aynı kümede (drift kapanı)', () => {
  assert.deepEqual(
    [...TERMINAL_ABONELIK_DURUMLARI].sort(),
    [...TERMINAL_SUBSCRIPTION_STATUSES].sort(),
  );
});

// ───────────── gerçek kapılar ─────────────

test('requirePlanFeature(injector): seo-danismanlik → 403 PLAN_UPGRADE_REQUIRED', async () => {
  abonelikEkle('seo-danismanlik');
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS } });
  const err = await runMiddleware(requirePlanFeature('injector'), req, mockRes());
  assert.equal(err?.statusCode, 403, 'ESKİ KODDA BU SATIR DÜŞER: kapı kademeye bakıp geçiriyordu');
  assert.equal(err.details.code, 'PLAN_UPGRADE_REQUIRED');
  assert.equal(err.details.packageId, 'seo-danismanlik');
});

test('requirePlanFeature(injector): yapay-zeka-danismanlik → geçer', async () => {
  abonelikEkle('yapay-zeka-danismanlik');
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS } });
  const err = await runMiddleware(requirePlanFeature('injector'), req, mockRes());
  assert.equal(err, undefined);
  assert.equal(req.planLimits.injector, true);
});

test('assertTenantInjectorAccess: seo-danismanlik tenant\'ında 403 (edge de kapanır)', async () => {
  abonelikEkle('seo-danismanlik');
  await assert.rejects(
    () => assertTenantInjectorAccess(TENANT),
    (err) => err.statusCode === 403 && err.details.feature === 'injector',
  );
});

test('assertTenantInjectorAccess: workspace\'siz tenant (admin/pilot) hâlâ geçer', async () => {
  prisma.__seed('tenant', [{ id: 'tnt-pilot', name: 'Pilot', url: 'https://pilot.example', workspaceId: null }]);
  assert.equal(await assertTenantInjectorAccess('tnt-pilot'), 'ADMIN');
});

test('dashboard tenant detayı: seo-danismanlik → injectorAllowed false (panel kurulum kartını kapatır)', async () => {
  abonelikEkle('seo-danismanlik');
  const res = mockRes();
  await tenantDashboard(mockReq({ user: { role: 'CLIENT', workspaceId: WS }, params: { id: TENANT } }), res);
  assert.equal(res.body.planAccess.injectorAllowed, false, 'ESKİ KODDA true DÖNÜYORDU');
  assert.equal(res.body.planAccess.packageId, 'seo-danismanlik');
});

test('dashboard tenant detayı: yapay-zeka → injectorAllowed true', async () => {
  abonelikEkle('yapay-zeka-danismanlik');
  const res = mockRes();
  await tenantDashboard(mockReq({ user: { role: 'CLIENT', workspaceId: WS }, params: { id: TENANT } }), res);
  assert.equal(res.body.planAccess.injectorAllowed, true);
});
