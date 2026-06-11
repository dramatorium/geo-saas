import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../../services/db/prisma.js';
import {
  dlqJobView,
  cleanReplayPayload,
  listDLQJobs,
  replayDLQJob,
  discardDLQJob,
} from '../../services/queue/dlq.js';
import { assetDeduplicationId, enqueueAssetGeneration, QUEUE_NAMES } from '../../services/queue/index.js';
import { cacheConnection, connection } from '../../services/queue/connection.js';

// dlq/index modülleri üst seviyede paylaşılan ioredis bağlantısını açar; süreç
// temiz kapansın diye kapat (lock/edge-key testlerindeki kalıp).
after(() => {
  connection.disconnect();
  cacheConnection.disconnect();
});

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: 'w1', name: 'Workspace', plan: 'PRO' }]);
});

function fakeJob(id, parked, timestamp = Date.now()) {
  return { id, timestamp, data: parked };
}

function makeFakeQueue(jobs) {
  const map = new Map(jobs.map((j) => [String(j.id), j]));
  for (const j of jobs) {
    j.remove = async () => { map.delete(String(j.id)); j._removed = true; };
  }
  const queue = {
    async getJobs() { return [...map.values()]; },
    async getJob(id) { return map.get(String(id)) || null; },
    async getJobCounts() { return { waiting: map.size }; },
  };
  return { queue, map };
}

function makeEnqueuers() {
  const calls = { onboarding: [], citation: [], asset: [], comparison: [], scheduled: [] };
  const enqueuers = {
    [QUEUE_NAMES.ONBOARDING]: async (d) => { calls.onboarding.push(d); return { id: 'new-onb' }; },
    [QUEUE_NAMES.CITATION]: async (d) => { calls.citation.push(d); return { id: 'new-cit' }; },
    [QUEUE_NAMES.ASSET_GEN]: async (d) => { calls.asset.push(d); return { id: 'new-ast' }; },
    [QUEUE_NAMES.COMPARISON]: async (d) => { calls.comparison.push(d); return { id: 'new-cmp' }; },
  };
  const enqueueScheduledScan = async (args) => { calls.scheduled.push(args); return { id: 'new-sched' }; };
  return { calls, enqueuers, enqueueScheduledScan };
}

const parked = (originQueue, data, reason = 'circuit-tripped') => ({ originQueue, data, reason, failedAt: '2026-06-08T00:00:00.000Z' });

test('asset kuyruğu yalnız aynı tenant ve aynı Boost niyetini tekilleştirir', () => {
  const first = assetDeduplicationId({
    tenantId: 'tenant-a',
    source: 'CONTENT_CHANGE',
    context: { siteContentHash: 'hash-1', changedPages: ['/a'] },
  });
  const reordered = assetDeduplicationId({
    tenantId: 'tenant-a',
    source: 'CONTENT_CHANGE',
    context: { changedPages: ['/a'], siteContentHash: 'hash-1' },
  });
  const changed = assetDeduplicationId({
    tenantId: 'tenant-a',
    source: 'CONTENT_CHANGE',
    context: { siteContentHash: 'hash-2', changedPages: ['/a'] },
  });

  assert.equal(first, reordered);
  assert.notEqual(first, changed);
});

test('asset kuyruğu mevcut tekilleştirilmiş iş için yeni tracker açmaz', async () => {
  let trackerCalls = 0;
  const existing = { id: 'existing-job', data: { trackerId: 'existing-tracker' } };
  const queue = {
    getDeduplicationJobId: async () => existing.id,
    getJob: async () => existing,
    add: async () => { throw new Error('çağrılmamalı'); },
  };

  const job = await enqueueAssetGeneration({ tenantId: 'tenant-a', source: 'ONBOARDING' }, {
    queue,
    createTrackerFn: async () => { trackerCalls += 1; },
  });

  assert.equal(job, existing);
  assert.equal(trackerCalls, 0);
});

