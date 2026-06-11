import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  subscriptionCheckoutRequestBody,
} from '../../services/payments/iyzicoClient.js';

const user = { id: 'user-1', email: 'ada@example.com' };
const billingProfile = {
  contactName: 'Ada Lovelace',
  identityNumber: '12345678901',
  gsmNumber: '+905551112233',
  address: 'Gerçek Mah. Müşteri Sok. No: 42',
  city: 'Ankara',
  country: 'Turkey',
  zipCode: '06000',
};

test('plan checkout uses iyzico subscription payload and pricing plan reference', () => {
  const body = subscriptionCheckoutRequestBody({
    paymentId: 'pay-sub',
    user,
    billingProfile,
    pricingPlanReferenceCode: 'iyzico-plan-pro',
  });

  assert.equal(body.pricingPlanReferenceCode, 'iyzico-plan-pro');
  assert.equal(body.subscriptionInitialStatus, 'ACTIVE');
  assert.equal(body.customer.identityNumber, billingProfile.identityNumber);
  assert.equal(body.customer.billingAddress.city, billingProfile.city);
});
