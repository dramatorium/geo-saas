/**
 * Server-side billing catalog.
 *
 * Client-supplied prices, limits, or plan values are never trusted. Checkout
 * and provisioning always resolve packageId through this catalog.
 */

export const PLAN_LIMITS = Object.freeze({
  FREE: Object.freeze({
    sites: 1,
    manualScans: 1,
    manualScanPeriod: 'LIFETIME',
    scheduledScans: false,
    competitorsPerSite: 0,
    injector: false,
  }),
  PRO: Object.freeze({
    sites: 3,
    manualScans: 30,
    manualScanPeriod: 'MONTHLY',
    scheduledScans: true,
    competitorsPerSite: 5,
    injector: true,
  }),
  AGENCY: Object.freeze({
    sites: 25,
    manualScans: 300,
    manualScanPeriod: 'MONTHLY',
    scheduledScans: true,
    competitorsPerSite: 10,
    injector: true,
  }),
});

export const BILLING_PACKAGES = Object.freeze({
  'plan-pro': Object.freeze({
    id: 'plan-pro',
    name: 'PRO Aylık Abonelik',
    billingType: 'SUBSCRIPTION',
    interval: 'MONTHLY',
    plan: 'PRO',
    priceTRY: 2990,
  }),
  'plan-agency': Object.freeze({
    id: 'plan-agency',
    name: 'AGENCY Aylık Abonelik',
    billingType: 'SUBSCRIPTION',
    interval: 'MONTHLY',
    plan: 'AGENCY',
    priceTRY: 9990,
  }),
});

export function getBillingPackage(packageId) {
  return BILLING_PACKAGES[String(packageId || '').trim()] || null;
}

export function listBillingPackages() {
  return Object.values(BILLING_PACKAGES).map((pkg) => ({ ...pkg }));
}

export function getPlanLimits(plan) {
  return PLAN_LIMITS[plan] || PLAN_LIMITS.FREE;
}

export function planAllowsInjector(plan) {
  return getPlanLimits(plan).injector;
}

export function formatTRY(amount) {
  return Number(amount).toFixed(2);
}

export default {
  BILLING_PACKAGES,
  PLAN_LIMITS,
  getBillingPackage,
  listBillingPackages,
  getPlanLimits,
  planAllowsInjector,
  formatTRY,
};
