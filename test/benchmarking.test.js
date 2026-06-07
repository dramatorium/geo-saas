import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import {
  buildBenchmarkSnapshotData,
  persistCitationMeasurement,
} from '../services/analytics/benchmarking.js';
import { getInsights } from '../controllers/insightsController.js';
import { mockReq, mockRes } from './helpers/http.js';

beforeEach(() => prisma.__reset());

test('successful citation measurement persists one matching benchmark snapshot', async () => {
  prisma.__seed('competitor', [
    { id: 'c1', tenantId: 't1', status: 'SCANNED', baselineScore: 20 },
    { id: 'c2', tenantId: 't1', status: 'SCANNED', baselineScore: 40 },
    { id: 'c3', tenantId: 't1', status: 'SKIPPED', baselineScore: 100 },
  ]);

  const result = await persistCitationMeasurement({
    tenantId: 't1',
    competitorMentions: {},
    selfMentions: { runs: [{ query: 'q', visible: true }] },
    score: 50,
  });

  assert.equal(await prisma.citationMetric.count({ where: { tenantId: 't1' } }), 1);
  assert.equal(await prisma.benchmarkingResult.count({ where: { tenantId: 't1' } }), 1);
  assert.equal(result.benchmark.avgCompetitorScore, 30);
  assert.equal(result.benchmark.clientGap, 20);
});

test('benchmark snapshot calculation ignores unscanned competitors', () => {
  assert.deepEqual(buildBenchmarkSnapshotData('t1', 25, [
    { status: 'SCANNED', baselineScore: 10 },
    { status: 'PENDING', baselineScore: 90 },
    { status: 'SCANNED', baselineScore: null },
  ]), {
    tenantId: 't1',
    avgCompetitorScore: 10,
    clientGap: 15,
  });
});

test('GET insights is read-only and does not create benchmark history', async () => {
  prisma.__seed('tenant', [{
    id: 't1',
    name: 'Test İşletme',
    url: 'https://example.com',
    businessType: 'Organization',
    sameAsLinks: [],
    faqItems: [],
  }]);
  prisma.__seed('citationMetric', [{
    id: 'm1',
    tenantId: 't1',
    score: 50,
    scannedAt: new Date('2026-06-08T00:00:00Z'),
    competitorMentions: {},
    selfMentions: {
      runs: [{ query: 'q', visible: true }],
      totalRuns: 1,
      engines: ['test'],
      byEngine: { test: { label: 'Test', totalRuns: 1, score: 50 } },
      coverage: { expectedRunsPerEngine: 1 },
    },
  }]);
  prisma.__seed('competitor', [{
    id: 'c1',
    tenantId: 't1',
    name: 'Rakip',
    url: 'https://competitor.example',
    status: 'SCANNED',
    baselineScore: 30,
  }]);
  prisma.__seed('benchmarkingResult', [{
    id: 'b1',
    tenantId: 't1',
    avgCompetitorScore: 30,
    clientGap: 20,
    createdAt: new Date('2026-06-08T00:00:01Z'),
  }]);

  await getInsights(mockReq({ params: { tenantId: 't1' } }), mockRes());
  await getInsights(mockReq({ params: { tenantId: 't1' } }), mockRes());

  assert.equal(await prisma.benchmarkingResult.count({ where: { tenantId: 't1' } }), 1);
});
