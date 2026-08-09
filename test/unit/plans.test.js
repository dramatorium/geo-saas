/**
 * Billing catalog (config/plans.js) — server-side source of truth for prices,
 * plan limits and ranks. Client values are never trusted, so these must be
 * stable and tamper-resistant.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BILLING_PACKAGES,
  getPlanLimits,
  planAllowsInjector,
  getBillingPackage,
  listBillingPackages,
  formatTRY,
} from '../../config/plans.js';

test('getBillingPackage resolves a known id and trims input', () => {
  assert.equal(getBillingPackage('  yapay-zeka-danismanlik  ').plan, 'PRO');
  assert.equal(getBillingPackage('yapay-zeka-danismanlik').billingType, 'SUBSCRIPTION');
  assert.equal(getBillingPackage('legacy-one-time-package'), null);
});

test('getBillingPackage returns null for unknown/empty id', () => {
  assert.equal(getBillingPackage('nope'), null);
  assert.equal(getBillingPackage(''), null);
  assert.equal(getBillingPackage(null), null);
});

test('catalog is frozen (cannot be mutated at runtime)', () => {
  assert.throws(() => { BILLING_PACKAGES['yapay-zeka-danismanlik'].priceTRY = 1; });
});

test('listBillingPackages returns copies, not catalog references', () => {
  const list = listBillingPackages();
  list[0].priceTRY = -1;
  assert.notEqual(getBillingPackage(list[0].id).priceTRY, -1);
});

test('plan limits match the subscription-only product model', () => {
  assert.deepEqual(getPlanLimits('FREE'), {
    sites: 1,
    manualScans: 1,
    manualScanPeriod: 'LIFETIME',
    scheduledScans: false,
    competitorsPerSite: 0,
    injector: false,
  });
  assert.equal(getPlanLimits('PRO').sites, 3);
  assert.equal(getPlanLimits('PRO').manualScans, 30);
  assert.equal(getPlanLimits('AGENCY').sites, 25);
  assert.equal(getPlanLimits('AGENCY').manualScans, 300);
  assert.equal(planAllowsInjector('FREE'), false);
  assert.equal(planAllowsInjector('PRO'), true);
});

test('formatTRY produces a 2-decimal string', () => {
  assert.equal(formatTRY(990), '990.00');
  assert.equal(formatTRY('3990'), '3990.00');
});
