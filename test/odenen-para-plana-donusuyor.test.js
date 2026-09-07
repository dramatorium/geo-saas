/**
 * ÖDENEN PARA PLANA DÖNÜŞÜYOR MU (08-28 denetim turu, üç bulgu).
 *
 * ⚠️⚠️ ÜÇÜ DE AYNI SINIF: "para alındı, yetki verilmedi" ve üçü de SESSİZ.
 *    Hiçbirinde hata fırlamıyor, Sentry'de satır yok, monitör yeşil; yalnız
 *    müşteri ödediği planı alamıyor ve bunu ancak destek biletiyle öğreniyoruz.
 *
 *   1) TEK ÇEKİM: `Payment` KOŞULSUZ `FAILED` yazılıyordu, başarı geçişi ise
 *      yalnız `PENDING` kabul ediyordu. Callback ucu kimlik doğrulamasız
 *      (iyzico çağırabilsin diye) ve `checkoutToken` istemciye dönüyor, yani
 *      ödeme tamamlanmadan tetiklenen TEK bir callback satırı FAILED'e yakıyor
 *      ve o satırdan geri dönüş YOK.
 *   2) ABONELİK YENİLEMESİ: idempotency anahtarı yalnız `providerRef` idi,
 *      SONUCU ayırmıyordu. iyzico dunning'de önce `failure`, retry tahsil edince
 *      AYNI sipariş için `success` gönderiyor; ikincisi yutuluyordu.
 *   3) TEK ÇEKİMDEN ABONELİĞE GEÇİŞ: `createCheckout` ödenmiş ve süresi devam
 *      eden tek çekim paketine bakmıyordu; `abonelikDevraldi` `planPaidUntil`i
 *      null yapınca kalan aylar kayıtsız siliniyordu.
 *
 * ⚠️ İDEMPOTENCY KAPISI `PAID` OLARAK KALMALI: bu dosya "ileri geçiş açıldı" mı
 *    diye baktığı kadar "plan iki kez verilmiyor" diye de bakıyor. Düzeltmenin
 *    kapıyı tamamen açmasıyla kapatması arasındaki fark tam olarak burada.
 */

import { afterEach, beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import {
  createCheckout,
  processOneTimeCallback,
  processIyzicoSubscriptionWebhook,
} from '../services/payments/paymentService.js';
import { createSubscriptionWebhookSignature } from '../services/payments/iyzicoClient.js';
import { getAnyPackage } from '../config/plans.js';

const WS = 'ws-odeme-gecis';
const USER = 'u-odeme-gecis';
const TEK_PAKET = 'yapay-zeka-danismanlik-tek-aylik';
const ABONELIK_PAKETI = 'yapay-zeka-danismanlik';
const TOKEN = 'tok-gecis';

const PROFIL = {
  contactName: 'Ad Soyad', gsmNumber: '+905551112233', identityNumber: '11111111111',
  address: 'Adres Mahallesi 1', city: 'İstanbul', country: 'Türkiye', zipCode: '34000',
};

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{
    id: WS, name: 'W', plan: 'FREE', planSource: 'MANUAL', planPaidUntil: null, planPackageId: null,
  }]);
  prisma.__seed('user', [{ id: USER, email: 'musteri@ornek.com', workspaceId: WS, role: 'CLIENT' }]);
});

afterEach(() => mock.restoreAll());

/** Sağlayıcı yanıtını sabitler (tek gövde, her istek aynı). */
function saglayici(data) {
  mock.method(globalThis, 'fetch', async () => ({
    ok: true, status: 200, json: async () => ({ status: 'success', ...data }),
  }));
}

function tekCekimBasarili() {
  const pkg = getAnyPackage(TEK_PAKET);
  saglayici({ paymentStatus: 'SUCCESS', paidPrice: String(pkg.priceTRY), price: String(pkg.priceTRY) });
}

