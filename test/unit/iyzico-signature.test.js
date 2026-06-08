/**
 * Iyzico HPP webhook signature verification (services/payments/iyzicoClient.js).
 * This gate is what stops a forged "payment SUCCESS" from granting free credits,
 * so its accept/reject behavior must be exact.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createHppWebhookSignature,
  createSubscriptionWebhookSignature,
  verifyHppWebhookSignature,
  verifySubscriptionWebhookSignature,
} from '../../services/payments/iyzicoClient.js';

function validPayload() {
  return {
    iyziEventType: 'CHECKOUT_FORM_AUTH',
    iyziPaymentId: '123456',
    token: 'tok_abc',
    paymentConversationId: 'pay_1',
    status: 'SUCCESS',
  };
}

test('a correctly signed payload verifies', () => {
  const payload = validPayload();
  const sig = createHppWebhookSignature(payload);
  assert.equal(verifyHppWebhookSignature(payload, sig), true);
});

test('signature is case-insensitive on the hex digest', () => {
  const payload = validPayload();
  const sig = createHppWebhookSignature(payload).toUpperCase();
  assert.equal(verifyHppWebhookSignature(payload, sig), true);
});

test('tampered status is rejected', () => {
  const payload = validPayload();
  const sig = createHppWebhookSignature(payload);
  assert.equal(verifyHppWebhookSignature({ ...payload, status: 'FAILURE' }, sig), false);
});

test('forged token is rejected', () => {
  const payload = validPayload();
  const sig = createHppWebhookSignature(payload);
  assert.equal(verifyHppWebhookSignature({ ...payload, token: 'tok_evil' }, sig), false);
});

test('missing required field is rejected (no signature check)', () => {
  const payload = validPayload();
  const sig = createHppWebhookSignature(payload);
  const { status, ...incomplete } = payload;
  assert.equal(verifyHppWebhookSignature(incomplete, sig), false);
});

test('non-hex / wrong-length signature is rejected without throwing', () => {
  const payload = validPayload();
  assert.equal(verifyHppWebhookSignature(payload, 'not-a-real-signature'), false);
  assert.equal(verifyHppWebhookSignature(payload, ''), false);
  assert.equal(verifyHppWebhookSignature(payload, undefined), false);
});

test('subscription webhook signature follows the iyzico subscription formula', () => {
  const payload = {
    iyziEventType: 'subscription.order.success',
    subscriptionReferenceCode: 'sub-1',
    orderReferenceCode: 'order-1',
    customerReferenceCode: 'customer-1',
  };
  const signature = createSubscriptionWebhookSignature(payload);
  assert.equal(verifySubscriptionWebhookSignature(payload, signature), true);
  assert.equal(verifySubscriptionWebhookSignature({ ...payload, orderReferenceCode: 'evil' }, signature), false);
});
