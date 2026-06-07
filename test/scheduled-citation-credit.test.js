import { afterEach, beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import axios from 'axios';
import prisma from '../services/db/prisma.js';
import { enqueueScheduledCitationScan } from '../services/scheduler/scheduledCitationScan.js';
import { processCitationScan } from '../services/queue/processors/citationScannerProcessor.js';

const WORKSPACE_ID = 'ws-scheduled';
const TENANT_ID = 'tenant-scheduled';

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WORKSPACE_ID, name: 'Scheduled', plan: 'PRO', credits: 3 }]);
  prisma.__seed('tenant', [{
    id: TENANT_ID,
    name: 'Scheduled Tenant',
    url: 'https://example.com',
    workspaceId: WORKSPACE_ID,
    businessType: 'Organization',
    industryKeywords: ['danışmanlık'],
    trackedQueries: [],
  }]);
});

afterEach(() => {
  mock.restoreAll();
});

async function workspaceCredits() {
  return (await prisma.workspace.findUnique({ where: { id: WORKSPACE_ID } })).credits;
}

test('scheduled scan reserves credit before enqueue and passes reservation to the job', async () => {
  let enqueued = null;
  const job = await enqueueScheduledCitationScan({
    tenantId: TENANT_ID,
    workspaceId: WORKSPACE_ID,
    competitorId: 'competitor-1',
    enqueueScan: async (data) => {
      enqueued = data;
      return { id: 'job-1', data };
    },
  });

  assert.equal(job.id, 'job-1');
  assert.equal(await workspaceCredits(), 2);
  assert.equal(enqueued.scheduled, true);
  assert.equal(enqueued.competitorId, 'competitor-1');
  assert.ok(enqueued.creditReservationId);
  const reservation = await prisma.creditReservation.findUnique({ where: { id: enqueued.creditReservationId } });
  assert.equal(reservation.status, 'RESERVED');
  assert.equal(reservation.operation, 'SCHEDULED_CITATION_SCAN');
});

test('scheduled scan is not enqueued without sufficient credits', async () => {
  await prisma.workspace.update({ where: { id: WORKSPACE_ID }, data: { credits: 0 } });
  let enqueueCalls = 0;

  const job = await enqueueScheduledCitationScan({
    tenantId: TENANT_ID,
    workspaceId: WORKSPACE_ID,
    enqueueScan: async () => {
      enqueueCalls += 1;
      return { id: 'should-not-exist' };
    },
  });

  assert.equal(job, null);
  assert.equal(enqueueCalls, 0);
  assert.equal(await workspaceCredits(), 0);
  assert.equal(await prisma.creditReservation.count(), 0);
});

test('scheduled scan is not enqueued for a tenant without a workspace', async () => {
  let enqueueCalls = 0;
  const job = await enqueueScheduledCitationScan({
    tenantId: TENANT_ID,
    workspaceId: null,
    enqueueScan: async () => {
      enqueueCalls += 1;
      return { id: 'should-not-exist' };
    },
  });

  assert.equal(job, null);
  assert.equal(enqueueCalls, 0);
  assert.equal(await workspaceCredits(), 3);
  assert.equal(await prisma.creditReservation.count(), 0);
});

test('scheduled scan refunds its reservation when enqueue fails', async () => {
  await assert.rejects(
    enqueueScheduledCitationScan({
      tenantId: TENANT_ID,
      workspaceId: WORKSPACE_ID,
      enqueueScan: async () => {
        throw new Error('redis unavailable');
      },
    }),
    /redis unavailable/
  );

  assert.equal(await workspaceCredits(), 3);
  const reservations = await prisma.creditReservation.findMany();
  assert.equal(reservations.length, 1);
  assert.equal(reservations[0].status, 'RELEASED');
});

test('scheduled scan without a reservation is rejected before provider access', async () => {
  prisma.__seed('competitor', [{
    id: 'competitor-1',
    tenantId: TENANT_ID,
    name: 'Competitor',
    url: 'http://8.8.8.8',
    status: 'PENDING',
  }]);
  let providerCalls = 0;
  mock.method(axios, 'get', async () => {
    providerCalls += 1;
    return { status: 403, data: '' };
  });

  await assert.rejects(
    processCitationScan({
      data: { tenantId: TENANT_ID, competitorId: 'competitor-1', scheduled: true },
    }),
    /kredi rezervasyonu olmadan/
  );
  assert.equal(providerCalls, 0);
});

test('successful scheduled competitor scan consumes its reservation', async () => {
  prisma.__seed('competitor', [{
    id: 'competitor-1',
    tenantId: TENANT_ID,
    name: 'Unavailable Competitor',
    url: 'http://8.8.8.8',
    status: 'PENDING',
  }]);
  mock.method(axios, 'get', async () => ({ status: 403, data: '' }));

  const job = await enqueueScheduledCitationScan({
    tenantId: TENANT_ID,
    workspaceId: WORKSPACE_ID,
    competitorId: 'competitor-1',
    enqueueScan: async (data) => ({ id: 'job-competitor', data }),
  });
  const result = await processCitationScan(job);

  assert.equal(result.skipped, true);
  assert.equal(await workspaceCredits(), 2);
  const reservation = await prisma.creditReservation.findUnique({
    where: { id: job.data.creditReservationId },
  });
  assert.equal(reservation.status, 'CONSUMED');
});
