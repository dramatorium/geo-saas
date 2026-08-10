import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import {
  approveContentDraft,
  autoGenerateContentDrafts,
  generateTenantContentDrafts,
} from '../services/content/contentDrafts.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  edgeContentDraftPublishedHandler,
  edgeContentDraftsHandler,
} from '../controllers/edgeController.js';
import { createEdgeApiKey } from '../services/edgeApiKeys.js';
import { cacheConnection, connection } from '../services/queue/connection.js';
import { mockReq, mockRes } from './helpers/http.js';

const TENANT_ID = 'content_tenant';
const completeMetric = {
  id: 'metric_complete',
  tenantId: TENANT_ID,
  score: 25,
  scannedAt: new Date('2026-06-10T08:00:00Z'),
  competitorMentions: {},
  selfMentions: {
    runs: [
      { query: 'rize kurumsal çiçek', visible: false, mentioned: false, cited: false },
      { query: 'rize kurumsal çiçek', visible: false, mentioned: false, cited: false },
      { query: 'rize günlük çiçek', visible: true, mentioned: true, cited: false },
      { query: 'rize günlük çiçek', visible: true, mentioned: true, cited: false },
    ],
    totalRuns: 4,
    engines: ['test'],
    byEngine: { test: { label: 'Test', totalRuns: 4, score: 25 } },
    coverage: { expectedRunsPerEngine: 4 },
  },
};

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: 'content_ws', name: 'Content', plan: 'PRO' }]);
  prisma.__seed('tenant', [{
    id: TENANT_ID,
    name: 'Rize Çiçek',
    url: 'https://example.com/',
    businessType: 'Florist',
    workspaceId: 'content_ws',
  }]);
  prisma.__seed('citationMetric', [completeMetric]);
  prisma.__seed('gscConnection', [{
    id: 'gsc_1',
    tenantId: TENANT_ID,
    lastResult: {
      searchPerformance: {
        targetRoutes: [{
          query: 'rize kurumsal çiçek',
          targetPage: 'https://example.com/kurumsal',
        }],
      },
    },
  }]);
});

after(() => {
  connection.disconnect();
  cacheConnection.disconnect();
});

test('grounded taslak yalnız başarısız sorgudan üretilir, GSC rotasını korur ve eski açık taslağı arşivler', async () => {
  prisma.__seed('contentDraft', [{
    id: 'old_draft',
    tenantId: TENANT_ID,
    status: 'DRAFT',
    targetQuery: 'eski',
    title: 'Eski',
    h2: 'Eski',
    shortAnswer: 'Eski',
    faqItems: [],
    contentHtml: '<p>Eski</p>',
    createdAt: new Date('2026-06-09T00:00:00Z'),
  }]);
  let prompt = '';
  const drafts = await generateTenantContentDrafts(TENANT_ID, {
    extractFn: async (url, options) => {
      assert.equal(url, 'https://example.com/');
      assert.deepEqual(options.priorityPages, ['https://example.com/kurumsal']);
      return {
        text: 'SAYFA: https://example.com/kurumsal\nKurumsal çiçek teslimatı sunulur.',
        documents: [{ url: 'https://example.com/kurumsal', title: 'Kurumsal Çiçekler' }],
      };
    },
    generateFn: async (value) => {
      prompt = value;
      return {
        provider: 'test-provider',
        answer: JSON.stringify({
          drafts: [{
            targetQuery: 'rize kurumsal çiçek',
            targetPage: 'https://evil.example.net/uydurma',
            title: 'Rize Kurumsal Çiçek',
            h2: 'Rize’de kurumsal çiçek hizmeti',
            shortAnswer: '<script>uydurma()</script> Kurumsal çiçek teslimatı sunulur.',
            serviceScope: 'Kurumsal çiçek teslimatı.',
            faqs: [{ question: 'Kurumsal teslimat var mı?', answer: 'Evet, kurumsal çiçek teslimatı sunulur.' }],
          }],
        }),
      };
    },
  });

  assert.equal(drafts.length, 1);
  assert.equal(drafts[0].targetQuery, 'rize kurumsal çiçek');
  assert.equal(drafts[0].targetPage, 'https://example.com/kurumsal');
  assert.match(drafts[0].contentHtml, /&lt;script&gt;uydurma\(\)&lt;\/script&gt;/);
  assert.doesNotMatch(drafts[0].contentHtml, /<script>/);
  assert.match(prompt, /Kurumsal çiçek teslimatı sunulur/);
  assert.doesNotMatch(prompt, /rize günlük çiçek/);
  assert.equal((await prisma.contentDraft.findUnique({ where: { id: 'old_draft' } })).status, 'ARCHIVED');
  assert.equal(drafts[0].evidence.provider, 'test-provider');
});

