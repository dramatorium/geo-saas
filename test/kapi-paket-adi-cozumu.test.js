/**
 * YETKİ KAPILARI PAKET ADINI ÇÖZEBİLİYOR MU (tek çekim müşterisi dahil).
 *
 * ⚠️⚠️ ÖLÇÜLEN KUSUR (08-28). Üç kapı da `getBillingPackage` kullanıyordu ve o
 *    işlev YALNIZ `BILLING_PACKAGES`e (abonelik kataloğu) bakıyor. Tek çekim
 *    (banka kartı) paketleri ayrı katalogda (`ONE_TIME_PACKAGES`), yani:
 *      · `middleware/planAccess.js` 403 gövdesi `packageName: null`
 *      · `middleware/usageGuard.js` 402 cümlesi "Planınız ... içermiyor"
 *    Sonuç: ₺10.000 ödemiş bir tek çekim müşterisi, hangi paketin ne kapattığını
 *    okuyamadığı bir hata görüyor. `config/plans.js` bunun için `getAnyPackage`
 *    yazmış ve yorumunda "yetki kapıları bunu kullanmalı" diyor; kapılar
 *    kullanmıyordu.
 *
 * ⚠️ `kapatan` alanı ayrı bir sözleşme (panel okuyor): 'PAKET' -> "planınızı
 *    yükseltin" YAZILMAZ, paket adı ve destek yolu gösterilir. Paket adı null
 *    olunca o dal cümlesini kuramıyordu.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import {
  assertTenantInjectorAccess,
  requirePlanFeature,
} from '../middleware/planAccess.js';
import { kotaDolduAyrintisi } from '../middleware/usageGuard.js';
import { getWorkspaceUsage } from '../services/billing/usageService.js';
import { getAnyPackage } from '../config/plans.js';
import { mockReq, mockRes, runMiddleware } from './helpers/http.js';

const WS = 'ws-paket-adi';
const TENANT = 'tnt-paket-adi';
/* SEO Paketi'nin 1 ay peşin (tek çekim) hâli: injector KAPALI, taslak 0. */
const TEK_PAKET = 'seo-danismanlik-tek-aylik';

beforeEach(() => {
  prisma.__reset();
  const bitis = new Date();
  bitis.setMonth(bitis.getMonth() + 1);
  prisma.__seed('workspace', [{
    id: WS, name: 'Tek Çekim W', plan: 'PRO',
    planSource: 'ONE_TIME', planPaidUntil: bitis, planPackageId: TEK_PAKET,
  }]);
  prisma.__seed('tenant', [{ id: TENANT, name: 'T', url: 'https://t.test', workspaceId: WS }]);
});

const PAKET_ADI = getAnyPackage(TEK_PAKET).name;

test('ON KOSUL: tek cekim paketi abonelik katalogunda YOK', async () => {
  const { getBillingPackage } = await import('../config/plans.js');
  assert.equal(getBillingPackage(TEK_PAKET), null, 'katalog ayrimi degismis; bu dosyanin varsayimi eskidi');
  assert.ok(PAKET_ADI, 'tek cekim paketi adsiz');
});

test('⚠️⚠️ requirePlanFeature 403 gövdesi TEK ÇEKİM paketinin adını yazıyor', async () => {
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS } });
  const err = await runMiddleware(requirePlanFeature('injector'), req, mockRes());

  assert.equal(err.statusCode, 403);
  assert.equal(err.details.kapatan, 'PAKET', 'kapatanin PAKET olmasi bu testin on kosulu');
  assert.equal(err.details.packageName, PAKET_ADI, 'paket adi cozulemedi: panel "hangi paket" diyemiyor');
  assert.match(err.message, new RegExp(PAKET_ADI.slice(0, 10)), 'mesajda paket adi yok');
  assert.doesNotMatch(err.message, /abonelik gerektirir/i, 'odeme yapmis musteriye "abonelik alin" deniyor');
});

test('⚠️⚠️ injector kapisi (tenant yolu) da paket adini yaziyor', async () => {
  await assert.rejects(
    () => assertTenantInjectorAccess(TENANT),
    (err) => {
      assert.equal(err.statusCode, 403);
      assert.equal(err.details.kapatan, 'PAKET');
      assert.equal(err.details.packageName, PAKET_ADI, 'paket adi cozulemedi');
      return true;
    },
  );
});

test('⚠️⚠️ kota 402 cumlesi TEK ÇEKİM paketinin adını yazıyor', async () => {
  /* `contentDrafts` tek çekim SEO paketinde 0, yani "bu hak pakette HİÇ YOK"
     dalı; cümle paket adıyla kurulmalı. */
  const kullanim = await getWorkspaceUsage(WS);
  const { mesaj, alanlar } = kotaDolduAyrintisi('CONTENT_DRAFT', kullanim);

  assert.equal(alanlar.packageId, TEK_PAKET);
  assert.equal(alanlar.packageName, PAKET_ADI, 'paket adi cozulemedi');
  assert.ok(mesaj.startsWith(PAKET_ADI), `paket adi cumleye girmedi: ${mesaj}`);
  assert.doesNotMatch(mesaj, /^Planınız/, 'genel "Planınız" cumlesi: musteri hangi paketi aldigini goremiyor');
});

test('ABONELIK paketi bozulmadi (regresyon kapisi)', async () => {
  prisma.__seed('billingSubscription', [{
    id: 'sub-1', workspaceId: WS, provider: 'iyzico', packageId: 'seo-danismanlik',
    plan: 'PRO', status: 'ACTIVE', subscriptionReferenceCode: 'r-1',
  }]);
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS } });
  const err = await runMiddleware(requirePlanFeature('injector'), req, mockRes());

  assert.equal(err.details.packageName, getAnyPackage('seo-danismanlik').name);
});

test('KADEME kapatiyorsa paket adi YAZILMIYOR (uydurmuyor)', async () => {
  await prisma.workspace.update({
    where: { id: WS },
    data: { plan: 'FREE', planSource: 'MANUAL', planPaidUntil: null, planPackageId: null },
  });
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS } });
  const err = await runMiddleware(requirePlanFeature('injector'), req, mockRes());

  assert.equal(err.details.kapatan, 'KADEME');
  assert.equal(err.details.packageName, null);
  assert.match(err.message, /abonelik gerektirir/i);
});
