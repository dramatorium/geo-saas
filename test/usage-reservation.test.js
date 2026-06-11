import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import {
  consumeUsageReservation,
  getWorkspaceUsage,
  releaseUsageReservation,
  reserveUsage,
  USAGE_OPERATIONS,
} from '../services/billing/usageService.js';

const WS = 'ws-usage';

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'W', plan: 'FREE' }]);
});

test('FREE allows one lifetime manual scan and blocks the second', async () => {
  const reservation = await reserveUsage({ workspaceId: WS, operation: USAGE_OPERATIONS.MANUAL_SCAN });
  assert.ok(reservation);
  assert.equal(reservation.periodKey, 'lifetime');
  await consumeUsageReservation(reservation.id);

  assert.equal(await reserveUsage({ workspaceId: WS, operation: USAGE_OPERATIONS.MANUAL_SCAN }), null);
  const usage = await getWorkspaceUsage(WS);
  assert.equal(usage.manualScans.used, 1);
  assert.equal(usage.manualScans.remaining, 0);
});

test('comparison and manual scans share the same plan allowance', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  const comparison = await reserveUsage({ workspaceId: WS, operation: USAGE_OPERATIONS.COMPARISON });
  await consumeUsageReservation(comparison.id);
  const usage = await getWorkspaceUsage(WS);
  assert.equal(usage.manualScans.used, 1);
  assert.equal(usage.manualScans.remaining, 29);
});

test('released reservation returns allowance and release is idempotent', async () => {
  const reservation = await reserveUsage({ workspaceId: WS, operation: USAGE_OPERATIONS.MANUAL_SCAN });
  const first = await releaseUsageReservation(reservation.id, 'job-failed');
  const replay = await releaseUsageReservation(reservation.id, 'job-failed');
  assert.equal(first.idempotentReplay, false);
  assert.equal(replay.idempotentReplay, true);
  assert.ok(await reserveUsage({ workspaceId: WS, operation: USAGE_OPERATIONS.MANUAL_SCAN }));
});

test('consuming a reservation creates one idempotent usage event', async () => {
  const reservation = await reserveUsage({ workspaceId: WS, operation: USAGE_OPERATIONS.MANUAL_SCAN });
  const first = await consumeUsageReservation(reservation.id);
  const replay = await consumeUsageReservation(reservation.id);
  assert.equal(first.idempotentReplay, false);
  assert.equal(replay.idempotentReplay, true);
  assert.equal(await prisma.usageEvent.count(), 1);
});

test('site quota counts active tenants and pending onboarding reservations', async () => {
  prisma.__seed('tenant', [{ id: 't1', workspaceId: WS, name: 'Site', url: 'https://example.com' }]);
  assert.equal(await reserveUsage({ workspaceId: WS, operation: USAGE_OPERATIONS.ONBOARDING }), null);
});

test('FREE cannot reserve scheduled scans while PRO can', async () => {
  assert.equal(await reserveUsage({ workspaceId: WS, operation: USAGE_OPERATIONS.SCHEDULED_SCAN }), null);
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  assert.ok(await reserveUsage({ workspaceId: WS, operation: USAGE_OPERATIONS.SCHEDULED_SCAN }));
});