async function tekCekimBaslat() {
  saglayici({ token: TOKEN, checkoutFormContent: '<script></script>' });
  return prisma.payment.create({
    data: {
      id: 'pay-gecis', workspaceId: WS, provider: 'iyzico', providerRef: TOKEN,
      packageId: TEK_PAKET, billingType: 'ONE_TIME',
      amount: String(getAnyPackage(TEK_PAKET).priceTRY), currency: 'TRY',
      status: 'PENDING', planGranted: null, paidAt: null, billingSnapshot: PROFIL,
    },
  });
}

const odeme = () => prisma.payment.findUnique({ where: { providerRef: TOKEN } });
const workspace = () => prisma.workspace.findUnique({ where: { id: WS } });

/** `planPaidUntil` bugünden kaç ay ileride. */
function eklenenAy(planPaidUntil) {
  if (!planPaidUntil) return 0;
  const d = new Date(planPaidUntil);
  const simdi = new Date();
  return (d.getFullYear() - simdi.getFullYear()) * 12 + (d.getMonth() - simdi.getMonth());
}

/* ═══════════ 1) TEK ÇEKİM: FAILED TERMİNAL DEĞİL ═══════════ */

test('⚠️⚠️ ERKEN CALLBACK FAILED YAZDI, MUSTERI SONRA ODEDI: plan VERILIYOR', async () => {
  /* ESKİ KOD: ikinci (gerçek) callback `updateMany({status:'PENDING'})` ile
     count 0 alıyordu → plan yok, fatura yok, e-posta yok, hata da yok. */
  await tekCekimBaslat();

  saglayici({ paymentStatus: 'FAILURE', errorCode: '10051', errorMessage: 'Yetersiz bakiye' });
  const ilk = await processOneTimeCallback({ token: TOKEN });
  assert.equal(ilk.failed, true);
  assert.equal((await odeme()).status, 'FAILED', 'on kosul: satir FAILED olmali');

  tekCekimBasarili();
  const ikinci = await processOneTimeCallback({ token: TOKEN });

  assert.equal(ikinci.alreadyProcessed, false, 'ikinci callback yutuldu: odenen para plana donmedi');
  const kayit = await odeme();
  assert.equal(kayit.status, 'PAID');
  assert.equal(kayit.planGranted, 'PRO');
  const ws = await workspace();
  assert.equal(ws.plan, 'PRO', 'plan verilmedi');
  assert.equal(ws.planSource, 'ONE_TIME');
  assert.equal(eklenenAy(ws.planPaidUntil), 1, 'sure yazilmadi');
  assert.equal(await prisma.invoice.count(), 1, 'fatura kaydi ACILMADI (yasal takip kaybi)');
});

test('⚠️⚠️ FAILED SONRASI TOPARLAMA DA TEKIL: ucuncu callback ikinci ay EKLEMIYOR', async () => {
  /* İleri geçişi açarken idempotency kapısını da açmış olmamalıyız. */
  await tekCekimBaslat();
  saglayici({ paymentStatus: 'FAILURE', errorCode: '10051' });
  await processOneTimeCallback({ token: TOKEN });

  tekCekimBasarili();
  await processOneTimeCallback({ token: TOKEN });
  const ilkSure = (await workspace()).planPaidUntil;

  const ucuncu = await processOneTimeCallback({ token: TOKEN });
  assert.equal(ucuncu.alreadyProcessed, true, 'PAID satir yeniden islendi');
  assert.equal(
    new Date((await workspace()).planPaidUntil).toISOString(), new Date(ilkSure).toISOString(),
    'sure iki kez uzadi: tek odeme icin iki ay',
  );
  assert.equal(await prisma.invoice.count(), 1, 'ikinci fatura kaydi acildi');
});