test('manuel üretim onaylı WordPress yayın kuyruğunu korur ve aynı sorguyu tekrar üretmez', async () => {
  prisma.__seed('contentDraft', [{
    id: 'approved_draft',
    tenantId: TENANT_ID,
    status: 'APPROVED',
    targetQuery: 'rize kurumsal çiçek',
    title: 'Onaylı',
    h2: 'Onaylı',
    shortAnswer: 'Onaylı',
    faqItems: [],
    contentHtml: '<p>Onaylı</p>',
  }]);
  let generated = false;

  await assert.rejects(
    () => generateTenantContentDrafts(TENANT_ID, {
      extractFn: async () => {
        throw new Error('website taranmamalı');
      },
      generateFn: async () => {
        generated = true;
        return { answer: '{}' };
      },
    }),
    (err) => err.statusCode === 409 && /onaylı taslaklar/.test(err.message),
  );

  assert.equal(generated, false);
  assert.equal((await prisma.contentDraft.findUnique({ where: { id: 'approved_draft' } })).status, 'APPROVED');
});

test('grounded taslak index dışı GSC rotasını kullanmaz', async () => {
  await prisma.gscConnection.update({
    where: { tenantId: TENANT_ID },
    data: { lastResult: {
      searchPerformance: {
        targetRoutes: [{
          query: 'rize kurumsal çiçek',
          targetPage: 'https://example.com/index-disi',
          boostEligible: false,
          recommendedAction: 'fix_index',
        }],
      },
    } },
  });
  let priorityPages;
  const drafts = await generateTenantContentDrafts(TENANT_ID, {
    extractFn: async (_url, options) => {
      priorityPages = options.priorityPages;
      return { text: 'Ana sayfadaki gerçek kurumsal çiçek hizmeti bilgisi.' };
    },
    generateFn: async () => ({
      provider: 'test',
      answer: JSON.stringify({
        drafts: [{
          targetQuery: 'rize kurumsal çiçek',
          targetPage: 'https://example.com/index-disi',
          h2: 'Kurumsal çiçek',
          shortAnswer: 'Gerçek hizmet bilgisi.',
          serviceScope: 'Kurumsal çiçek.',
          faqs: [],
        }],
      }),
    }),
  });

  assert.deepEqual(priorityPages, ['https://example.com/']);
  assert.equal(drafts[0].targetPage, 'https://example.com/');
});