test('asset kuyruğu eşzamanlı dedupe yarışında fazla trackerı tamamlar', async () => {
  const statusUpdates = [];
  const existing = { id: 'existing-job', data: { trackerId: 'existing-tracker' } };
  const queue = {
    getDeduplicationJobId: async () => null,
    add: async (_name, data) => ({ id: existing.id, data }),
    getJob: async () => existing,
  };

  const job = await enqueueAssetGeneration({ tenantId: 'tenant-a', source: 'ONBOARDING' }, {
    queue,
    createTrackerFn: async () => 'candidate-tracker',
    setTrackerStatusFn: async (...args) => { statusUpdates.push(args); },
  });

  assert.equal(job, existing);
  assert.equal(statusUpdates.length, 1);
  assert.equal(statusUpdates[0][0], 'candidate-tracker');
  assert.equal(statusUpdates[0][1], 'COMPLETED');
});

test('dlqJobView park edilmiş işi panele uygun görünüme çevirir', () => {
  const view = dlqJobView(fakeJob('j1', parked(QUEUE_NAMES.CITATION, {
    tenantId: 't1', workspaceId: 'w1', competitorId: 'c1', scheduled: true, trackerId: 'tr1',
  }), 1_700_000_000_000));

  assert.equal(view.id, 'j1');
  assert.equal(view.originQueue, QUEUE_NAMES.CITATION);
  assert.equal(view.tenantId, 't1');
  assert.equal(view.workspaceId, 'w1');
  assert.equal(view.competitorId, 'c1');
  assert.equal(view.scheduled, true);
  assert.equal(view.reason, 'circuit-tripped');
  assert.equal(view.parkedAt, new Date(1_700_000_000_000).toISOString());
});

test('cleanReplayPayload eski ve yeni execution alanlarını çıkarır', () => {
  const clean = cleanReplayPayload({
    tenantId: 't1', workspaceId: 'w1', scheduled: true,
    trackerId: 'tr1', creditReservationId: 'legacy', usageReservationId: 'res1', queries: ['x'],
  });
  assert.deepEqual(clean, { tenantId: 't1', workspaceId: 'w1', scheduled: true, queries: ['x'] });
});

test('listDLQJobs en yeni park edileni üstte döndürür', async () => {
  const { queue } = makeFakeQueue([
    fakeJob('old', parked(QUEUE_NAMES.ONBOARDING, { url: 'https://a.com' }), 1000),
    fakeJob('new', parked(QUEUE_NAMES.ONBOARDING, { url: 'https://b.com' }), 9000),
  ]);
  const jobs = await listDLQJobs({ queue });
  assert.equal(jobs.length, 2);
  assert.equal(jobs[0].id, 'new');
  assert.equal(jobs[1].id, 'old');
});

test('replay: manuel atıf taraması temizlenmiş yükle origin kuyruğuna eklenir ve DLQ’dan silinir', async () => {
  const job = fakeJob('j1', parked(QUEUE_NAMES.CITATION, {
    tenantId: 't1', workspaceId: 'w1', trackerId: 'tr-old', usageReservationId: 'res-old', runsPerQuery: 3,
  }));
  const { queue, map } = makeFakeQueue([job]);
  const { calls, enqueuers, enqueueScheduledScan } = makeEnqueuers();

  const result = await replayDLQJob('j1', { queue, enqueuers, enqueueScheduledScan });

  assert.equal(calls.citation.length, 1);
  assert.equal(calls.citation[0].tenantId, 't1');
  assert.equal(calls.citation[0].workspaceId, 'w1');
  assert.equal(calls.citation[0].runsPerQuery, 3);
  assert.ok(calls.citation[0].usageReservationId);
  assert.equal(calls.scheduled.length, 0);
  assert.equal(result.newJobId, 'new-cit');
  assert.equal(map.has('j1'), false, 'başarılı replay sonrası DLQ’dan silinmeli');
});

