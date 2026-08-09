import { afterEach, beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import {
  processIyzicoCallback,
  processIyzicoSubscriptionWebhook,
  resolveSubscriptionPlan,
} from '../services/payments/paymentService.js';
import { createSubscriptionWebhookSignature } from '../services/payments/iyzicoClient.js';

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
