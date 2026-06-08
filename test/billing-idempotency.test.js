/**
 * Billing provisioning idempotency (services/payments/paymentService.js).
 *
 * Money rule: credits/plan are granted only once, only after a signed iyzico
 * SUCCESS wins the guarded PENDING -> PAID transition. Duplicate webhooks and
 * callbacks must NOT double-credit. Forged signatures must be rejected.
 */

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import {
  provisionPaidPayment,
  processIyzicoWebhook,
} from '../services/payments/paymentService.js';
import { createHppWebhookSignature } from '../services/payments/iyzicoClient.js';

const WS = 'ws_bill';

function seedPayment(overrides = {}) {
  const id = overrides.id || 'pay_1';
  prisma.__seed('payment', [{
    id,
    workspaceId: WS,
    provider: 'iyzico',
    providerRef: overrides.providerRef || 'tok_1',
    packageId: overrides.packageId || 'credits-100',
    amount: '990.00',
    currency: 'TRY',
    status: overrides.status || 'PENDING',
  }]);
  return id;
}

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'W', plan: 'FREE', credits: 0 }]);
});

async function ws() { return prisma.workspace.findUnique({ where: { id: WS } }); }

test('first SUCCESS provisions credits and logs once', async () => {
  seedPayment({ providerRef: 'tok_1', packageId: 'credits-100' });
  const r = await provisionPaidPayment('tok_1', {});
  assert.equal(r.provisioned, true);
  assert.equal(r.idempotentReplay, false);
  assert.equal((await ws()).credits, 100);
  const logs = await prisma.creditLog.findMany({ where: { workspaceId: WS } });
  assert.equal(logs.length, 1);
  assert.equal(logs[0].amount, 100);
});

test('duplicate SUCCESS is an idempotent replay — no double credit', async () => {
  seedPayment({ providerRef: 'tok_1' });
  await provisionPaidPayment('tok_1', {});
  const replay = await provisionPaidPayment('tok_1', {});
  assert.equal(replay.provisioned, false);
  assert.equal(replay.idempotentReplay, true);
  assert.equal((await ws()).credits, 100); // unchanged
  assert.equal((await prisma.creditLog.findMany({ where: { workspaceId: WS } })).length, 1);
});

test('subscription plan packages cannot be provisioned through one-time checkout', async () => {
  seedPayment({ providerRef: 'tok_pro', packageId: 'plan-pro' });
  await assert.rejects(() => provisionPaidPayment('tok_pro', {}), (e) => e.statusCode === 409);
  assert.equal((await ws()).plan, 'FREE');
  assert.equal((await ws()).credits, 0);
});

test('a FAILED payment cannot be provisioned', async () => {
  seedPayment({ providerRef: 'tok_f', status: 'FAILED' });
  await assert.rejects(() => provisionPaidPayment('tok_f', {}), (e) => e.statusCode === 409);
  assert.equal((await ws()).credits, 0);
});

test('conversationId mismatch is rejected', async () => {
  seedPayment({ id: 'pay_x', providerRef: 'tok_x' });
  await assert.rejects(
    () => provisionPaidPayment('tok_x', { paymentConversationId: 'pay_OTHER' }),
    (e) => e.statusCode === 400,
  );
});

test('unknown providerRef is a 404', async () => {
  await assert.rejects(() => provisionPaidPayment('tok_missing', {}), (e) => e.statusCode === 404);
});

test('end-to-end webhook: valid signature provisions, replay does not double-credit', async () => {
  seedPayment({ id: 'pay_wh', providerRef: 'tok_wh', packageId: 'credits-100' });
  const payload = {
    iyziEventType: 'CHECKOUT_FORM_AUTH',
    iyziPaymentId: '999',
    token: 'tok_wh',
    paymentConversationId: 'pay_wh',
    status: 'SUCCESS',
  };
  const signature = createHppWebhookSignature(payload);

  const first = await processIyzicoWebhook({ payload, signature });
  assert.equal(first.provisioned, true);
  assert.equal((await ws()).credits, 100);

  const second = await processIyzicoWebhook({ payload, signature });
  assert.equal(second.idempotentReplay, true);
  assert.equal((await ws()).credits, 100);
});

test('webhook with a forged signature is rejected (401) and grants nothing', async () => {
  seedPayment({ id: 'pay_bad', providerRef: 'tok_bad' });
  const payload = {
    iyziEventType: 'CHECKOUT_FORM_AUTH',
    iyziPaymentId: '1',
    token: 'tok_bad',
    paymentConversationId: 'pay_bad',
    status: 'SUCCESS',
  };
  await assert.rejects(
    () => processIyzicoWebhook({ payload, signature: 'f'.repeat(64) }),
    (e) => e.statusCode === 401,
  );
  assert.equal((await ws()).credits, 0);
});
