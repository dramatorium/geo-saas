import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { enqueueScheduledCitationScan } from '../services/scheduler/scheduledCitationScan.js';

const WORKSPACE_ID = 'ws-scheduled';
const TENANT_ID = 'tenant-scheduled';

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WORKSPACE_ID, name: 'Scheduled', plan: 'PRO' }]);
  prisma.__seed('tenant', [{ id: TENANT_ID, name: 'Tenant', url: 'https://example.com', workspaceId: WORKSPACE_ID }]);
});

test('paid plan reserves scheduled usage before enqueue', async () => {
  let enqueued;
  const job = await enqueueScheduledCitationScan({
    tenantId: TENANT_ID,
    workspaceId: WORKSPACE_ID,
    competitorId: 'competitor-1',
    enqueueScan: async (data) => { enqueued = data; return { id: 'job-1', data }; },
  });
  assert.equal(job.id, 'job-1');
  assert.equal(enqueued.scheduled, true);
  assert.ok(enqueued.usageReservationId);
  const reservation = await prisma.usageReservation.findUnique({ where: { id: enqueued.usageReservationId } });
  assert.equal(reservation.operation, 'SCHEDULED_SCAN');
  assert.equal(reservation.status, 'RESERVED');
});

test('FREE plan cannot enqueue scheduled scans', async () => {
  await prisma.workspace.update({ where: { id: WORKSPACE_ID }, data: { plan: 'FREE' } });
  let calls = 0;
  const job = await enqueueScheduledCitationScan({
    tenantId: TENANT_ID,
    workspaceId: WORKSPACE_ID,
    enqueueScan: async () => { calls += 1; return { id: 'nope' }; },
  });
  assert.equal(job, null);
  assert.equal(calls, 0);
  assert.equal(await prisma.usageReservation.count(), 0);
});

test('enqueue failure releases scheduled usage reservation', async () => {
  await assert.rejects(
    enqueueScheduledCitationScan({
      tenantId: TENANT_ID,
      workspaceId: WORKSPACE_ID,
      enqueueScan: async () => { throw new Error('redis unavailable'); },
    }),
    /redis unavailable/
  );
  const reservations = await prisma.usageReservation.findMany();
  assert.equal(reservations.length, 1);
  assert.equal(reservations[0].status, 'RELEASED');
});
