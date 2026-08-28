import { afterEach, beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import {
  processIyzicoCallback,
  processIyzicoSubscriptionWebhook,
  resolveSubscriptionPlan,
} from '../services/payments/paymentService.js';
import { createSubscriptionWebhookSignature } from '../services/payments/iyzicoClient.js';
import { subscriptionWebhook } from '../controllers/billingController.js';
import { mockReq, mockRes } from './helpers/http.js';

const WS = 'ws-sub';

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'Sub W', plan: 'FREE' }]);
});

afterEach(() => mock.restoreAll());

function mockIyzicoJson(data) {
  mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    status: 200,
    json: async () => ({ status: 'success', ...data }),
  }));
}

async function workspace() {
  return prisma.workspace.findUnique({ where: { id: WS } });
}

test('subscription checkout callback activates the plan once', async () => {
  prisma.__seed('payment', [{
    id: 'pay-sub',
    workspaceId: WS,
    provider: 'iyzico',
    providerRef: 'token-sub',
    packageId: 'yapay-zeka-danismanlik',
    billingType: 'SUBSCRIPTION',
    amount: '2990.00',
    currency: 'TRY',
    status: 'PENDING',
  }]);
  mockIyzicoJson({
    conversationId: 'pay-sub',
    token: 'token-sub',
    data: {
      referenceCode: 'subscription-1',
      customerReferenceCode: 'customer-1',
      pricingPlanReferenceCode: 'test-pro-plan-reference',
      subscriptionStatus: 'ACTIVE',
      startDate: Date.now(),
      endDate: Date.now() + 30 * 86400000,
    },
  });

  const first = await processIyzicoCallback({ token: 'token-sub' });
  const replay = await processIyzicoCallback({ token: 'token-sub' });

  assert.equal(first.provisioned, true);
  assert.equal(replay.idempotentReplay, true);
  assert.equal((await workspace()).plan, 'PRO');
  const subscription = await prisma.billingSubscription.findUnique({ where: { workspaceId: WS } });
  assert.equal(subscription.status, 'ACTIVE');
  assert.equal(subscription.subscriptionReferenceCode, 'subscription-1');
});

test('successful recurring subscription webhook preserves plan idempotently', async () => {
  prisma.__seed('workspace', [{ id: 'unused', name: 'Unused', plan: 'FREE' }]);
  prisma.__seed('billingSubscription', [{
    id: 'sub-row',
    workspaceId: WS,
    provider: 'iyzico',
    packageId: 'yapay-zeka-danismanlik',
    plan: 'PRO',
    status: 'ACTIVE',
    subscriptionReferenceCode: 'subscription-1',
    customerReferenceCode: 'customer-1',
    pricingPlanReferenceCode: 'test-pro-plan-reference',
  }]);
  const payload = {
    iyziEventType: 'subscription.order.success',
    subscriptionReferenceCode: 'subscription-1',
    orderReferenceCode: 'order-1',
    customerReferenceCode: 'customer-1',
  };
  mockIyzicoJson({ data: { subscriptionStatus: 'ACTIVE', endDate: Date.now() + 30 * 86400000 } });
  const signature = createSubscriptionWebhookSignature(payload);

  const first = await processIyzicoSubscriptionWebhook({ payload, signature });
  const replay = await processIyzicoSubscriptionWebhook({ payload, signature });

  assert.equal(first.provisioned, true);
  assert.equal(replay.idempotentReplay, true);
  assert.equal((await workspace()).plan, 'PRO');
});

test('failed recurring subscription webhook removes paid plan access', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  prisma.__seed('billingSubscription', [{
    id: 'sub-row',
    workspaceId: WS,
    provider: 'iyzico',
    packageId: 'yapay-zeka-danismanlik',
    plan: 'PRO',
    status: 'ACTIVE',
    subscriptionReferenceCode: 'subscription-1',
    customerReferenceCode: 'customer-1',
    pricingPlanReferenceCode: 'test-pro-plan-reference',
  }]);
  const payload = {
    iyziEventType: 'subscription.order.failure',
    subscriptionReferenceCode: 'subscription-1',
    orderReferenceCode: 'order-failed',
    customerReferenceCode: 'customer-1',
  };
  mockIyzicoJson({ data: { subscriptionStatus: 'UNPAID' } });

  const result = await processIyzicoSubscriptionWebhook({
    payload,
    signature: createSubscriptionWebhookSignature(payload),
  });

  assert.equal(result.failed, true);
  assert.equal((await workspace()).plan, 'FREE');
});