test('edge API yalnız onaylı taslağı WordPress’e açar ve yayın durumunu kaydeder', async () => {
  const base = {
    tenantId: TENANT_ID,
    targetQuery: 'rize kurumsal çiçek',
    targetPage: 'https://example.com/kurumsal',
    title: 'Kurumsal Çiçek',
    h2: 'Kurumsal çiçek',
    shortAnswer: 'Gerçek cevap',
    serviceScope: 'Gerçek kapsam',
    faqItems: [],
    contentHtml: '<h2>Kurumsal çiçek</h2>',
    evidence: { pages: [{ url: 'https://example.com/kurumsal' }] },
  };
  prisma.__seed('contentDraft', [
    { id: 'draft_open', status: 'DRAFT', ...base },
    { id: 'draft_approved', status: 'APPROVED', approvedAt: new Date(), ...base },
  ]);
  const { rawKey } = await createEdgeApiKey(TENANT_ID, 'WordPress');

  const listRes = mockRes();
  await edgeContentDraftsHandler(mockReq({
    params: { tenantId: TENANT_ID },
    headers: { 'x-edge-key': rawKey },
    method: 'GET',
  }), listRes);
  assert.deepEqual(listRes.body.drafts.map((draft) => draft.id), ['draft_approved']);
  assert.equal(listRes.body.drafts[0].contentHtml, '<h2>Kurumsal çiçek</h2>');

  const publishRes = mockRes();
  await edgeContentDraftPublishedHandler(mockReq({
    params: { tenantId: TENANT_ID, draftId: 'draft_approved' },
    headers: { 'x-edge-key': rawKey },
    body: { wpPostId: 42, wpUrl: 'https://example.com/kurumsal-cicek' },
  }), publishRes);
  assert.equal(publishRes.body.draft.status, 'PUBLISHED');
  assert.equal(publishRes.body.draft.wpPostId, 42);

  const repeatedPublish = mockRes();
  await edgeContentDraftPublishedHandler(mockReq({
    params: { tenantId: TENANT_ID, draftId: 'draft_approved' },
    headers: { 'x-edge-key': rawKey },
    body: { wpPostId: 42, wpUrl: 'https://example.com/kurumsal-cicek-yeni-url' },
  }), repeatedPublish);
  assert.equal(repeatedPublish.body.draft.wpUrl, 'https://example.com/kurumsal-cicek-yeni-url');

  await assert.rejects(
    () => edgeContentDraftPublishedHandler(mockReq({
      params: { tenantId: TENANT_ID, draftId: 'draft_approved' },
      headers: { 'x-edge-key': rawKey },
      body: { wpPostId: 99, wpUrl: 'https://example.com/baska-post' },
    }), mockRes()),
    (err) => err.statusCode === 409 && /farklı bir WordPress postu/.test(err.message),
  );

  const afterPublish = mockRes();
  await edgeContentDraftsHandler(mockReq({
    params: { tenantId: TENANT_ID },
    headers: { 'x-edge-key': rawKey },
    method: 'GET',
  }), afterPublish);
  assert.deepEqual(afterPublish.body.drafts, []);
});

test('yayın callback’i tenant dışı WordPress URL’sini reddeder', async () => {
  prisma.__seed('contentDraft', [{
    id: 'draft_approved',
    tenantId: TENANT_ID,
    status: 'APPROVED',
    targetQuery: 'q',
    title: 't',
    h2: 'h',
    shortAnswer: 'a',
    faqItems: [],
    contentHtml: '<p>a</p>',
  }]);
  const { rawKey } = await createEdgeApiKey(TENANT_ID, 'WordPress');

  await assert.rejects(
    () => edgeContentDraftPublishedHandler(mockReq({
      params: { tenantId: TENANT_ID, draftId: 'draft_approved' },
      headers: { 'x-edge-key': rawKey },
      body: { wpPostId: 42, wpUrl: 'https://evil.example.net/post' },
    }), mockRes()),
    (err) => err.statusCode === 400 && /tenant websitesiyle eşleşmiyor/.test(err.message),
  );
  assert.equal((await prisma.contentDraft.findUnique({ where: { id: 'draft_approved' } })).status, 'APPROVED');
});

test('autopilot üretim onay bekleyen kuyruğu ezmez', async () => {
  prisma.__seed('contentDraft', [{
    id: 'pending_draft',
    tenantId: TENANT_ID,
    status: 'APPROVED',
    targetQuery: 'q',
    title: 't',
    h2: 'h',
    shortAnswer: 'a',
    faqItems: [],
    contentHtml: '<p>a</p>',
  }]);
  let called = false;
  const result = await autoGenerateContentDrafts(TENANT_ID, {
    generateFn: async () => {
      called = true;
      return [];
    },
  });
  assert.equal(called, false);
  assert.equal(result.generated, 0);
  assert.match(result.skipped, /onay bekliyor/);
  assert.equal((await prisma.contentDraft.findUnique({ where: { id: 'pending_draft' } })).status, 'APPROVED');
});

test('autopilot kuyruk boşken üretir; yayınlanmış/arşivli taslaklar engellemez', async () => {
  prisma.__seed('contentDraft', [{
    id: 'published_draft',
    tenantId: TENANT_ID,
    status: 'PUBLISHED',
    targetQuery: 'q',
    title: 't',
    h2: 'h',
    shortAnswer: 'a',
    faqItems: [],
    contentHtml: '<p>a</p>',
  }]);
  const result = await autoGenerateContentDrafts(TENANT_ID, {
    generateFn: async (tenantId) => {
      assert.equal(tenantId, TENANT_ID);
      return [{ id: 'new_1' }, { id: 'new_2' }];
    },
  });
  assert.equal(result.generated, 2);
  assert.equal(result.skipped, null);
});

