import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { strategicReboost } from '../services/analytics/trendEngine.js';
import { cacheConnection, connection } from '../services/queue/connection.js';

const TENANT_ID = 'tenant-boost-policy';
const NOW = new Date('2026-06-11T00:00:00.000Z');
const daysAgo = (days) => new Date(NOW.getTime() - days * 86_400_000);

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('tenant', [{
    id: TENANT_ID,
    name: 'Politika Testi',
    url: 'https://example.com',
    trackedQueries: ['rize çiçek siparişi'],
  }]);
});

after(() => {
  connection.disconnect();
  cacheConnection.disconnect();
});

test('trend re-boost etkisiz aynı hedef cooldown içindeyken kuyruğa girmez', async () => {
  prisma.__seed('boostRun', [{
    id: 'flat-run',
    tenantId: TENANT_ID,
    source: 'AUTO_REBOOST',
    status: 'DEPLOYED',
    targetQueries: ['rize çiçek siparişi'],
    impact: { verdict: 'flat' },
    createdAt: daysAgo(5),
  }]);
  let enqueued = false;

  const result = await strategicReboost(TENANT_ID, 'content-gap', {}, {
    strategist: async () => ({
      diagnosis: 'Aynı içerik boşluğu',
      suggestedKeywords: ['rize çiçek siparişi'],
      focusTopics: ['çiçek teslimatı'],
      rationale: 'Test',
      targetQueries: ['rize çiçek siparişi'],
      targetPages: [],
    }),
    enqueueBoost: async () => { enqueued = true; },
    now: () => NOW,
  });

  assert.equal(enqueued, false);
  assert.equal(result.skipped, true);
  assert.equal(result.reason, 'previous_ineffective');
  assert.ok(result.cooldownUntil);
  assert.equal(result.suggestRollback, null);
});

test('trend stop-loss kötüleşen boost için rollback uyarısı üretir ve kuyruğu durdurur', async () => {
  prisma.__seed('boostRun', [{
    id: 'worse-run',
    tenantId: TENANT_ID,
    source: 'AUTO_REBOOST',
    status: 'DEPLOYED',
    targetQueries: ['rize çiçek siparişi'],
    impact: { verdict: 'worse' },
    createdAt: daysAgo(8),
  }]);
  let enqueued = false;

  const result = await strategicReboost(TENANT_ID, 'content-gap', {}, {
    strategist: async () => null,
    enqueueBoost: async () => { enqueued = true; },
    now: () => NOW,
  });

  assert.equal(enqueued, false);
  assert.equal(result.skipped, true);
  assert.equal(result.reason, 'previous_worse');
  assert.equal(result.suggestRollback, 'worse-run');
  assert.ok(result.cooldownUntil);
  const logs = await prisma.anomalyLog.findMany({ where: { tenantId: TENANT_ID } });
  assert.equal(logs.some((log) => /worse-run.*rollback/i.test(log.description)), true);
});

test('trend doğrulanmış başarılı stratejiyi benzer sorguya bağlamıyla genişletir', async () => {
  prisma.__seed('boostRun', [{
    id: 'winning-run',
    tenantId: TENANT_ID,
    source: 'AUTO_REBOOST',
    status: 'VERIFIED',
    targetQueries: ['en iyi rize çiçekçi'],
    impact: { verdict: 'improved' },
    context: {
      strategistKeywords: ['aynı gün çiçek'],
      focusTopics: ['kurumsal teslimat'],
    },
    createdAt: daysAgo(10),
  }]);
  let payload = null;

  await strategicReboost(TENANT_ID, 'visibility-gap-widening', {}, {
    strategist: async () => ({
      diagnosis: 'Yeni hedef boşluğu',
      suggestedKeywords: ['hızlı teslimat'],
      focusTopics: ['teslimat süreci'],
      rationale: 'Test',
      targetQueries: ['başka zayıf hedef'],
      targetPages: [],
    }),
    enqueueBoost: async (value) => { payload = value; },
    now: () => NOW,
  });

  assert.ok(payload);
  assert.equal(payload.source, 'AUTO_REBOOST');
  assert.deepEqual(payload.context.targetQueries, ['başka zayıf hedef', 'rize çiçek siparişi']);
  assert.deepEqual(payload.context.strategistKeywords, ['hızlı teslimat', 'aynı gün çiçek']);
  assert.deepEqual(payload.context.focusTopics, ['teslimat süreci', 'kurumsal teslimat']);
  assert.deepEqual(payload.context.expansionSources, [{
    query: 'rize çiçek siparişi',
    basedOnQuery: 'en iyi rize çiçekçi',
    fromRunId: 'winning-run',
  }]);
  assert.equal(payload.context.boostPolicy.reason, 'no_recent_overlap');
  assert.equal(payload.context.boostPolicy.evaluatedAt, NOW.toISOString());
});

