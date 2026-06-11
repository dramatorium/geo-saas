import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import {
  recordGeneratedBoost,
  rollbackBoostRun,
} from '../services/boost/runService.js';
import { processAssetGeneration } from '../services/queue/processors/assetGenerationProcessor.js';
import { getBoostRun, listBoostRuns } from '../controllers/boostController.js';
import { mockReq, mockRes } from './helpers/http.js';
import { cacheConnection, connection } from '../services/queue/connection.js';

const TENANT_ID = 'tenant-boost';
const noCache = async () => {};
const noLock = async (_tenantId, fn) => fn();

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('tenant', [{
    id: TENANT_ID,
    name: 'Boost İşletme',
    url: 'https://example.com',
    workspaceId: 'ws-1',
    llmsTxtContent: 'eski llms',
  }]);
  prisma.__seed('citationMetric', [{
    id: 'metric-before',
    tenantId: TENANT_ID,
    score: 37,
    scannedAt: new Date('2026-06-09T10:00:00Z'),
    selfMentions: { totalRuns: 1 },
  }, {
    id: 'metric-incomplete',
    tenantId: TENANT_ID,
    score: 0,
    scannedAt: new Date('2026-06-09T11:00:00Z'),
    selfMentions: {
      engines: ['gemini'],
      byEngine: { gemini: { totalRuns: 0, score: 0, error: '429' } },
      coverage: { expectedRunsPerEngine: 1 },
    },
  }]);
  prisma.__seed('assetCache', [
    { id: 'asset-json', tenantId: TENANT_ID, assetType: 'JSON_LD', content: 'eski json', version: 2 },
    { id: 'asset-llms', tenantId: TENANT_ID, assetType: 'LLMS_TXT', content: 'eski llms', version: 4 },
  ]);
});

after(() => {
  connection.disconnect();
  cacheConnection.disconnect();
});

test('asset değişikliği önce/sonra snapshot ve son tam başlangıç skoru ile BoostRun oluşturur', async () => {
  const run = await recordGeneratedBoost({
    tenantId: TENANT_ID,
    assets: { JSON_LD: 'yeni json', LLMS_TXT: 'yeni llms' },
    source: 'AUTO_REBOOST',
    reason: 'content-gap',
    context: { diagnosis: 'İçerik boşluğu' },
    targetQueries: ['rize çiçekçi'],
    focusTopics: ['aynı gün teslimat'],
    semanticLlmsTxt: 'yeni llms',
  }, { invalidate: noCache });

  assert.equal(run.status, 'GENERATED');
  assert.equal(run.source, 'AUTO_REBOOST');
  assert.equal(run.baselineScore, 37);
  assert.deepEqual(run.targetQueries, ['rize çiçekçi']);
  assert.equal(run.beforeAssets.find((asset) => asset.assetType === 'JSON_LD').content, 'eski json');
  assert.equal(run.afterAssets.find((asset) => asset.assetType === 'JSON_LD').content, 'yeni json');

  const assets = await prisma.assetCache.findMany({ where: { tenantId: TENANT_ID } });
  assert.equal(assets.find((asset) => asset.assetType === 'JSON_LD').version, 3);
  assert.equal(assets.find((asset) => asset.assetType === 'LLMS_TXT').version, 5);
  assert.equal((await prisma.tenant.findUnique({ where: { id: TENANT_ID } })).llmsTxtContent, 'yeni llms');
});

test('asset üretimi tenant bazlı Boost kilidinden geçer', async () => {
  let lockedTenantId = null;
  const result = await processAssetGeneration({ data: { tenantId: TENANT_ID } }, {
    tenantLock: async (tenantId, fn) => {
      lockedTenantId = tenantId;
      assert.equal(typeof fn, 'function');
      return { locked: true };
    },
  });

  assert.equal(lockedTenantId, TENANT_ID);
  assert.deepEqual(result, { locked: true });
});

