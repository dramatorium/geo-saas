import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkoutRequestBody,
  subscriptionCheckoutRequestBody,
} from '../../services/payments/iyzicoClient.js';
import { getBillingPackage } from '../../config/plans.js';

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

test('one-time checkout sends supplied buyer and billing details without placeholders', () => {
  const body = checkoutRequestBody({
    paymentId: 'pay-1',
    user,
    pkg: getBillingPackage('credits-100'),
    ip: '203.0.113.5',
    billingProfile,
  });

  assert.equal(body.buyer.identityNumber, billingProfile.identityNumber);
  assert.equal(body.buyer.registrationAddress, billingProfile.address);
  assert.equal(body.buyer.city, billingProfile.city);
  assert.equal(body.billingAddress.address, billingProfile.address);
  assert.equal(body.shippingAddress, undefined);
  assert.notEqual(body.buyer.identityNumber, '11111111111');
});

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
