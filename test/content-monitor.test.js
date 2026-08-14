import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import {
  buildSiteContentState,
  diffSiteContent,
  monitorTenantContent,
  saveTenantContentState,
} from '../services/boost/contentMonitor.js';

const TENANT_ID = 'tenant-content-monitor';
const FIRST_SCAN = new Date('2026-06-09T10:00:00Z');
const SECOND_SCAN = new Date('2026-06-16T10:00:00Z');

function content(documents, sitemapUrls = ['https://example.com/sitemap.xml']) {
  return {
    title: documents[0]?.title || '',
    description: '',
    text: documents.map((document) => document.text).join('\n'),
    pages: documents.map((document) => document.url),
    sitemapUrls,
    documents,
  };
}

const initialContent = content([
  { url: 'https://example.com/', title: 'Ana Sayfa', description: '', text: 'Danışmanlık hizmetleri sunuyoruz.' },
  { url: 'https://example.com/hizmetler', title: 'Hizmetler', description: '', text: 'Strateji danışmanlığı.' },
]);

beforeEach(() => {
  prisma.__reset();
  /* ⚠️ Workspace satırı 08-14 üçüncü turda ZORUNLU oldu: içerik değişikliği artık
     Boost'u kuyruğa almadan önce plana bakıyor (`boostPlanKapisi`) ve workspace
     kaydı bulunamayan tenant en kısıtlı davranışı alıyor (`getTenantPlanAccess`
     ile aynı yön: sessizce PRO davranmak satılmamış özelliği açardı). PRO
     seçildi çünkü bu dosyanın konusu hash/diff mantığı, plan değil; plan kapısının
     kendisi `test/boost-uretim-kotasi.test.js`te ölçülüyor. */
  prisma.__seed('workspace', [{ id: 'ws-content', name: 'Content Monitor WS', plan: 'PRO' }]);
  prisma.__seed('tenant', [{
    id: TENANT_ID,
    name: 'Content Monitor',
    url: 'https://example.com',
    workspaceId: 'ws-content',
    industryKeywords: ['danışmanlık'],
    siteContentHash: null,
    siteContentState: null,
    siteContentScannedAt: null,
    siteContentChangedAt: null,
  }]);
});

test('site content state sıralamadan bağımsız, ham içerik taşımayan deterministik hash özeti üretir', () => {
  const a = buildSiteContentState(initialContent, FIRST_SCAN);
  const b = buildSiteContentState(content([...initialContent.documents].reverse()), SECOND_SCAN);

  assert.equal(a.aggregateHash, b.aggregateHash);
  assert.equal(a.pages.length, 2);
  assert.equal(a.pages[0].text, undefined);
  assert.match(a.pages[0].hash, /^[a-f0-9]{64}$/);
  assert.equal(a.scannedAt, FIRST_SCAN.toISOString());
});

test('dar kapsamlı dinamik tarih ve saat metinleri içerik değişikliği sayılmaz', () => {
  const before = buildSiteContentState(content([
    { url: 'https://example.com/', title: 'Ana Sayfa', description: '', text: 'Hizmetlerimiz aynıdır. Bugün 9 Haziran 2026. Şu an: 10:15' },
  ]), FIRST_SCAN);
  const after = buildSiteContentState(content([
    { url: 'https://example.com/', title: 'Ana Sayfa', description: '', text: 'Hizmetlerimiz aynıdır. Bugün 10 Haziran 2026. Şu an: 11:45' },
  ]), SECOND_SCAN);

  assert.equal(before.aggregateHash, after.aggregateHash);
  assert.equal(diffSiteContent(before, after).changed, false);
});

test('diff eklenen, değişen ve kaldırılan sayfaları ayrı raporlar', () => {
  const before = buildSiteContentState(initialContent, FIRST_SCAN);
  const after = buildSiteContentState(content([
    { url: 'https://example.com/', title: 'Ana Sayfa', description: '', text: 'Danışmanlık hizmetleri sunuyoruz.' },
    { url: 'https://example.com/hizmetler', title: 'Hizmetler', description: '', text: 'Yeni strateji ve GEO danışmanlığı.' },
    { url: 'https://example.com/iletisim', title: 'İletişim', description: '', text: 'Bize ulaşın.' },
  ]), SECOND_SCAN);
  const diff = diffSiteContent({
    ...before,
    pages: [...before.pages, { url: 'https://example.com/eski', hash: 'old', bytes: 3 }],
  }, after);

  assert.equal(diff.changed, true);
  assert.deepEqual(diff.addedPages, ['https://example.com/iletisim']);
  assert.deepEqual(diff.changedPages, ['https://example.com/hizmetler']);
  assert.deepEqual(diff.removedPages, ['https://example.com/eski']);
});

