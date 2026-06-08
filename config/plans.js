/**
 * Server-side billing catalog.
 *
 * Client-supplied prices, credits, or plan values are never trusted. Checkout
 * and provisioning always resolve packageId through this catalog.
 */

export const PLAN_RANK = {
  FREE: 0,
  PRO: 1,
  AGENCY: 2,
};

export const BILLING_PACKAGES = Object.freeze({
  'credits-100': Object.freeze({
    id: 'credits-100',
    name: '100 Kredi Paketi',
    billingType: 'ONE_TIME',
    credits: 100,
    plan: null,
    priceTRY: 990,
  }),
  'credits-500': Object.freeze({
    id: 'credits-500',
    name: '500 Kredi Paketi',
    billingType: 'ONE_TIME',
    credits: 500,
    plan: null,
    priceTRY: 3990,
  }),
  'plan-pro': Object.freeze({
    id: 'plan-pro',
    name: 'PRO Aylık Abonelik',
    billingType: 'SUBSCRIPTION',
    interval: 'MONTHLY',
    credits: 250,
    plan: 'PRO',
    priceTRY: 2990,
  }),
  'plan-agency': Object.freeze({
    id: 'plan-agency',
    name: 'AGENCY Aylık Abonelik',
    billingType: 'SUBSCRIPTION',
    interval: 'MONTHLY',
    credits: 1000,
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

export function highestPlan(currentPlan, grantedPlan) {
  if (!grantedPlan) return currentPlan;
  const currentRank = PLAN_RANK[currentPlan] ?? PLAN_RANK.FREE;
  const grantedRank = PLAN_RANK[grantedPlan] ?? PLAN_RANK.FREE;
  return grantedRank > currentRank ? grantedPlan : currentPlan;
}

export function formatTRY(amount) {
  return Number(amount).toFixed(2);
}

export default { BILLING_PACKAGES, getBillingPackage, listBillingPackages, highestPlan, formatTRY };