test('trend LLM fallback durumunda GSC indexli rotasını kullanır, index dışı rotayı eler', async () => {
  prisma.__seed('tenant', [{
    id: TENANT_ID,
    name: 'Politika Testi',
    url: 'https://example.com',
    trackedQueries: ['rize çiçek siparişi', 'rize kurumsal çiçek'],
  }]);
  prisma.__seed('gscConnection', [{
    id: 'gsc-route',
    tenantId: TENANT_ID,
    lastResult: {
      searchPerformance: {
        targetRoutes: [
          {
            query: 'rize çiçek siparişi',
            targetPage: 'https://example.com/cicek',
            boostEligible: true,
            recommendedAction: 'boost',
          },
          {
            query: 'rize kurumsal çiçek',
            targetPage: 'https://example.com/index-disi',
            boostEligible: false,
            recommendedAction: 'fix_index',
          },
        ],
      },
    },
  }]);
  let payload = null;

  await strategicReboost(TENANT_ID, 'content-gap', {}, {
    strategist: async () => null,
    enqueueBoost: async (value) => { payload = value; },
    now: () => NOW,
  });

  assert.deepEqual(payload.context.targetPages.map((route) => route.targetPage), ['https://example.com/cicek']);
});

test('trend cooldown sonrası önceki etkisiz stratejiyi tekrar kullanmaz', async () => {
  prisma.__seed('boostRun', [{
    id: 'flat-old',
    tenantId: TENANT_ID,
    source: 'AUTO_REBOOST',
    status: 'DEPLOYED',
    targetQueries: ['rize çiçek siparişi'],
    impact: { verdict: 'flat', measuredAt: daysAgo(31).toISOString() },
    context: {
      strategistKeywords: ['aynı gün çiçek', 'eski kelime'],
      focusTopics: ['eski konu'],
    },
    createdAt: daysAgo(60),
  }]);
  let payload = null;

  await strategicReboost(TENANT_ID, 'content-gap', {}, {
    strategist: async () => ({
      diagnosis: 'Yeni varyasyon gerekli',
      suggestedKeywords: ['aynı gün çiçek', 'yeni kelime'],
      focusTopics: ['eski konu', 'yeni konu'],
      rationale: 'Test',
      targetQueries: ['rize çiçek siparişi'],
      targetPages: [],
    }),
    enqueueBoost: async (value) => { payload = value; },
    now: () => NOW,
  });

  assert.deepEqual(payload.context.strategistKeywords, ['yeni kelime']);
  assert.deepEqual(payload.context.focusTopics, ['yeni konu']);
  assert.deepEqual(payload.context.boostPolicy.avoidedKeywords, ['aynı gün çiçek']);
  assert.deepEqual(payload.context.boostPolicy.avoidedFocusTopics, ['eski konu']);
});

test('başarılı strateji geçmişte zaten Boost edilmiş sorguya yeniden genişletilmez', async () => {
  prisma.__seed('tenant', [{
    id: TENANT_ID,
    name: 'Politika Testi',
    url: 'https://example.com',
    trackedQueries: ['rize çiçek siparişi', 'rize kurumsal çiçek'],
  }]);
  prisma.__seed('boostRun', [
    {
      id: 'winning-run',
      tenantId: TENANT_ID,
      source: 'AUTO_REBOOST',
      status: 'VERIFIED',
      targetQueries: ['en iyi rize çiçekçi'],
      impact: { verdict: 'improved' },
      context: { strategistKeywords: ['kazanan kelime'] },
      createdAt: daysAgo(20),
    },
    {
      id: 'already-run',
      tenantId: TENANT_ID,
      source: 'AUTO_REBOOST',
      status: 'DEPLOYED',
      targetQueries: ['rize çiçek siparişi'],
      impact: { verdict: 'improved' },
      createdAt: daysAgo(15),
    },
  ]);
  let payload = null;

  await strategicReboost(TENANT_ID, 'content-gap', {}, {
    strategist: async () => ({
      diagnosis: 'Başka hedef',
      suggestedKeywords: ['yeni'],
      focusTopics: [],
      rationale: 'Test',
      targetQueries: ['başka hedef'],
      targetPages: [],
    }),
    enqueueBoost: async (value) => { payload = value; },
    now: () => NOW,
  });

  assert.equal(payload.context.expandedQueries, undefined);
  assert.deepEqual(payload.context.targetQueries, ['başka hedef']);
});

test('aynı cooldown kararı haftalık anomali kaydını tekrar üretmez', async () => {
  prisma.__seed('boostRun', [{
    id: 'flat-run',
    tenantId: TENANT_ID,
    source: 'AUTO_REBOOST',
    status: 'DEPLOYED',
    targetQueries: ['rize çiçek siparişi'],
    impact: { verdict: 'flat' },
    createdAt: daysAgo(5),
  }]);
  const options = {
    strategist: async () => null,
    enqueueBoost: async () => {
      throw new Error('kuyruğa girmemeli');
    },
    now: () => NOW,
  };

  await strategicReboost(TENANT_ID, 'content-gap', {}, options);
  await strategicReboost(TENANT_ID, 'content-gap', {}, options);

  const logs = await prisma.anomalyLog.findMany({ where: { tenantId: TENANT_ID } });
  assert.equal(logs.filter((log) => /Boost cooldown: flat-run/.test(log.description)).length, 1);
});
