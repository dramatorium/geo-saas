/**
 * Billing catalog (config/plans.js) — server-side source of truth for prices,
 * credits, and plan ranks. Client values are never trusted, so these must be
 * stable and tamper-resistant.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BILLING_PACKAGES,
  getBillingPackage,
  listBillingPackages,
  highestPlan,
  formatTRY,
} from '../../config/plans.js';

test('getBillingPackage resolves a known id and trims input', () => {
  assert.equal(getBillingPackage('credits-100').credits, 100);
  assert.equal(getBillingPackage('  plan-pro  ').plan, 'PRO');
  assert.equal(getBillingPackage('plan-pro').billingType, 'SUBSCRIPTION');
  assert.equal(getBillingPackage('credits-100').billingType, 'ONE_TIME');
});

test('getBillingPackage returns null for unknown/empty id', () => {
  assert.equal(getBillingPackage('nope'), null);
  assert.equal(getBillingPackage(''), null);
  assert.equal(getBillingPackage(null), null);
});

test('catalog is frozen (cannot be mutated at runtime)', () => {
  assert.throws(() => { BILLING_PACKAGES['credits-100'].priceTRY = 1; });
});

test('listBillingPackages returns copies, not catalog references', () => {
  const list = listBillingPackages();
  list[0].priceTRY = -1;
  assert.notEqual(getBillingPackage(list[0].id).priceTRY, -1);
});

test('highestPlan never downgrades', () => {
  assert.equal(highestPlan('AGENCY', 'PRO'), 'AGENCY'); // keep higher current
  assert.equal(highestPlan('FREE', 'PRO'), 'PRO'); // upgrade
  assert.equal(highestPlan('PRO', null), 'PRO'); // pure credit pack, no plan
  assert.equal(highestPlan('FREE', 'AGENCY'), 'AGENCY');
});

test('formatTRY produces a 2-decimal string', () => {
  assert.equal(formatTRY(990), '990.00');
  assert.equal(formatTRY('3990'), '3990.00');
});
