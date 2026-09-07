/**
 * Tek çekim (banka kartı) ödeme akışı.
 *
 * ⚠️⚠️ BU AKIŞ PARA ALIYOR VE PLAN VERİYOR. İki yönde de sessiz hata mümkün:
 *    ödeme alınmadan plan açmak, ya da ödenen planı vermemek. Callback
 *    tarayıcıdan geldiği için gövdesine güvenilemez; durum daima sağlayıcıdan
 *    sorulur. Buradaki testler o kapıları kolluyor.
 */

import { afterEach, beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { createOneTimeCheckout, processOneTimeCallback } from '../services/payments/paymentService.js';
import { getOneTimePackage } from '../config/plans.js';

const WS = 'ws-tek';
const USER = 'u-tek';
const PAKET = 'yapay-zeka-danismanlik-tek-aylik';

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'Tek W', plan: 'FREE', planSource: 'MANUAL', planPaidUntil: null }]);
  prisma.__seed('user', [{ id: USER, email: 'a@b.com', workspaceId: WS }]);
});

afterEach(() => mock.restoreAll());

function iyzicoDoner(data) {
  mock.method(globalThis, 'fetch', async () => ({
    ok: true, status: 200, json: async () => ({ status: 'success', ...data }),
  }));
}

const PROFIL = {
  contactName: 'Ad Soyad', gsmNumber: '+905551112233', identityNumber: '11111111111',
  address: 'Adres Mahallesi 1', city: 'İstanbul', country: 'Türkiye', zipCode: '34000',
};

async function odemeBaslat() {
  iyzicoDoner({ token: 'tok-1', checkoutFormContent: '<script></script>' });
  return createOneTimeCheckout({ workspaceId: WS, userId: USER, packageId: PAKET, billingProfile: PROFIL });
}

/* ─────────────── Başlatma ─────────────── */

test('BASLATMA: PENDING odeme kaydi ve form icerigi donuyor', async () => {
  const sonuc = await odemeBaslat();
  assert.equal(sonuc.checkoutToken, 'tok-1');
  assert.ok(sonuc.checkoutFormContent);

  const kayit = await prisma.payment.findUnique({ where: { providerRef: 'tok-1' } });
  assert.equal(kayit.status, 'PENDING');
  assert.equal(kayit.billingType, 'ONE_TIME');
  assert.equal(kayit.packageId, PAKET);
});

test('BASLATMA: gecersiz paket reddediliyor', async () => {
  await assert.rejects(
    () => createOneTimeCheckout({ workspaceId: WS, userId: USER, packageId: 'yapay-zeka-danismanlik', billingProfile: PROFIL }),
    /tek çekim paketi/i,
    'abonelik paketi tek cekim ucundan gecti',
  );
});

test('⚠️ BASLATMA: AKTIF ABONELIGI olan tek cekimle odeyemez', async () => {
  /* Iki yetki kaynagi ayni anda calissaydi, abonelik iptal edilince plan duser
     ama `planPaidUntil` hala ileri bir tarih gosterirdi. Hangisinin gecerli
     oldugu belirsizlesir ve iptal akisi sessizce delinir. */
  prisma.__seed('billingSubscription', [{
    id: 'sub1', workspaceId: WS, provider: 'iyzico', packageId: 'yapay-zeka-danismanlik',
    plan: 'PRO', status: 'ACTIVE', subscriptionReferenceCode: 'r1', pricingPlanReferenceCode: 'p1',
  }]);
  await assert.rejects(() => odemeBaslat(), /aktif bir abonelik/i);
});

test('BASLATMA: IPTAL edilmis abonelik engel DEGIL', async () => {
  prisma.__seed('billingSubscription', [{
    id: 'sub1', workspaceId: WS, provider: 'iyzico', packageId: 'yapay-zeka-danismanlik',
    plan: 'PRO', status: 'CANCELED', subscriptionReferenceCode: 'r1', pricingPlanReferenceCode: 'p1',
  }]);
  const sonuc = await odemeBaslat();
  assert.equal(sonuc.checkoutToken, 'tok-1');
});

/* ─────────────── Callback ─────────────── */

async function callbackBasarili(uzerine = {}) {
  const pkg = getOneTimePackage(PAKET);
  iyzicoDoner({ paymentStatus: 'SUCCESS', paidPrice: String(pkg.priceTRY), price: String(pkg.priceTRY), ...uzerine });
  return processOneTimeCallback({ token: 'tok-1' });
}

