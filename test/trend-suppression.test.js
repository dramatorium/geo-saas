import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { detectAndAct } from '../services/analytics/trendEngine.js';
import { cacheConnection, connection } from '../services/queue/connection.js';

const TENANT_ID = 'tenant-trend-suppress';

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('tenant', [{
    id: TENANT_ID,
    name: 'Trend Suppress',
    url: 'https://example.com',
    workspaceId: 'ws-trend',
    semanticSimilarityScore: 0.1,
  }]);
  prisma.__seed('citationMetric', [
    { id: 'metric-current', tenantId: TENANT_ID, score: 10, scannedAt: new Date('2026-06-09T11:00:00Z') },
    { id: 'metric-previous', tenantId: TENANT_ID, score: 30, scannedAt: new Date('2026-06-02T11:00:00Z') },
  ]);
  prisma.__seed('competitor', [{
    id: 'competitor-1',
    tenantId: TENANT_ID,
    name: 'Rakip',
    url: 'https://competitor.example',
    status: 'SCANNED',
    baselineScore: 50,
  }]);
  prisma.__seed('benchmarkingResult', [{
    id: 'benchmark-before',
    tenantId: TENANT_ID,
    avgCompetitorScore: 30,
    clientGap: 0,
    createdAt: new Date('2026-06-02T12:00:00Z'),
  }]);
});

after(() => {
  connection.disconnect();
  cacheConnection.disconnect();
});

test('içerik değişikliği Boostu varken trend anomalileri kaydeder ama ikinci asset işi açmaz', async () => {
  const result = await detectAndAct(TENANT_ID, { suppressReboost: true });

  assert.deepEqual(result.anomalies, ['CRITICAL', 'WARNING', 'CONTENT_GAP']);
  assert.equal(await prisma.jobQueueTracker.count(), 0);
  assert.equal(await prisma.anomalyLog.count({ where: { tenantId: TENANT_ID } }), 3);
  const logs = await prisma.anomalyLog.findMany({ where: { tenantId: TENANT_ID } });
  assert.equal(logs.some((log) => /içerik değişikliği Boost’u zaten kuyruğa alındı/.test(log.description)), true);
});