test('failure webhook abonelik HÂLÂ ACTIVE ise planı KORUR (grace/dunning, FREE değil)', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  prisma.__seed('billingSubscription', [{
    id: 'sub-row',
    workspaceId: WS,
    provider: 'iyzico',
    packageId: 'yapay-zeka-danismanlik',
    plan: 'PRO',
    status: 'ACTIVE',
    subscriptionReferenceCode: 'subscription-1',
    customerReferenceCode: 'customer-1',
    pricingPlanReferenceCode: 'test-pro-plan-reference',
  }]);
  const payload = {
    iyziEventType: 'subscription.order.failure',
    subscriptionReferenceCode: 'subscription-1',
    orderReferenceCode: 'order-retry-1',
    customerReferenceCode: 'customer-1',
  };
  // Iyzico yenileme ödemesini retry ederken aboneliği bir süre ACTIVE tutar (dunning).
  mockIyzicoJson({ data: { subscriptionStatus: 'ACTIVE', endDate: Date.now() + 7 * 86400000 } });

  const result = await processIyzicoSubscriptionWebhook({
    payload,
    signature: createSubscriptionWebhookSignature(payload),
  });

  assert.equal(result.failed, true, 'order FAILED olarak işaretlenmeli');
  assert.equal((await workspace()).plan, 'PRO', 'abonelik ACTIVE iken plan düşürülmemeli (grace)');
  const pay = await prisma.payment.findUnique({ where: { providerRef: 'order-retry-1' } });
  assert.equal(pay.status, 'FAILED', 'başarısız ödeme denetim izi olarak kaydedilmeli');
});

test('resolveSubscriptionPlan: durum→plan eşlemesi (grace mantığı)', () => {
  assert.equal(resolveSubscriptionPlan('ACTIVE', 'PRO'), 'PRO');       // ver/koru
  assert.equal(resolveSubscriptionPlan('active', 'AGENCY'), 'AGENCY'); // büyük/küçük harf duyarsız
  assert.equal(resolveSubscriptionPlan('CANCELED', 'PRO'), 'FREE');    // terminal
  assert.equal(resolveSubscriptionPlan('UNPAID', 'PRO'), 'FREE');
  assert.equal(resolveSubscriptionPlan('EXPIRED', 'AGENCY'), 'FREE');
  assert.equal(resolveSubscriptionPlan('PENDING', 'PRO'), null);       // belirsiz → dokunma
  assert.equal(resolveSubscriptionPlan('', 'PRO'), null);
  assert.equal(resolveSubscriptionPlan(undefined, 'PRO'), null);
});

/* ────────────────────────────────────────────────────────────────────────
   İMZA KAPISI

   ⚠️⚠️ NEDEN EKLENDİ (2026-08-28 mutasyon kampanyası). Yukarıdaki webhook
      testlerinin HEPSİ `createSubscriptionWebhookSignature` ile GEÇERLİ imza
      üretip veriyordu; "geçersiz/eksik imza reddedilir" dalı hiç sınanmamıştı.
      İmza fonksiyonunun kendisi birim testinde (test/unit/iyzico-signature.test.js)
      doğrulanıyor ama ÇAĞRILDIĞI sınanmıyordu. Ölçülen mutasyon:
        services/payments/paymentService.js:627
        -  if (!verifySubscriptionWebhookSignature(payload, signature)) {
        +  if (false) {
      Süit 3246/3246 YEŞİL kaldı.

   ⚠️⚠️ NEDEN PARA YOLU: `POST /api/v1/billing/subscription/webhook` KİMLİK
      DOĞRULAMASIZ PUBLIC (iyzico çağırabilsin diye, bilinçli; `routes/billing.js`
      kendi yorumunda "imza doğrulaması controller/service içinde ZORUNLU" diyor).
      Bu satır düşerse dışarıdan gönderilen sahte `subscription.order.success`
      gövdeleri abonelik durum makinesine girer: plan yazılır, fatura açılır,
      onay e-postası gider.

   ⚠️ SENARYOLAR "kapı olmasa BAŞARILI olurdu" diye kuruldu (abonelik satırı
      seed`li, iyzico yanıtı mock`lu). Yoksa test 401 yerine 404 alır ve kapıyı
      değil eksik veriyi ölçerdi.
   ──────────────────────────────────────────────────────────────────────── */

