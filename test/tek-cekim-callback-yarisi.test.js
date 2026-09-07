/**
 * TEK ÇEKİM CALLBACK'İ EŞZAMANLI ÇAĞRIDA PLANI BİR KEZ Mİ VERİYOR.
 *
 * ⚠️⚠️ NEDEN VAR (08-18 güvenlik denetiminde ÖLÇÜLDÜ, doğrudan para kaybı).
 *    `processOneTimeCallback` idempotansiyi "oku, kontrol et, işle" ile
 *    kuruyordu. Okuma ile yazma ARASINDA sağlayıcıya HTTP çağrısı var, yani
 *    yarış penceresi bir ağ turu kadar geniş; ve yazma KOŞULSUZ bir `update`
 *    idi. Ölçülen: 5 paralel çağrı → 5 ay eklendi.
 *
 *    Callback ucu bu saldırıya açık bir yüzeyde duruyor: `routes/billing.js:21`
 *    kimlik kapısının ÜSTÜNDE (iyzico çağırabilsin diye, doğru karar) ve hız
 *    sınırı da yok. `checkoutToken` istemciye dönüyor, yani müşteri kendi
 *    tokenıyla N paralel istek atabiliyor. ₺10.000'lik aylık pakette 20 paralel
 *    istek = 20 ay erişim; yıllık pakette her tekrar 12 ay ekliyor.
 *
 * ⚠️ ABONELİK KARDEŞİ BU HATAYI YAPMIYOR: `provisionSubscriptionCheckout`
 *    koşullu geçiş kullanıyor (`updateMany({where:{id, status:'PENDING'}})` +
 *    `count !== 1`). Tek çekim yolu o kapıyı almamıştı. Bu dosya ikisini de
 *    ölçüyor ki düzeltme kopyalanırken biri geride kalmasın.
 *
 * ⚠️ MEVCUT TEST YETMİYORDU: `test/billing-tek-cekim.test.js` yalnız ARDIŞIK
 *    iki çağrıyı ölçüyor. Ardışık çağrı ilk `status === 'PAID'` kapısına
 *    takılıyor ve yeşil geçiyor; yarış o kapının açık olduğu anda oluşuyor.
 */

import { afterEach, beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { processOneTimeCallback } from '../services/payments/paymentService.js';
import { getAnyPackage } from '../config/plans.js';

const WS = 'ws-yaris';
const PAKET = 'yapay-zeka-danismanlik-tek-aylik';
const TOKEN = 'tok-yaris';

/** Sağlayıcı yanıtı; `gecikmeMs` yarış penceresini taklit ediyor. */
function saglayiciyiTakliteEt({ gecikmeMs = 30 } = {}) {
  const paket = getAnyPackage(PAKET);
  mock.method(globalThis, 'fetch', async () => {
    await new Promise((c) => setTimeout(c, gecikmeMs));
    return {
      ok: true,
      status: 200,
      json: async () => ({
        status: 'success', paymentStatus: 'SUCCESS',
        paidPrice: paket.priceTRY, price: paket.priceTRY, currency: 'TRY',
      }),
    };
  });
}

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{
    id: WS, name: 'W', plan: 'FREE', planPaidUntil: null, planSource: 'MANUAL', planPackageId: null,
  }]);
  prisma.__seed('payment', [{
    id: 'pay-yaris', workspaceId: WS, provider: 'iyzico', providerRef: TOKEN,
    packageId: PAKET, billingType: 'ONE_TIME', amount: getAnyPackage(PAKET).priceTRY,
    currency: 'TRY', status: 'PENDING', planGranted: null, paidAt: null,
  }]);
  saglayiciyiTakliteEt();
});
afterEach(() => mock.restoreAll());

/** `planPaidUntil` bugünden kaç ay ilerideyse. */
function eklenenAy(planPaidUntil) {
  if (!(planPaidUntil instanceof Date)) return 0;
  const simdi = new Date();
  return (planPaidUntil.getFullYear() - simdi.getFullYear()) * 12
    + (planPaidUntil.getMonth() - simdi.getMonth());
}