test('autopilot beklenen 409 dahil hiçbir hatada fırlatmaz (heartbeat güvenli)', async () => {
  const expected = await autoGenerateContentDrafts(TENANT_ID, {
    generateFn: async () => {
      throw new AppError('Taslak üretilecek başarısız sorgu bulunamadı.', 409);
    },
  });
  assert.equal(expected.generated, 0);
  assert.match(expected.skipped, /başarısız sorgu/);

  const unexpected = await autoGenerateContentDrafts(TENANT_ID, {
    generateFn: async () => {
      throw new Error('LLM sağlayıcısı kapalı');
    },
  });
  assert.equal(unexpected.generated, 0);
  assert.match(unexpected.skipped, /LLM sağlayıcısı kapalı/);
});

test('onaysız taslak yayınlandı olarak işaretlenemez', async () => {
  prisma.__seed('contentDraft', [{
    id: 'draft_open',
    tenantId: TENANT_ID,
    status: 'DRAFT',
    targetQuery: 'q',
    title: 't',
    h2: 'h',
    shortAnswer: 'a',
    faqItems: [],
    contentHtml: '<p>a</p>',
  }]);
  const { rawKey } = await createEdgeApiKey(TENANT_ID, 'WordPress');
  await assert.rejects(
    () => edgeContentDraftPublishedHandler(mockReq({
      params: { tenantId: TENANT_ID, draftId: 'draft_open' },
      headers: { 'x-edge-key': rawKey },
      body: { wpPostId: 7 },
    }), mockRes()),
    (err) => err.statusCode === 409 && /Yalnız onaylı/.test(err.message),
  );

  const approved = await approveContentDraft(TENANT_ID, 'draft_open', 'user_1');
  assert.equal(approved.status, 'APPROVED');
});

test('aynı sorgu için iki taslak aynı anda WordPress yayınına onaylanamaz', async () => {
  prisma.__seed('contentDraft', [
    {
      id: 'draft_approved',
      tenantId: TENANT_ID,
      status: 'APPROVED',
      targetQuery: 'Rize Kurumsal Çiçek',
      title: 't',
      h2: 'h',
      shortAnswer: 'a',
      faqItems: [],
      contentHtml: '<p>a</p>',
    },
    {
      id: 'draft_open',
      tenantId: TENANT_ID,
      status: 'DRAFT',
      targetQuery: 'rize kurumsal çiçek',
      title: 't',
      h2: 'h',
      shortAnswer: 'a',
      faqItems: [],
      contentHtml: '<p>a</p>',
    },
  ]);

  await assert.rejects(
    () => approveContentDraft(TENANT_ID, 'draft_open', 'user_1'),
    (err) => err.statusCode === 409 && /başka bir taslak/.test(err.message),
  );
});