test('⚠️⚠️ GEC GELEN BASARISIZ CALLBACK PAID SATIRI BOZMUYOR', async () => {
  /* Yarış: `retrieveIyzicoOneTimeCheckout` ağ turundayken başka bir koşu satırı
     PAID yapıyor. Koşulsuz `update` bu satırı FAILED'e çevirip ödenmiş planı
     kayıt düzeyinde çöpe atardı (`Payment` denetim izi bozulur, `abonelikDurumu`
     ekranı "ödeme başarısız" der). Sağlayıcı çağrısının İÇİNDE yazarak yarışı
     deterministik taklit ediyorum. */
  await tekCekimBaslat();
  mock.method(globalThis, 'fetch', async () => {
    await prisma.payment.update({
      where: { id: 'pay-gecis' },
      data: { status: 'PAID', paidAt: new Date(), planGranted: 'PRO' },
    });
    return {
      ok: true, status: 200,
      json: async () => ({ status: 'success', paymentStatus: 'FAILURE', errorCode: '10051' }),
    };
  });

  const sonuc = await processOneTimeCallback({ token: TOKEN });
  assert.equal((await odeme()).status, 'PAID', 'PAID satir FAILED yapildi: odenmis odeme basarisiz gorunuyor');
  assert.equal(sonuc.failed, undefined, 'musteriye odemesi basarisiz denildi');
  assert.equal(sonuc.alreadyProcessed, true);
});

test('TUTAR DOGRULAMASI GEVSEMEDI: eksik odeme plan ACMIYOR', async () => {
  /* İleri geçiş açıldı diye tutar kapısı gevşemiş olmamalı (aşırı düzeltme kapanı). */
  await tekCekimBaslat();
  saglayici({ paymentStatus: 'SUCCESS', paidPrice: '1.00', price: '1.00' });
  await assert.rejects(() => processOneTimeCallback({ token: TOKEN }), /tutar/i);

  assert.equal((await workspace()).plan, 'FREE');
  assert.equal((await odeme()).status, 'FAILED');
  assert.equal(await prisma.invoice.count(), 0);
});

/* ═══════════ 2) ABONELİK YENİLEMESİ: failure -> success ═══════════ */

function abonelikEkle(status = 'ACTIVE') {
  prisma.__seed('billingSubscription', [{
    id: 'sub-gecis', workspaceId: WS, provider: 'iyzico', packageId: ABONELIK_PAKETI,
    plan: 'PRO', status, subscriptionReferenceCode: 'abo-1',
    customerReferenceCode: 'mus-1', pricingPlanReferenceCode: 'test-ai-giris',
  }]);
}

async function yenilemeBildirimi(eventType, abonelikDurumu, orderRef = 'siparis-1') {
  const payload = {
    iyziEventType: eventType,
    subscriptionReferenceCode: 'abo-1',
    orderReferenceCode: orderRef,
    customerReferenceCode: 'mus-1',
  };
  saglayici({ data: { subscriptionStatus: abonelikDurumu, endDate: Date.now() + 30 * 86400000 } });
  return processIyzicoSubscriptionWebhook({
    payload, signature: createSubscriptionWebhookSignature(payload),
  });
}

test('⚠️⚠️ DUNNING: failure sonra AYNI siparisin success bildirimi PLANI VERIYOR', async () => {
  /* ESKİ KOD: ikinci bildirim `idempotentReplay` diye yutuluyordu; Payment FAILED
     kalıyor, abonelik güncellenmiyor, fatura açılmıyor, e-posta gitmiyordu. */
  abonelikEkle('ACTIVE');
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'FREE' } });

  const basarisiz = await yenilemeBildirimi('subscription.order.failure', 'UNPAID');
  assert.equal(basarisiz.failed, true);
  assert.equal((await prisma.payment.findUnique({ where: { providerRef: 'siparis-1' } })).status, 'FAILED');
  assert.equal((await workspace()).plan, 'FREE', 'on kosul: terminal durumda plan FREE');

  const basarili = await yenilemeBildirimi('subscription.order.success', 'ACTIVE');

  assert.equal(basarili.provisioned, true, 'basarili yenileme yutuldu: tahsilat var, yetki yok');
  assert.equal(basarili.idempotentReplay, false);
  const kayit = await prisma.payment.findUnique({ where: { providerRef: 'siparis-1' } });
  assert.equal(kayit.status, 'PAID');
  assert.equal(kayit.planGranted, 'PRO');
  assert.ok(kayit.paidAt, 'odeme tarihi yazilmadi');
  assert.equal((await workspace()).plan, 'PRO', 'plan geri verilmedi');
  assert.equal(
    (await prisma.billingSubscription.findUnique({ where: { workspaceId: WS } })).status, 'ACTIVE',
    'abonelik satiri guncellenmedi',
  );
  assert.equal(await prisma.payment.count(), 1, 'ayni siparis icin ikinci Payment satiri acildi');
  assert.equal(await prisma.invoice.count(), 1, 'yenileme faturasi acilmadi');
});

