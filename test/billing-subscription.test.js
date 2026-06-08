import { afterEach, beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import {
  processIyzicoCallback,
  processIyzicoSubscriptionWebhook,
} from '../services/payments/paymentService.js';
import { createSubscriptionWebhookSignature } from '../services/payments/iyzicoClient.js';

const WS = 'ws-sub';

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'Sub W', plan: 'FREE', credits: 0 }]);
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

test('subscription checkout callback activates the plan and grants first-period credits once', async () => {
  prisma.__seed('payment', [{
    id: 'pay-sub',
    workspaceId: WS,
    provider: 'iyzico',
    providerRef: 'token-sub',
    packageId: 'plan-pro',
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
  assert.equal((await workspace()).credits, 250);
  const subscription = await prisma.billingSubscription.findUnique({ where: { workspaceId: WS } });
  assert.equal(subscription.status, 'ACTIVE');
  assert.equal(subscription.subscriptionReferenceCode, 'subscription-1');
});

test('successful recurring subscription webhook grants credits idempotently', async () => {
  prisma.__seed('workspace', [{ id: 'unused', name: 'Unused', plan: 'FREE', credits: 0 }]);
  prisma.__seed('billingSubscription', [{
    id: 'sub-row',
    workspaceId: WS,
    provider: 'iyzico',
    packageId: 'plan-pro',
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
  assert.equal((await workspace()).credits, 250);
});

test('failed recurring subscription webhook removes paid plan access', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  prisma.__seed('billingSubscription', [{
    id: 'sub-row',
    workspaceId: WS,
    provider: 'iyzico',
    packageId: 'plan-pro',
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
  assert.equal((await workspace()).credits, 0);
});