/** Kapı düşerse İŞLEYECEK bir senaryo kurar (abonelik + iyzico yanıtı hazır). */
function imzaSenaryosu(orderReferenceCode = 'order-imza') {
  prisma.__seed('billingSubscription', [{
    id: 'sub-row',
    workspaceId: WS,
    provider: 'iyzico',
    packageId: 'yapay-zeka-danismanlik',
    plan: 'PRO',
    status: 'ACTIVE',
    subscriptionReferenceCode: 'subscription-1',
    customerReferenceCode: 'customer-1',
    pricingPlanReferenceCode: 'test-pro-plan-reference',
  }]);
  mockIyzicoJson({ data: { subscriptionStatus: 'ACTIVE', endDate: Date.now() + 30 * 86400000 } });
  return {
    iyziEventType: 'subscription.order.success',
    subscriptionReferenceCode: 'subscription-1',
    orderReferenceCode,
    customerReferenceCode: 'customer-1',
  };
}

test('⚠️⚠️ YANLIŞ imza 401 ile reddediliyor ve HİÇBİR yan etki bırakmıyor', async () => {
  const payload = imzaSenaryosu('order-yanlis');
  /* Biçimi geçerli (64 hex) ama değeri yanlış: kapıyı biçim denetimi değil
     karşılaştırma tutmalı. */
  const sahte = 'a'.repeat(64);

  await assert.rejects(
    () => processIyzicoSubscriptionWebhook({ payload, signature: sahte }),
    (err) => {
      assert.equal(err.statusCode, 401, 'sahte imzalı bildirim işlendi: para yolu dışarıya açık');
      assert.match(err.message, /imza/i);
      return true;
    },
  );

  assert.equal((await workspace()).plan, 'FREE', 'sahte bildirim plan yazdı');
  assert.equal(await prisma.payment.findUnique({ where: { providerRef: 'order-yanlis' } }), null,
    'sahte bildirim ödeme satırı açtı');
});

test('⚠️⚠️ EKSİK imza (başlık hiç yok) 401 ile reddediliyor', async () => {
  const payload = imzaSenaryosu('order-eksik');

  for (const imza of [undefined, null, '', '   ']) {
    await assert.rejects(
      () => processIyzicoSubscriptionWebhook({ payload, signature: imza }),
      (err) => {
        assert.equal(err.statusCode, 401, `imza=${JSON.stringify(imza)} geçti: başlıksız istek işleniyor`);
        return true;
      },
    );
  }
  assert.equal((await workspace()).plan, 'FREE');
});

test('⚠️⚠️ UÇTAN (controller): gövdenin TEK alanı değişince imza geçersizleşiyor', async () => {
  /* ⚠️ Bu test bilerek controller üzerinden koşuyor: `subscriptionWebhook`
     imzayı `x-iyz-signature-v3` BAŞLIĞINDAN okuyor. Servis katmanını doğrudan
     çağıran testler, başlık adının yanlış yazıldığı bir gerilemeyi göremez
     (o durumda imza her zaman `undefined` olurdu ve kapı "hep 401" derdi;
     aşağıdaki pozitif kontrol tam da bunu kolluyor). */
  const payload = imzaSenaryosu('order-uctan');
  const imza = createSubscriptionWebhookSignature(payload);

  /* Saldırgan aynı imzayı başka bir sipariş referansıyla yeniden kullanıyor. */
  const kurcalanmis = { ...payload, orderReferenceCode: 'order-kurcalanmis' };
  const req = mockReq({ body: kurcalanmis, headers: { 'x-iyz-signature-v3': imza } });

  await assert.rejects(
    () => subscriptionWebhook(req, mockRes()),
    (err) => {
      assert.equal(err.statusCode, 401, 'tek alan değiştirilmiş gövde geçerli sayıldı (imza gövdeyi bağlamıyor)');
      return true;
    },
  );
  assert.equal((await workspace()).plan, 'FREE');
  assert.equal(await prisma.payment.findUnique({ where: { providerRef: 'order-kurcalanmis' } }), null);
});

test('POZİTİF KONTROL: doğru imzalı gövde controller üzerinden 200 alıyor', async () => {
  /* ⚠️ Bu iddia olmadan yukarıdaki üç test "her şeye 401 döndüren" bir kapıyla
     da yeşil kalırdı; o kapı iyzico'nun gerçek bildirimlerini de reddeder ve
     yenilemeler sessizce işlenmez. Nöbetçi iki yönlü olmalı. */
  const payload = imzaSenaryosu('order-dogru');
  const req = mockReq({ body: payload, headers: { 'x-iyz-signature-v3': createSubscriptionWebhookSignature(payload) } });
  const res = mockRes();

  await subscriptionWebhook(req, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.provisioned, true, 'geçerli bildirim işlenmedi');
  assert.equal((await workspace()).plan, 'PRO');
});
