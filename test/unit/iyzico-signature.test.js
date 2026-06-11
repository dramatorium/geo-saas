/**
 * Iyzico subscription webhook signature verification.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createSubscriptionWebhookSignature,
  verifySubscriptionWebhookSignature,
} from '../../services/payments/iyzicoClient.js';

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