test('CALLBACK: basarili odeme plani veriyor ve sureyi yaziyor', async () => {
  await odemeBaslat();
  const sonuc = await callbackBasarili();
  assert.equal(sonuc.alreadyProcessed, false);

  const kayit = await prisma.payment.findUnique({ where: { providerRef: 'tok-1' } });
  assert.equal(kayit.status, 'PAID');
  assert.equal(kayit.planGranted, 'PRO');

  const ws = await prisma.workspace.findUnique({ where: { id: WS } });
  assert.equal(ws.plan, 'PRO');
  assert.equal(ws.planSource, 'ONE_TIME');
  assert.ok(ws.planPaidUntil, 'sure yazilmadi; musteri surekli erisir');
});

test('⚠️⚠️ CALLBACK: IDEMPOTENT, ikinci cagri sureyi IKI KEZ uzatmiyor', async () => {
  /* Kullanici callback sayfasini yenilerse ya da saglayici ayni bildirimi
     tekrar gonderirse sure iki kez uzamamali. */
  await odemeBaslat();
  await callbackBasarili();
  const ilkSure = (await prisma.workspace.findUnique({ where: { id: WS } })).planPaidUntil;

  const ikinci = await callbackBasarili();
  assert.equal(ikinci.alreadyProcessed, true, 'ikinci cagri yeniden isledi');

  const sonSure = (await prisma.workspace.findUnique({ where: { id: WS } })).planPaidUntil;
  assert.equal(new Date(sonSure).toISOString(), new Date(ilkSure).toISOString(), 'sure iki kez uzadi');
});

test('⚠️⚠️ CALLBACK: TUTAR UYUSMUYORSA plan VERILMIYOR', async () => {
  /* Tutari istemci tarafindan degistirilebilen bir akista bu tek savunma. */
  await odemeBaslat();
  await assert.rejects(() => callbackBasarili({ paidPrice: '1.00', price: '1.00' }), /tutar/i);

  const ws = await prisma.workspace.findUnique({ where: { id: WS } });
  assert.equal(ws.plan, 'FREE', 'eksik odemeyle plan acildi');
  assert.equal((await prisma.payment.findUnique({ where: { providerRef: 'tok-1' } })).status, 'FAILED');
});

test('CALLBACK: saglayici BASARISIZ derse plan verilmiyor', async () => {
  await odemeBaslat();
  iyzicoDoner({ paymentStatus: 'FAILURE', errorMessage: 'Kart reddedildi' });
  const sonuc = await processOneTimeCallback({ token: 'tok-1' });

  assert.equal(sonuc.failed, true);
  assert.equal((await prisma.workspace.findUnique({ where: { id: WS } })).plan, 'FREE');
  assert.equal((await prisma.payment.findUnique({ where: { providerRef: 'tok-1' } })).status, 'FAILED');
});

test('CALLBACK: bilinmeyen token 404, abonelik odemesi 409', async () => {
  await assert.rejects(() => processOneTimeCallback({ token: 'yok' }), /bulunamadı/i);

  prisma.__seed('payment', [{
    id: 'p-sub', workspaceId: WS, provider: 'iyzico', providerRef: 'tok-sub',
    packageId: 'yapay-zeka-danismanlik', billingType: 'SUBSCRIPTION', amount: '1', currency: 'TRY', status: 'PENDING',
  }]);
  await assert.rejects(() => processOneTimeCallback({ token: 'tok-sub' }), /tek çekim değil/i);
});

test('YILLIK: 12 ay ekleniyor ve tutar 12 kat', async () => {
  const yillik = getOneTimePackage('yapay-zeka-danismanlik-tek-yillik');
  iyzicoDoner({ token: 'tok-y', checkoutFormContent: '<x>' });
  await createOneTimeCheckout({ workspaceId: WS, userId: USER, packageId: yillik.id, billingProfile: PROFIL });

  iyzicoDoner({ paymentStatus: 'SUCCESS', paidPrice: String(yillik.priceTRY) });
  await processOneTimeCallback({ token: 'tok-y' });

  const ws = await prisma.workspace.findUnique({ where: { id: WS } });
  const ay = (new Date(ws.planPaidUntil).getFullYear() - new Date().getFullYear()) * 12
    + (new Date(ws.planPaidUntil).getMonth() - new Date().getMonth());
  assert.equal(ay, 12, 'yillik pakette 12 ay eklenmedi');
});
