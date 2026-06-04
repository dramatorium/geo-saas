/**
 * Credit reservation lifecycle (services/billing/creditService.js).
 *
 * Production path: credits are reserved (debited) at enqueue time, consumed on
 * worker success, and refunded on failure — all idempotently. These tests run
 * against the in-memory fake Prisma (see test/helpers/fakePrisma.js).
 */

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import {
  reserveCredits,
  consumeCreditReservation,
  releaseCreditReservation,
  deductCredits,
  addCredits,
} from '../services/billing/creditService.js';

const WS = 'ws_credit';

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'W', plan: 'PRO', credits: 10 }]);
});

async function credits() {
  return (await prisma.workspace.findUnique({ where: { id: WS } })).credits;
}

test('reserve debits credits immediately and records the reservation', async () => {
  const r = await reserveCredits({ workspaceId: WS, amount: 5, operation: 'SCAN', reason: 'scan job' });
  assert.ok(r);
  assert.equal(r.status, 'RESERVED');
  assert.equal(r.amount, 5);
  assert.equal(await credits(), 5);
  const logs = await prisma.creditLog.findMany({ where: { workspaceId: WS } });
  assert.equal(logs[0].amount, -5);
});

test('reserve returns null and does not debit when credits are insufficient', async () => {
  const r = await reserveCredits({ workspaceId: WS, amount: 50, operation: 'ONBOARDING', reason: 'big' });
  assert.equal(r, null);
  assert.equal(await credits(), 10); // untouched
});

test('reserve rejects invalid amounts', async () => {
  assert.equal(await reserveCredits({ workspaceId: WS, amount: 0, operation: 'X' }), null);
  assert.equal(await reserveCredits({ workspaceId: WS, amount: -3, operation: 'X' }), null);
  assert.equal(await reserveCredits({ workspaceId: WS, amount: 2.5, operation: 'X' }), null);
  assert.equal(await credits(), 10);
});

test('consume marks CONSUMED without re-charging, and is idempotent', async () => {
  const r = await reserveCredits({ workspaceId: WS, amount: 4, operation: 'SCAN' });
  const first = await consumeCreditReservation(r.id);
  assert.equal(first.ok, true);
  assert.equal(first.idempotentReplay, false);
  assert.equal(first.reservation.status, 'CONSUMED');

  const replay = await consumeCreditReservation(r.id);
  assert.equal(replay.ok, true);
  assert.equal(replay.idempotentReplay, true);
  assert.equal(await credits(), 6); // still only debited once
});

test('release refunds exactly once and is idempotent', async () => {
  const r = await reserveCredits({ workspaceId: WS, amount: 6, operation: 'SCAN' });
  assert.equal(await credits(), 4);

  const first = await releaseCreditReservation(r.id, 'job-failed');
  assert.equal(first.ok, true);
  assert.equal(first.idempotentReplay, false);
  assert.equal(await credits(), 10); // refunded

  const replay = await releaseCreditReservation(r.id, 'job-failed');
  assert.equal(replay.ok, true);
  assert.equal(replay.idempotentReplay, true);
  assert.equal(await credits(), 10); // not double-refunded
});

test('cannot release after consume (no refund of a used reservation)', async () => {
  const r = await reserveCredits({ workspaceId: WS, amount: 3, operation: 'SCAN' });
  await consumeCreditReservation(r.id);
  const res = await releaseCreditReservation(r.id);
  assert.equal(res.ok, true);
  assert.equal(res.alreadyConsumed, true);
  assert.equal(await credits(), 7); // consumed credits stay spent
});

test('consume/release on unknown id are safe no-ops', async () => {
  assert.deepEqual(await consumeCreditReservation(null), { ok: true, skipped: true });
  assert.deepEqual(await releaseCreditReservation(null), { ok: true, skipped: true });
  const missing = await consumeCreditReservation('does-not-exist');
  assert.equal(missing.ok, false);
  assert.equal(missing.missing, true);
});

test('legacy deductCredits is atomic and refuses to overdraw', async () => {
  assert.equal(await deductCredits(WS, 7, 'legacy'), true);
  assert.equal(await credits(), 3);
  assert.equal(await deductCredits(WS, 7, 'legacy'), false); // insufficient
  assert.equal(await credits(), 3);
});

test('addCredits increments and logs', async () => {
  const ws = await addCredits(WS, 100, 'topup');
  assert.equal(ws.credits, 110);
  const log = (await prisma.creditLog.findMany({ where: { workspaceId: WS } })).find((l) => l.reason === 'topup');
  assert.equal(log.amount, 100);
});