// Konu seçimi: rakibin alıntılandığı boşluğu öncelikle hedefler (#2 "bul → DOLDUR").
// Üç başarısız sorgu (hepsi görünürlük 0, eşit toplam): B (kaynaksız) ve C (otorite)
// runs'a önce eklenir, rakip-alıntılı A en sona → saf fail-rate A'yı seçmezdi.
function seedCompetitorGapScenario() {
  prisma.__reset();
  prisma.__seed('tenant', [{ id: TENANT_ID, name: 'Rize Çiçek', url: 'https://example.com/', businessType: 'Florist' }]);
  prisma.__seed('competitor', [{ id: 'c1', tenantId: TENANT_ID, url: 'https://rakip.com/', name: 'Rakip Çiçek', status: 'SCANNED', baselineScore: 40 }]);
  prisma.__seed('citationMetric', [{
    id: 'metric_gap',
    tenantId: TENANT_ID,
    score: 20,
    scannedAt: new Date('2026-06-10T09:00:00Z'),
    competitorMentions: {},
    selfMentions: {
      runs: [
        { query: 'rize ucuz çiçek', engine: 'test', engineLabel: 'Test', visible: false, mentioned: false, cited: false },
        { query: 'rize ucuz çiçek', engine: 'test', engineLabel: 'Test', visible: false, mentioned: false, cited: false },
        { query: 'rize nikah çiçeği', engine: 'test', engineLabel: 'Test', visible: false, mentioned: false, cited: false, sources: [{ uri: 'https://tr.wikipedia.org/wiki/cicek', title: 'Çiçek' }] },
        { query: 'rize nikah çiçeği', engine: 'test', engineLabel: 'Test', visible: false, mentioned: false, cited: false, sources: [{ uri: 'https://tr.wikipedia.org/wiki/cicek', title: 'Çiçek' }] },
        { query: 'rize kurumsal çiçek', engine: 'test', engineLabel: 'Test', visible: false, mentioned: false, cited: false, sources: [{ uri: 'https://rakip.com/kurumsal', title: 'Rakip Kurumsal Çiçek' }] },
        { query: 'rize kurumsal çiçek', engine: 'test', engineLabel: 'Test', visible: false, mentioned: false, cited: false, sources: [{ uri: 'https://rakip.com/kurumsal', title: 'Rakip Kurumsal Çiçek' }] },
      ],
      totalRuns: 6,
      engines: ['test'],
      byEngine: { test: { label: 'Test', totalRuns: 6, score: 20 } },
      coverage: { expectedRunsPerEngine: 6 },
    },
  }]);
}

const gapGenerateFn = async () => ({
  provider: 'test',
  answer: JSON.stringify({
    drafts: [
      { targetQuery: 'rize kurumsal çiçek', h2: 'Kurumsal çiçek', shortAnswer: 'Kurumsal çiçek hizmeti.', serviceScope: 'Kurumsal', faqs: [] },
      { targetQuery: 'rize nikah çiçeği', h2: 'Nikah çiçeği', shortAnswer: 'Nikah çiçeği hizmeti.', serviceScope: 'Nikah', faqs: [] },
      { targetQuery: 'rize ucuz çiçek', h2: 'Ucuz çiçek', shortAnswer: 'Uygun fiyatlı çiçek.', serviceScope: 'Ucuz', faqs: [] },
    ],
  }),
});
const gapExtractFn = async () => ({ text: 'Gerçek website metni: kurumsal, nikah ve uygun fiyatlı çiçek hizmetleri.', documents: [] });

test('konu seçimi rakip-alıntılı boşluğu fail-rate sırasının önüne alır + sonucu işler', async () => {
  seedCompetitorGapScenario();
  // maxDrafts=1: saf fail-rate "rize ucuz çiçek"i seçerdi; rakip-tier "kurumsal"ı öne almalı.
  const top = await generateTenantContentDrafts(TENANT_ID, { extractFn: gapExtractFn, generateFn: gapGenerateFn, maxDrafts: 1 });
  assert.equal(top.length, 1);
  assert.equal(top[0].targetQuery, 'rize kurumsal çiçek');
  assert.equal(top[0].evidence.gap.hasCompetitor, true);
  assert.ok(top[0].evidence.gap.competitors.includes('Rakip Çiçek'));
  assert.match(top[0].evidence.gap.reason, /Rakip Çiçek/);
});

test('üç taslak rakip > dış otorite > düz fail-rate sırasıyla üretilir; bağlam doğru işlenir', async () => {
  seedCompetitorGapScenario();
  const drafts = await generateTenantContentDrafts(TENANT_ID, { extractFn: gapExtractFn, generateFn: gapGenerateFn, maxDrafts: 3 });
  assert.deepEqual(drafts.map((draft) => draft.targetQuery), ['rize kurumsal çiçek', 'rize nikah çiçeği', 'rize ucuz çiçek']);
  assert.equal(drafts[0].evidence.gap.hasCompetitor, true);
  assert.equal(drafts[1].evidence.gap.hasCompetitor, false);
  assert.ok(drafts[1].evidence.gap.sourceDomains.includes('tr.wikipedia.org'));
  assert.equal(drafts[2].evidence.gap, null); // kaynaksız sorgu → rakip-boşluk bağlamı yok
});