test('⚠️ AYNI BASARISIZ BILDIRIM IKI KEZ: yeni satir YOK, degisiklik YOK', async () => {
  abonelikEkle('ACTIVE');
  await yenilemeBildirimi('subscription.order.failure', 'UNPAID');
  const tekrar = await yenilemeBildirimi('subscription.order.failure', 'UNPAID');

  assert.equal(tekrar.idempotentReplay, true);
  assert.equal(tekrar.provisioned, false);
  assert.equal(await prisma.payment.count(), 1);
  assert.equal((await prisma.payment.findUnique({ where: { providerRef: 'siparis-1' } })).status, 'FAILED');
  assert.equal(await prisma.invoice.count(), 0, 'basarisiz odemeye fatura kaydi acildi');
});

test('⚠️⚠️ PAID SATIRA GELEN TEKRAR YUTULUYOR (plan iki kez verilmiyor)', async () => {
  abonelikEkle('ACTIVE');
  const ilk = await yenilemeBildirimi('subscription.order.success', 'ACTIVE');
  assert.equal(ilk.provisioned, true);

  const tekrar = await yenilemeBildirimi('subscription.order.success', 'ACTIVE');
  assert.equal(tekrar.idempotentReplay, true, 'PAID satir yeniden islendi');
  assert.equal(tekrar.provisioned, false);
  assert.equal(await prisma.payment.count(), 1);
  assert.equal(await prisma.invoice.count(), 1, 'ikinci fatura kaydi acildi');
});

test('⚠️⚠️ ILERI GECIS BASKA TURDEKI odeme satirina DOKUNMUYOR', async () => {
  /* `Payment.providerRef` TÜM ödemelerde tekil: tek çekim jetonu da aynı kolonda.
     Kuramsal bir çakışmada ileri geçiş bir TEK ÇEKİM satırını abonelik ödemesine
     çevirebilirdi (yanlış paket, yanlış plan, yanlış fatura). */
  abonelikEkle('ACTIVE');
  prisma.__seed('payment', [{
    id: 'pay-tek', workspaceId: WS, provider: 'iyzico', providerRef: 'siparis-1',
    packageId: TEK_PAKET, billingType: 'ONE_TIME', amount: '10000.00', currency: 'TRY',
    status: 'FAILED', planGranted: null, paidAt: null,
  }]);

  const sonuc = await yenilemeBildirimi('subscription.order.success', 'ACTIVE');
  assert.equal(sonuc.idempotentReplay, true);
  const kayit = await prisma.payment.findUnique({ where: { providerRef: 'siparis-1' } });
  assert.equal(kayit.status, 'FAILED', 'yabanci satir PAID yapildi');
  assert.equal(kayit.billingType, 'ONE_TIME');
  assert.equal(kayit.packageId, TEK_PAKET, 'yabanci satirin paketi degistirildi');
  assert.equal(await prisma.invoice.count(), 0);
});

test('⚠️ PAID SATIRA GELEN BASARISIZ BILDIRIM ODEMEYI FAILED YAPMIYOR', async () => {
  abonelikEkle('ACTIVE');
  await yenilemeBildirimi('subscription.order.success', 'ACTIVE');

  const geciken = await yenilemeBildirimi('subscription.order.failure', 'UNPAID');
  assert.equal(geciken.idempotentReplay, true);
  assert.equal(
    (await prisma.payment.findUnique({ where: { providerRef: 'siparis-1' } })).status, 'PAID',
    'tahsil edilmis odeme geriye cevrildi',
  );
});