test('rollback seçilen BoostRun öncesi snapshotı geri yükler ve ayrı geçmiş kaydı oluşturur', async () => {
  const generated = await recordGeneratedBoost({
    tenantId: TENANT_ID,
    assets: { JSON_LD: 'yeni json', LLMS_TXT: 'yeni llms' },
    source: 'AUTO_REBOOST',
    reason: 'visibility-gap-widening',
    semanticLlmsTxt: 'yeni llms',
  }, { invalidate: noCache });

  const rollback = await rollbackBoostRun(TENANT_ID, generated.id, { invalidate: noCache, lock: noLock });
  assert.equal(rollback.status, 'ROLLED_BACK');
  assert.equal(rollback.source, 'ROLLBACK');
  assert.equal(rollback.rolledBackFromId, generated.id);
  const original = await prisma.boostRun.findUnique({ where: { id: generated.id } });
  assert.equal(original.status, 'ROLLED_BACK');
  assert.match(original.verifyNote, /yeniden ölçülmez/);

  const assets = await prisma.assetCache.findMany({ where: { tenantId: TENANT_ID } });
  assert.equal(assets.find((asset) => asset.assetType === 'JSON_LD').content, 'eski json');
  assert.equal(assets.find((asset) => asset.assetType === 'LLMS_TXT').content, 'eski llms');
  assert.equal((await prisma.tenant.findUnique({ where: { id: TENANT_ID } })).llmsTxtContent, 'eski llms');
  assert.equal(await prisma.boostRun.count({ where: { tenantId: TENANT_ID } }), 2);
  await assert.rejects(
    () => rollbackBoostRun(TENANT_ID, generated.id, { invalidate: noCache, lock: noLock }),
    (err) => err.statusCode === 409 && /zaten geri alındı/.test(err.message),
  );
});

test('BoostRun liste yanıtı içeriği gizler; detay yanıtı snapshot içeriğini döndürür', async () => {
  const run = await recordGeneratedBoost({
    tenantId: TENANT_ID,
    assets: { JSON_LD: 'yeni json', LLMS_TXT: 'yeni llms' },
    source: 'ONBOARDING',
    context: {
      targetPages: [{ query: 'rize çiçekçi', targetPage: 'https://example.com/hizmetler', matchType: 'exact', impressions: 80 }],
      expandedQueries: ['rize kurumsal çiçek'],
      boostPolicy: {
        reason: 'cooldown_elapsed',
        evaluatedAt: '2026-06-11T00:00:00.000Z',
        matchedRunId: 'old-flat',
        avoidedKeywords: ['etkisiz kelime'],
      },
    },
    semanticLlmsTxt: 'yeni llms',
  }, { invalidate: noCache });

  const listRes = mockRes();
  await listBoostRuns(mockReq({ params: { id: TENANT_ID }, query: {} }), listRes);
  assert.equal(listRes.body.count, 1);
  assert.equal(listRes.body.boostRuns[0].afterAssets[0].content, undefined);
  assert.equal(typeof listRes.body.boostRuns[0].afterAssets[0].bytes, 'number');
  assert.deepEqual(listRes.body.boostRuns[0].targetPages, [{
    query: 'rize çiçekçi',
    targetPage: 'https://example.com/hizmetler',
    matchType: 'exact',
  }]);
  assert.deepEqual(listRes.body.boostRuns[0].boostPolicy, {
    reason: 'cooldown_elapsed',
    evaluatedAt: '2026-06-11T00:00:00.000Z',
    matchedRunId: 'old-flat',
    avoidedKeywords: ['etkisiz kelime'],
    avoidedFocusTopics: [],
    expandedQueries: ['rize kurumsal çiçek'],
  });

  const detailRes = mockRes();
  await getBoostRun(mockReq({ params: { id: TENANT_ID, runId: run.id } }), detailRes);
  assert.equal(detailRes.body.boostRun.afterAssets.find((asset) => asset.assetType === 'JSON_LD').content, 'yeni json');
});

test('başka tenantın BoostRun kaydı okunamaz veya geri alınamaz', async () => {
  const run = await recordGeneratedBoost({
    tenantId: TENANT_ID,
    assets: { JSON_LD: 'yeni json', LLMS_TXT: 'yeni llms' },
  }, { invalidate: noCache });

  await assert.rejects(
    () => getBoostRun(mockReq({ params: { id: 'other', runId: run.id } }), mockRes()),
    (err) => err.statusCode === 404,
  );
  await assert.rejects(
    () => rollbackBoostRun('other', run.id, { invalidate: noCache, lock: noLock }),
    (err) => err.statusCode === 404,
  );
});
