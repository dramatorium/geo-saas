/**
 * BullMQ kuyruk tanımları + enqueue yardımcıları.
 *
 *  - onboarding-queue        : ham URL -> Tenant + asset üretimi
 *  - citation-scanner-queue  : Tenant -> Gemini atıf taraması -> CitationMetric
 *  - asset-generation-queue  : Tenant -> boostEngine -> AssetCache
 *
 * Her enqueue, bir JobQueueTracker (PENDING) kaydı açar ve trackerId'yi iş
 * verisine ekler; worker yaşam döngüsünü (ACTIVE/COMPLETED/FAILED) günceller.
 */

import crypto from 'node:crypto';
import { Queue } from 'bullmq';
import connection from './connection.js';
import { createTracker, setTrackerStatus } from './jobTracker.js';
import { attachCreditReservation } from '../billing/creditService.js';

export const QUEUE_NAMES = {
  ONBOARDING: 'onboarding-queue',
  CITATION: 'citation-scanner-queue',
  ASSET_GEN: 'asset-generation-queue',
  COMPARISON: 'comparison-queue',
  DLQ: 'dead-letter-queue',
};

/** 429 / ağ hataları için iş-seviyesi exponential backoff. */
export const DEFAULT_JOB_OPTIONS = {
  attempts: 5,
  backoff: { type: 'exponential', delay: 5000 },
  removeOnComplete: { count: 1000 },
  removeOnFail: { count: 5000 },
};

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value instanceof Date) return value.toISOString();
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value).sort().map((key) => [key, stableValue(value[key])])
    );
  }
  return value;
}

export function assetDeduplicationId(data) {
  if (!data?.tenantId) throw new Error('asset queue dedupe: tenantId gerekli.');
  const intent = stableValue({
    tenantId: data.tenantId,
    source: data.source || null,
    variation: Boolean(data.variation),
    context: data.context || null,
  });
  const digest = crypto.createHash('sha256').update(JSON.stringify(intent)).digest('hex').slice(0, 24);
  return `asset-${data.tenantId}-${digest}`;
}

export const onboardingQueue = new Queue(QUEUE_NAMES.ONBOARDING, {
  connection,
  defaultJobOptions: DEFAULT_JOB_OPTIONS,
});
export const citationQueue = new Queue(QUEUE_NAMES.CITATION, {
  connection,
  defaultJobOptions: DEFAULT_JOB_OPTIONS,
});
export const assetQueue = new Queue(QUEUE_NAMES.ASSET_GEN, {
  connection,
  defaultJobOptions: DEFAULT_JOB_OPTIONS,
});
export const comparisonQueue = new Queue(QUEUE_NAMES.COMPARISON, {
  connection,
  defaultJobOptions: DEFAULT_JOB_OPTIONS,
});
// DLQ: tekrar denenmez (attempts:1); circuit breaker buraya park eder.
export const dlqQueue = new Queue(QUEUE_NAMES.DLQ, {
  connection,
  defaultJobOptions: { attempts: 1, removeOnComplete: false, removeOnFail: false },
});

export async function enqueueOnboarding(data) {
  const trackerId = await createTracker('ONBOARDING', data.tenantId || null, {
    workspaceId: data.workspaceId || null,
    context: 'ONBOARDING',
  });
  const job = await onboardingQueue.add('onboard', { ...data, trackerId });
  if (data.creditReservationId) {
    await attachCreditReservation(data.creditReservationId, { jobTrackerId: trackerId, queueJobId: job.id });
  }
  return job;
}

export async function enqueueCitationScan(data) {
  const trackerId = await createTracker('CITATION_SCAN', data.tenantId || null, {
    workspaceId: data.workspaceId || null,
    context: data.firstScan
      ? 'FIRST_SCAN'
      : (data.scheduled
          ? (data.competitorId ? 'SCHEDULED_COMPETITOR_SCAN' : 'SCHEDULED_SCAN')
          : (data.competitorId ? 'COMPETITOR_BASELINE' : 'MANUAL_SCAN')),
  });
  const job = await citationQueue.add('scan', { ...data, trackerId });
  if (data.creditReservationId) {
    await attachCreditReservation(data.creditReservationId, {
      jobTrackerId: trackerId,
      queueJobId: job.id,
      tenantId: data.tenantId,
    });
  }
  return job;
}

export async function enqueueAssetGeneration(data, {
  queue = assetQueue,
  createTrackerFn = createTracker,
  setTrackerStatusFn = setTrackerStatus,
} = {}) {
  const deduplicationId = assetDeduplicationId(data);
  const existingJobId = await queue.getDeduplicationJobId(deduplicationId);
  if (existingJobId) {
    const existingJob = await queue.getJob(existingJobId);
    if (existingJob) return existingJob;
  }

  const trackerId = await createTrackerFn('ASSET_GEN', data.tenantId || null, {
    workspaceId: data.workspaceId || null,
    context: data.context || null,
  });
  const addedJob = await queue.add(
    'generate',
    { ...data, trackerId },
    { deduplication: { id: deduplicationId } }
  );
  const persistedJob = await queue.getJob(addedJob.id);
  if (trackerId && persistedJob?.data?.trackerId !== trackerId) {
    await setTrackerStatusFn(trackerId, 'COMPLETED', {
      errorLog: `Aynı Boost işi zaten kuyrukta (${addedJob.id}); tekrar işlenmedi.`,
    });
  }
  return persistedJob || addedJob;
}

export async function enqueueComparison(data) {
  const trackerId = await createTracker('COMPARISON', data.tenantId || null, {
    workspaceId: data.workspaceId || null,
    context: data.context || null,
  });
  const job = await comparisonQueue.add('compare', { ...data, trackerId });
  if (data.creditReservationId) {
    await attachCreditReservation(data.creditReservationId, {
      jobTrackerId: trackerId,
      queueJobId: job.id,
      tenantId: data.tenantId,
    });
  }
  return job;
}

/** Circuit breaker'ın park ettiği işleri DLQ'ya taşır (tekrar denenmez). */
export async function enqueueDLQ(originQueue, jobData, reason) {
  return dlqQueue.add('parked', {
    originQueue,
    data: jobData,
    reason,
    failedAt: new Date().toISOString(),
  });
}