test('ilk tarama baz çizgi oluşturur ve Boost kuyruğa almaz', async () => {
  let enqueueCalls = 0;
  const result = await monitorTenantContent(TENANT_ID, {
    extractFn: async () => initialContent,
    enqueueBoost: async () => { enqueueCalls += 1; },
    now: () => FIRST_SCAN,
  });

  const tenant = await prisma.tenant.findUnique({ where: { id: TENANT_ID } });
  assert.equal(result.status, 'baseline');
  assert.equal(result.changed, false);
  assert.equal(enqueueCalls, 0);
  assert.equal(tenant.siteContentHash, result.hash);
  assert.equal(tenant.siteContentChangedAt, null);
});

test('hash algoritması sürüm yükseltmesi tam taramayı yeni baz çizgi yapar, Boost oluşturmaz', async () => {
  const legacy = { ...buildSiteContentState(initialContent, FIRST_SCAN), version: 1 };
  await prisma.tenant.update({
    where: { id: TENANT_ID },
    data: { siteContentHash: legacy.aggregateHash, siteContentState: legacy },
  });
  let enqueueCalls = 0;

  const result = await monitorTenantContent(TENANT_ID, {
    extractFn: async () => initialContent,
    enqueueBoost: async () => { enqueueCalls += 1; },
    now: () => SECOND_SCAN,
  });

  const tenant = await prisma.tenant.findUnique({ where: { id: TENANT_ID } });
  assert.equal(result.status, 'baseline');
  assert.equal(enqueueCalls, 0);
  assert.equal(tenant.siteContentState.version, 2);
});

test('içerik değişmediyse yalnız tarama zamanı güncellenir ve Boost oluşmaz', async () => {
  const baseline = buildSiteContentState(initialContent, FIRST_SCAN);
  await prisma.tenant.update({
    where: { id: TENANT_ID },
    data: {
      siteContentHash: baseline.aggregateHash,
      siteContentState: baseline,
      siteContentScannedAt: FIRST_SCAN,
    },
  });
  let enqueueCalls = 0;

  const result = await monitorTenantContent(TENANT_ID, {
    extractFn: async () => initialContent,
    enqueueBoost: async () => { enqueueCalls += 1; },
    now: () => SECOND_SCAN,
  });

  const tenant = await prisma.tenant.findUnique({ where: { id: TENANT_ID } });
  assert.equal(result.status, 'unchanged');
  assert.equal(enqueueCalls, 0);
  assert.equal(tenant.siteContentHash, baseline.aggregateHash);
  assert.equal(tenant.siteContentScannedAt.toISOString(), SECOND_SCAN.toISOString());
});

test('website değiştiyse neden ve sayfa farklarıyla tek CONTENT_CHANGE Boost işi oluşturur', async () => {
  const baseline = buildSiteContentState(initialContent, FIRST_SCAN);
  await prisma.tenant.update({
    where: { id: TENANT_ID },
    data: { siteContentHash: baseline.aggregateHash, siteContentState: baseline },
  });
  const changedContent = content([
    { url: 'https://example.com/', title: 'Ana Sayfa', description: '', text: 'Danışmanlık hizmetleri sunuyoruz.' },
    { url: 'https://example.com/hizmetler', title: 'Hizmetler', description: '', text: 'Yeni GEO danışmanlığı hizmeti.' },
    { url: 'https://example.com/iletisim', title: 'İletişim', description: '', text: 'Bize ulaşın.' },
  ]);
  const jobs = [];
  const order = [];

  const result = await monitorTenantContent(TENANT_ID, {
    extractFn: async () => changedContent,
    refreshSignals: async ({ tenantId, content: scannedContent, diff }) => {
      order.push('signals');
      assert.equal(tenantId, TENANT_ID);
      assert.equal(scannedContent, changedContent);
      assert.deepEqual(diff.changedPages, ['https://example.com/hizmetler']);
      return { sameAsRefreshed: true, sameAsCount: 2, faqRefreshed: true, faqCount: 6 };
    },
    enqueueBoost: async (job) => {
      order.push('enqueue');
      jobs.push(job);
    },
    now: () => SECOND_SCAN,
  });

  const tenant = await prisma.tenant.findUnique({ where: { id: TENANT_ID } });
  assert.equal(result.status, 'boost-enqueued');
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].source, 'CONTENT_CHANGE');
  assert.equal(jobs[0].context.reason, 'website-content-changed');
  assert.deepEqual(jobs[0].context.addedPages, ['https://example.com/iletisim']);
  assert.deepEqual(jobs[0].context.changedPages, ['https://example.com/hizmetler']);
  assert.deepEqual(jobs[0].context.signalRefresh, {
    sameAsRefreshed: true,
    sameAsCount: 2,
    faqRefreshed: true,
    faqCount: 6,
  });
  assert.deepEqual(order, ['signals', 'enqueue']);
  assert.equal(tenant.siteContentHash, baseline.aggregateHash);
  assert.equal(tenant.siteContentChangedAt.toISOString(), SECOND_SCAN.toISOString());
});