test('replay: zamanlanmış tarama taze rezervasyon için enqueueScheduledScan’den geçer', async () => {
  const job = fakeJob('j2', parked(QUEUE_NAMES.CITATION, {
    tenantId: 't1', workspaceId: 'w1', competitorId: 'c1', scheduled: true, usageReservationId: 'res-old',
  }));
  const { queue, map } = makeFakeQueue([job]);
  const { calls, enqueuers, enqueueScheduledScan } = makeEnqueuers();

  const result = await replayDLQJob('j2', { queue, enqueuers, enqueueScheduledScan });

  assert.equal(calls.scheduled.length, 1);
  assert.equal(calls.citation.length, 0);
  assert.equal(calls.scheduled[0].tenantId, 't1');
  assert.equal(calls.scheduled[0].workspaceId, 'w1');
  assert.equal(calls.scheduled[0].competitorId, 'c1');
  assert.equal(calls.scheduled[0].enqueueScan, enqueuers[QUEUE_NAMES.CITATION]);
  assert.equal(result.scheduled, true);
  assert.equal(map.has('j2'), false);
});

test('replay: onboarding işi onboarding enqueuer’ına gider', async () => {
  const job = fakeJob('j3', parked(QUEUE_NAMES.ONBOARDING, { url: 'https://x.com', workspaceId: 'w1', trackerId: 'tr' }));
  const { queue } = makeFakeQueue([job]);
  const { calls, enqueuers, enqueueScheduledScan } = makeEnqueuers();

  await replayDLQJob('j3', { queue, enqueuers, enqueueScheduledScan });
  assert.equal(calls.onboarding.length, 1);
  assert.equal(calls.onboarding[0].url, 'https://x.com');
  assert.ok(calls.onboarding[0].usageReservationId);
});

test('replay: zamanlanmış tarama plan koşulu sağlanmıyorsa DLQ işi KORUNUR ve 409 atar', async () => {
  const job = fakeJob('j4', parked(QUEUE_NAMES.CITATION, { tenantId: 't1', workspaceId: 'w1', scheduled: true }));
  const { queue, map } = makeFakeQueue([job]);
  const { enqueuers } = makeEnqueuers();
  const enqueueScheduledScan = async () => null;

  await assert.rejects(
    replayDLQJob('j4', { queue, enqueuers, enqueueScheduledScan }),
    (err) => err.code === 'DLQ_REPLAY_SKIPPED' && err.statusCode === 409
  );
  assert.equal(map.has('j4'), true, 'replay atlanınca iş DLQ’da kalmalı');
});

test('replay: bilinmeyen origin kuyruğu 422 atar ve işi silmez', async () => {
  const job = fakeJob('j5', parked('mystery-queue', { tenantId: 't1' }));
  const { queue, map } = makeFakeQueue([job]);
  const { enqueuers, enqueueScheduledScan } = makeEnqueuers();

  await assert.rejects(
    replayDLQJob('j5', { queue, enqueuers, enqueueScheduledScan }),
    (err) => err.code === 'DLQ_UNKNOWN_ORIGIN' && err.statusCode === 422
  );
  assert.equal(map.has('j5'), true);
});

test('replay: olmayan iş 404 atar', async () => {
  const { queue } = makeFakeQueue([]);
  const { enqueuers, enqueueScheduledScan } = makeEnqueuers();
  await assert.rejects(
    replayDLQJob('nope', { queue, enqueuers, enqueueScheduledScan }),
    (err) => err.code === 'DLQ_JOB_NOT_FOUND' && err.statusCode === 404
  );
});

test('discard: işi siler; olmayan iş 404 atar', async () => {
  const job = fakeJob('j6', parked(QUEUE_NAMES.COMPARISON, { tenantId: 't1' }));
  const { queue, map } = makeFakeQueue([job]);

  const result = await discardDLQJob('j6', { queue });
  assert.equal(result.dlqJobId, 'j6');
  assert.equal(map.has('j6'), false);

  await assert.rejects(
    discardDLQJob('j6', { queue }),
    (err) => err.code === 'DLQ_JOB_NOT_FOUND' && err.statusCode === 404
  );
});
