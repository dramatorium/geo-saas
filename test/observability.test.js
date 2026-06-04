/**
 * Observability (#9): alert gating/cooldown + financial anomaly detection.
 *
 * No webhook/Sentry is configured in the test env, so sendAlert only logs and
 * the dispatch result flags (gated/suppressed/delivered) are what we assert.
 * detectFinancialAnomalies is pure and tested directly; runFinancialAnomalyScan
 * is exercised against the in-memory fake Prisma.
 */

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { sendAlert, meetsMinLevel, cooldownPassed, _resetCooldowns } from '../services/observability/alerts.js';
import { detectFinancialAnomalies, runFinancialAnomalyScan } from '../services/observability/anomalyMonitor.js';

const catalog = { 'credits-100': { credits: 100 }, 'plan-pro': { credits: 250 } };

beforeEach(() => {
  prisma.__reset();
  _resetCooldowns();
});

// ───────────── alert gating / cooldown ─────────────

test('meetsMinLevel gates below ALERT_MIN_LEVEL (default warn)', () => {
  assert.equal(meetsMinLevel('info'), false);
  assert.equal(meetsMinLevel('warn'), true);
  assert.equal(meetsMinLevel('error'), true);
  assert.equal(meetsMinLevel('critical'), true);
});

test('info-level alert is logged but gated from dispatch', async () => {
  const r = await sendAlert({ level: 'info', key: 'k-info', title: 'fyi' });
  assert.equal(r.logged, true);
  assert.equal(r.gated, true);
  assert.equal(r.delivered, false);
});

test('same key within cooldown is suppressed; a different key is not', async () => {
  const first = await sendAlert({ level: 'warn', key: 'dup', title: 'first' });
  assert.equal(first.gated, false);
  assert.equal(first.suppressed, false);

  const second = await sendAlert({ level: 'warn', key: 'dup', title: 'second' });
  assert.equal(second.suppressed, true);

  const other = await sendAlert({ level: 'warn', key: 'other', title: 'other' });
  assert.equal(other.suppressed, false);
});

test('cooldownPassed clears after the window elapses', async () => {
  await sendAlert({ level: 'warn', key: 'cd', title: 'x' });
  assert.equal(cooldownPassed('cd'), false);
  // 901s later (default cooldown 900s) it can fire again.
  assert.equal(cooldownPassed('cd', Date.now() + 901 * 1000), true);
});

// ───────────── financial anomaly detection (pure) ─────────────

test('detects negative workspace credits as critical', () => {
  const a = detectFinancialAnomalies({ negativeWorkspaces: [{ id: 'ws1', credits: -5 }], thresholds: { failedPayment: 5 }, catalog });
  assert.equal(a.length, 1);
  assert.equal(a[0].code, 'NEGATIVE_CREDITS');
  assert.equal(a[0].level, 'critical');
});

test('detects credit grant that does not match the catalog (tamper/bug)', () => {
  const a = detectFinancialAnomalies({
    recentPayments: [
      { id: 'p1', status: 'PAID', packageId: 'credits-100', creditsGranted: 999 }, // mismatch
      { id: 'p2', status: 'PAID', packageId: 'plan-pro', creditsGranted: 250 }, // correct
    ],
    thresholds: { failedPayment: 5 },
    catalog,
  });
  const mismatch = a.filter((x) => x.code === 'CREDIT_GRANT_MISMATCH');
  assert.equal(mismatch.length, 1);
  assert.equal(mismatch[0].context.paymentId, 'p1');
});

test('detects a failed-payment spike at/above the threshold', () => {
  const recentPayments = Array.from({ length: 4 }, (_, i) => ({ id: `f${i}`, status: 'FAILED', packageId: 'credits-100' }));
  const a = detectFinancialAnomalies({ recentPayments, thresholds: { failedPayment: 3 }, catalog });
  assert.ok(a.some((x) => x.code === 'FAILED_PAYMENT_SPIKE' && x.context.failedCount === 4));
});

test('detects stuck RESERVED reservations', () => {
  const a = detectFinancialAnomalies({ stuckReservations: [{ id: 'r1' }, { id: 'r2' }], thresholds: { failedPayment: 5 }, catalog });
  assert.ok(a.some((x) => x.code === 'STUCK_RESERVATIONS' && x.context.count === 2));
});

test('clean financials produce no anomalies', () => {
  const a = detectFinancialAnomalies({
    negativeWorkspaces: [],
    recentPayments: [{ id: 'p', status: 'PAID', packageId: 'credits-100', creditsGranted: 100 }],
    stuckReservations: [],
    thresholds: { failedPayment: 5 },
    catalog,
  });
  assert.deepEqual(a, []);
});

// ───────────── scan wrapper against fake Prisma ─────────────

test('runFinancialAnomalyScan surfaces a seeded negative-credit workspace', async () => {
  prisma.__seed('workspace', [{ id: 'wsneg', name: 'Bad', plan: 'FREE', credits: -3 }]);
  const anomalies = await runFinancialAnomalyScan();
  assert.ok(anomalies.some((a) => a.code === 'NEGATIVE_CREDITS' && a.context.workspaceId === 'wsneg'));
});