test('Boost enqueue başarısızsa yeni hash kaydedilmez ve sonraki taramada yeniden denenebilir', async () => {
  const baseline = buildSiteContentState(initialContent, FIRST_SCAN);
  await prisma.tenant.update({
    where: { id: TENANT_ID },
    data: { siteContentHash: baseline.aggregateHash, siteContentState: baseline },
  });
  const changedContent = content([
    { url: 'https://example.com/', title: 'Ana Sayfa', description: '', text: 'Tamamen yeni içerik.' },
  ]);

  const result = await monitorTenantContent(TENANT_ID, {
    extractFn: async () => changedContent,
    enqueueBoost: async () => { throw new Error('redis unavailable'); },
    now: () => SECOND_SCAN,
  });

  const tenant = await prisma.tenant.findUnique({ where: { id: TENANT_ID } });
  assert.equal(result.status, 'failed');
  assert.match(result.error, /redis unavailable/);
  assert.equal(tenant.siteContentHash, baseline.aggregateHash);
  assert.equal(tenant.siteContentChangedAt, null);
});

test('sinyal yenileme başarısız olsa da değişiklik Boostu hata bağlamıyla kuyruğa alınır', async () => {
  const baseline = buildSiteContentState(initialContent, FIRST_SCAN);
  await prisma.tenant.update({
    where: { id: TENANT_ID },
    data: { siteContentHash: baseline.aggregateHash, siteContentState: baseline },
  });
  const jobs = [];

  const result = await monitorTenantContent(TENANT_ID, {
    extractFn: async () => content([
      { url: 'https://example.com/', title: 'Ana Sayfa', description: '', text: 'Yeni site içeriği.' },
    ]),
    refreshSignals: async () => { throw new Error('provider unavailable'); },
    enqueueBoost: async (job) => { jobs.push(job); },
    now: () => SECOND_SCAN,
  });

  assert.equal(result.status, 'boost-enqueued');
  assert.equal(jobs.length, 1);
  assert.deepEqual(jobs[0].context.signalRefresh, { error: 'provider unavailable' });
});

test('eksik sayfa taraması önceki güvenilir hash ile korunur; kaybolan sitemap yine reddedilir', async () => {
  const baseline = buildSiteContentState(initialContent, FIRST_SCAN);
  await prisma.tenant.update({
    where: { id: TENANT_ID },
    data: { siteContentHash: baseline.aggregateHash, siteContentState: baseline },
  });
  let enqueueCalls = 0;

  const partial = await monitorTenantContent(TENANT_ID, {
    extractFn: async () => ({
      ...content([initialContent.documents[0]]),
      failedPages: ['https://example.com/hizmetler'],
    }),
    enqueueBoost: async () => { enqueueCalls += 1; },
    now: () => SECOND_SCAN,
  });
  const missingSitemap = await monitorTenantContent(TENANT_ID, {
    extractFn: async () => ({ ...initialContent, sitemapUrls: [] }),
    enqueueBoost: async () => { enqueueCalls += 1; },
    now: () => SECOND_SCAN,
  });

  const tenant = await prisma.tenant.findUnique({ where: { id: TENANT_ID } });
  assert.equal(partial.status, 'unchanged');
  assert.equal(partial.diff.removedPages.length, 0);
  assert.equal(missingSitemap.status, 'failed');
  assert.equal(enqueueCalls, 0);
  assert.equal(tenant.siteContentHash, baseline.aggregateHash);
});

test('kısmi taramada erişilebilen sayfadaki gerçek değişiklik Boost oluşturur', async () => {
  const baseline = buildSiteContentState(initialContent, FIRST_SCAN);
  await prisma.tenant.update({
    where: { id: TENANT_ID },
    data: { siteContentHash: baseline.aggregateHash, siteContentState: baseline },
  });
  const jobs = [];

  const result = await monitorTenantContent(TENANT_ID, {
    extractFn: async () => ({
      ...content([{
        ...initialContent.documents[0],
        text: 'Yeni ve anlamlı danışmanlık hizmetleri sunuyoruz.',
      }]),
      failedPages: ['https://example.com/hizmetler'],
    }),
    enqueueBoost: async (job) => { jobs.push(job); },
    now: () => SECOND_SCAN,
  });

  assert.equal(result.status, 'boost-enqueued');
  assert.deepEqual(result.diff.changedPages, ['https://example.com/']);
  assert.deepEqual(result.diff.removedPages, []);
  assert.equal(jobs.length, 1);
});

test('asset üretimi kısmi tarama sonucunu önceki başarısız sayfa hashlerini koruyarak kaydeder', async () => {
  const state = await saveTenantContentState(TENANT_ID, initialContent, { scannedAt: FIRST_SCAN });
  assert.match(state.aggregateHash, /^[a-f0-9]{64}$/);

  const partial = await saveTenantContentState(TENANT_ID, {
    ...content([initialContent.documents[0]]),
    failedPages: ['https://example.com/hizmetler'],
  }, { scannedAt: SECOND_SCAN });
  const tenant = await prisma.tenant.findUnique({ where: { id: TENANT_ID } });
  assert.equal(partial.aggregateHash, state.aggregateHash);
  assert.deepEqual(partial.failedPages, ['https://example.com/hizmetler']);
  assert.equal(tenant.siteContentState.pages.length, 2);
});