test('ON KOSUL: tek cagri plani BIR kez veriyor', async () => {
  const sonuc = await processOneTimeCallback({ token: TOKEN });
  assert.equal(sonuc.alreadyProcessed, false);

  const ws = await prisma.workspace.findUnique({ where: { id: WS } });
  assert.equal(ws.plan, 'PRO');
  assert.equal(eklenenAy(ws.planPaidUntil), 1);
});

test('⚠️⚠️ YARIS: 5 PARALEL callback yalniz BIR ay ekliyor', async () => {
  /* Denetimde ölçülen para kaybı. Bu düşerse müşteri tek ödemeyle N ay
     erişim alır ve saldırgan olması bile gerekmez: sağlayıcı callback'i
     tekrar gönderirse ya da dönüş sayfası iki kez tetiklenirse aynı sonuç. */
  const sonuclar = await Promise.all(
    Array.from({ length: 5 }, () => processOneTimeCallback({ token: TOKEN }).catch((e) => ({ hata: e }))),
  );

  const isleyen = sonuclar.filter((s) => s && !s.hata && s.alreadyProcessed === false).length;
  const ws = await prisma.workspace.findUnique({ where: { id: WS } });

  assert.equal(eklenenAy(ws.planPaidUntil), 1, `bir odeme icin ${eklenenAy(ws.planPaidUntil)} ay verilmis`);
  assert.equal(isleyen, 1, `${isleyen} kosu birden plani verdi (tekil olmali)`);
});

test('⚠️⚠️ YARIS: 5 PARALEL callback tek Payment satirini PAID yapiyor', async () => {
  await Promise.all(
    Array.from({ length: 5 }, () => processOneTimeCallback({ token: TOKEN }).catch(() => null)),
  );

  const odemeler = await prisma.payment.findMany({ where: { workspaceId: WS } });
  assert.equal(odemeler.length, 1, 'callback yeni odeme satiri acmamali');
  assert.equal(odemeler[0].status, 'PAID');
});

test('IDEMPOTANS: ardisik ikinci cagri hicbir sey degistirmiyor', async () => {
  /* Var olan davranış korunmalı (regresyon kapısı). */
  await processOneTimeCallback({ token: TOKEN });
  const once = await prisma.workspace.findUnique({ where: { id: WS } });

  const ikinci = await processOneTimeCallback({ token: TOKEN });
  const sonra = await prisma.workspace.findUnique({ where: { id: WS } });

  assert.equal(ikinci.alreadyProcessed, true);
  assert.equal(sonra.planPaidUntil.valueOf(), once.planPaidUntil.valueOf());
});

test('⚠️ ABONELIK KARDESI de tekil kaliyor (kopyalanan kapi geride kalmasin)', async () => {
  /* Abonelik yolu bu kapıyı zaten almıştı; düzeltme tek çekime taşınırken
     abonelik tarafının bozulmadığını da ölçüyorum. */
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'W', plan: 'FREE', planSource: 'MANUAL' }]);
  prisma.__seed('payment', [{
    id: 'pay-abone', workspaceId: WS, provider: 'iyzico', providerRef: 'tok-abone',
    packageId: 'yapay-zeka-danismanlik', billingType: 'SUBSCRIPTION', amount: 10000,
    currency: 'TRY', status: 'PENDING', planGranted: null, paidAt: null,
  }]);
  mock.restoreAll();
  mock.method(globalThis, 'fetch', async () => {
    await new Promise((c) => setTimeout(c, 30));
    return {
      ok: true, status: 200,
      json: async () => ({
        status: 'success',
        data: {
          referenceCode: 'sub-ref-1', subscriptionStatus: 'ACTIVE',
          pricingPlanReferenceCode: 'plan-1', customerReferenceCode: 'cus-1',
        },
        conversationId: 'pay-abone',
      }),
    };
  });

  const { processIyzicoCallback } = await import('../services/payments/paymentService.js');
  const sonuclar = await Promise.all(
    Array.from({ length: 5 }, () => processIyzicoCallback({ token: 'tok-abone' }).catch((e) => ({ hata: e }))),
  );

  const saglanan = sonuclar.filter((s) => s && !s.hata && s.provisioned === true).length;
  assert.equal(saglanan, 1, `abonelik ${saglanan} kez saglandi (tekil olmali)`);
});