/* ═══════════ 3) TEK ÇEKİMDEN ABONELİĞE: ÖDENMİŞ SÜRE SİLİNMİYOR ═══════════ */

async function tekCekimSuresiVer({ ay = 12, packageId = 'yapay-zeka-danismanlik-tek-yillik' } = {}) {
  const bitis = new Date();
  bitis.setMonth(bitis.getMonth() + ay);
  await prisma.workspace.update({
    where: { id: WS },
    data: { plan: 'PRO', planSource: 'ONE_TIME', planPaidUntil: bitis, planPackageId: packageId },
  });
  return bitis;
}

test('⚠️⚠️ SURESI DEVAM EDEN TEK CEKIMIN USTUNE ABONELIK SATILMIYOR', async () => {
  /* ESKİ KOD: checkout açılıyor, ödeme alınıyor, `abonelikDevraldi`
     `planPaidUntil`i null yapıyor ve kalan 11 ay kayıtsız siliniyordu. */
  await tekCekimSuresiVer({ ay: 12 });
  saglayici({ token: 'tok-abone', checkoutFormContent: '<x>' });

  await assert.rejects(
    () => createCheckout({ workspaceId: WS, userId: USER, packageId: ABONELIK_PAKETI, billingProfile: PROFIL }),
    (err) => err.statusCode === 409 && /tek çekim/i.test(err.message),
    'odenmis sure devam ederken abonelik checkout ACILDI',
  );
  assert.equal(await prisma.payment.count(), 0, 'reddedilen checkout icin PENDING satir yazildi');
});

test('⚠️ AYNI PAKETIN ABONELIGI DE ENGELLI (sure devri koruma tasimiyor)', async () => {
  await tekCekimSuresiVer({ ay: 1, packageId: 'yapay-zeka-danismanlik-tek-aylik' });
  await assert.rejects(
    () => createCheckout({ workspaceId: WS, userId: USER, packageId: ABONELIK_PAKETI, billingProfile: PROFIL }),
    (err) => err.statusCode === 409,
  );
});

test('SURESI DOLMUS tek cekim abonelige engel DEGIL (asiri duzeltme yok)', async () => {
  const gecmis = new Date();
  gecmis.setMonth(gecmis.getMonth() - 2);
  await prisma.workspace.update({
    where: { id: WS },
    data: { plan: 'FREE', planSource: 'ONE_TIME', planPaidUntil: gecmis, planPackageId: TEK_PAKET },
  });
  saglayici({ token: 'tok-abone', checkoutFormContent: '<x>' });

  const sonuc = await createCheckout({
    workspaceId: WS, userId: USER, packageId: ABONELIK_PAKETI, billingProfile: PROFIL,
  });
  assert.equal(sonuc.checkoutToken, 'tok-abone');
});

test('ELLE ATANMIS plan abonelige engel DEGIL (yalniz ONE_TIME kapiyor)', async () => {
  const ileri = new Date();
  ileri.setMonth(ileri.getMonth() + 6);
  /* Operatörün elle verdiği planda `planSource` MANUAL; `planPaidUntil` normalde
     null ama eski bir kayıtta dolu kalmış olabilir. Kapı kaynağa bakmalı. */
  await prisma.workspace.update({
    where: { id: WS },
    data: { plan: 'PRO', planSource: 'MANUAL', planPaidUntil: ileri, planPackageId: null },
  });
  saglayici({ token: 'tok-abone', checkoutFormContent: '<x>' });

  const sonuc = await createCheckout({
    workspaceId: WS, userId: USER, packageId: ABONELIK_PAKETI, billingProfile: PROFIL,
  });
  assert.equal(sonuc.checkoutToken, 'tok-abone');
});
