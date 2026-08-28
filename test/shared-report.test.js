/**
 * Paylaşılabilir GEO+SEO sağlık raporu (#13): snapshot dondurma + token getter
 * (expiry) + branded HTML render. Ajans satış kozu. getFn enjekte → ağsız.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { createSharedReport, getSharedReport, renderHealthReportHtml, buildAuditLeadSnapshot, createAuditLeadReport } from '../services/growth/sharedReport.js';

const T = 'tenant_shared_1';
const HTML = '<!doctype html><html lang="tr"><head><title>Site — taze çiçek aranjman sipariş</title>'
  + '<meta name="description" content="Rize çiçek siparişi, aynı gün teslimat, taze aranjman ve özel gün hizmetleri burada.">'
  + '<meta name="viewport" content="width=device-width"><link rel="canonical" href="https://x.com/"></head><body><h1>X</h1></body></html>';

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('tenant', [{ id: T, name: 'Benim Çiçek', url: 'https://benim.com', businessType: 'Florist', createdAt: new Date('2026-06-01') }]);
  prisma.__seed('citationMetric', [{
    id: 'm1', tenantId: T, score: 40, scannedAt: new Date('2026-06-05'),
    competitorMentions: {}, selfMentions: { runs: [{ query: 'q1', mentioned: true }, { query: 'q2', mentioned: false }] },
  }]);
});

test('createSharedReport: snapshot dondurur + token URL döner; getSharedReport getirir', async () => {
  const getFn = async () => ({ status: 200, html: HTML });
  const out = await createSharedReport(T, { getFn });
  assert.ok(out.token);
  assert.ok(out.expiresAt instanceof Date);

  const row = prisma.sharedReport.rows.find((r) => r.token === out.token);
  assert.ok(row);
  assert.equal(row.tenantId, T);
  assert.equal(row.data.tenant.name, 'Benim Çiçek');
  assert.ok(row.data.visibility); // GEO görünürlük dondu
  assert.ok(row.data.onPage && typeof row.data.onPage.score === 'number'); // on-page audit dondu

  const fetched = await getSharedReport(out.token);
  assert.equal(fetched.tenant.name, 'Benim Çiçek');
});

test('createSharedReport: workspace markası snapshot\'a DONAR (white-label)', async () => {
  prisma.__seed('workspace', [{ id: 'ws1', name: 'Ajans', plan: 'AGENCY', brandName: 'Acme Ajans', brandLogoUrl: 'https://acme.example/logo.png' }]);
  prisma.__seed('tenant', [{ id: 'tw', name: 'Müşteri A.Ş.', url: 'https://musteri.com', businessType: 'Organization', workspaceId: 'ws1', createdAt: new Date('2026-06-01') }]);
  prisma.__seed('citationMetric', [{
    id: 'mw', tenantId: 'tw', score: 30, scannedAt: new Date('2026-06-05'),
    competitorMentions: {}, selfMentions: { runs: [{ query: 'q', mentioned: true }] },
  }]);
  const out = await createSharedReport('tw', { getFn: async () => ({ status: 200, html: HTML }) });
  const row = prisma.sharedReport.rows.find((r) => r.token === out.token);
  assert.deepEqual(row.data.brand, { name: 'Acme Ajans', logoUrl: 'https://acme.example/logo.png' });
});

test('createSharedReport: workspace\'siz/markasız tenant → brand null (varsayılana düşer)', async () => {
  // beforeEach'teki T tenant'ı workspaceId taşımıyor.
  const out = await createSharedReport(T, { getFn: async () => ({ status: 200, html: HTML }) });
  const row = prisma.sharedReport.rows.find((r) => r.token === out.token);
  assert.equal(row.data.brand, null);
});

test('getSharedReport: süresi dolmuş → null; bilinmeyen token → null', async () => {
  const now = Date.UTC(2026, 5, 14);
  const out = await createSharedReport(T, { getFn: async () => ({ status: 200, html: HTML }), now, ttlDays: 1 });
  // 2 gün sonra → süresi dolmuş
  assert.equal(await getSharedReport(out.token, { now: now + 2 * 24 * 60 * 60 * 1000 }), null);
  // hâlâ geçerli
  assert.ok(await getSharedReport(out.token, { now: now + 1000 }));
  assert.equal(await getSharedReport('bilinmeyen'), null);
});

test('createSharedReport: tenant yoksa null', async () => {
  assert.equal(await createSharedReport('yok', { getFn: async () => ({ status: 200, html: HTML }) }), null);
});

test('buildAuditLeadSnapshot (#8): GEO hazırlık + on-page eşler, leadMagnet işaretler', () => {
  const snap = buildAuditLeadSnapshot({ url: 'https://x.com', company: 'X', geo: { globalScore: 72.4, grade: 'B' }, seo: { score: 65, grade: 'warning', summary: {} } });
  assert.equal(snap.leadMagnet, true);
  assert.deepEqual(snap.geoReadiness, { score: 72, grade: 'B' });
  assert.equal(snap.onPage.score, 65);
  assert.equal(snap.tenant.name, 'X');
});

test('createAuditLeadReport (#8): anonim (tenantId=null) saklar + getSharedReport getirir', async () => {
  const out = await createAuditLeadReport({ url: 'https://y.com', company: 'Y', geo: { globalScore: 50, grade: 'D' }, seo: { score: 40, grade: 'critical', summary: {} } });
  const row = prisma.sharedReport.rows.find((r) => r.token === out.token);
  assert.equal(row.tenantId, null);
  assert.equal(row.data.leadMagnet, true);
  const fetched = await getSharedReport(out.token);
  assert.equal(fetched.geoReadiness.score, 50);
});

test('createAuditLeadReport (D1): saatlik anonim cap aşılınca null (abuse koruması)', async () => {
  const many = Array.from({ length: 200 }, (_, i) => ({ id: `anon${i}`, token: `tk${i}`, tenantId: null, data: {}, createdAt: new Date() }));
  prisma.__seed('sharedReport', many);
  const out = await createAuditLeadReport({ url: 'https://z.com', company: 'Z', geo: { globalScore: 80, grade: 'B' }, seo: { score: 70, grade: 'good', summary: {} } });
  assert.equal(out, null);
});

test('renderHealthReportHtml (#8): leadMagnet → GEO hazırlık + kayıt CTA, citation bölümü yok', () => {
  const html = renderHealthReportHtml(
    buildAuditLeadSnapshot({ url: 'https://z.com', company: 'Z', geo: { globalScore: 80, grade: 'B' }, seo: { score: 70, grade: 'good', summary: {} } }),
    { appUrl: 'https://www.okamihub.com' },
  );
  assert.match(html, /GEO hazırlık skoru/);
  assert.match(html, /Ücretsiz GEO ölçümü başlat/);
  assert.equal(/AI görünürlüğü \(GEO\)/.test(html), false);
});

test('renderHealthReportHtml: branded, login\'siz, print-dostu; veri yoksa bölüm gizli', () => {
  const html = renderHealthReportHtml({
    tenant: { name: 'Test Firma', url: 'https://test.com' },
    visibility: { baseline: 10, current: 40, lift: 30 },
    competitorGap: { current: 5, avgCompetitor: 35 },
    queryWins: { count: 3 },
    onPage: { score: 72, grade: 'warning', summary: {} },
    seo: { serpRank: { avgPosition: 4, rankedCount: 5, totalQueries: 8, trend: 'up', delta: 2 }, technicalCrawl: { brokenCount: 2, redirectCount: 1, duplicateCount: 0 } },
    goals: [{ title: 'İlk tarama', status: 'done', detail: 'tamam' }],
    goalProgress: { done: 1, total: 5 },
    generatedAt: '2026-06-14T00:00:00Z',
  }, { brand: 'Okami', appUrl: 'https://www.okamihub.com' });

  assert.match(html, /Test Firma/);
  assert.match(html, /GEO \+ SEO Sağlık Raporu/);
  assert.match(html, /SEO sağlığı<\/h2>/); // SEO bölüm başlığı
  assert.match(html, /sıralam/i);
  assert.match(html, /Yazdır/); // print → PDF ipucu
  assert.match(html, /İlk 7 gün hedefleri/);

  // SEO verisi olmayan snapshot → SEO BÖLÜMÜ (h2) çıkmaz (footer'daki "SEO sağlığı" hariç).
  const bare = renderHealthReportHtml({ tenant: { name: 'X', url: 'https://x.com' }, visibility: { baseline: null, current: null, lift: null }, goals: [] }, {});
  assert.equal(/SEO sağlığı<\/h2>/.test(bare), false);
});

test('renderHealthReportHtml: snapshot.result → sonuç bloğu basar (#7)', () => {
  const html = renderHealthReportHtml({
    tenant: { name: 'X', url: 'https://x.com' },
    result: { beforePct: 20, afterPct: 55, deltaPct: 35, measuredQueries: 4, days: 7 },
    visibility: {}, goals: [],
  }, {});
  assert.match(html, /Doğrulanmış sonuç/);
  assert.match(html, /%20 → %55/);
  assert.match(html, /\+35 puan/);
});

/* ═══════ 2026-08-28: public rapor da kıyaslanabilirlik kapılarından geçiyor ═══════ */

test('⚠️⚠️ motor seti değişmişken "Doğrulanmış sonuç" bloğu BASILMIYOR', () => {
  /* ⚠️⚠️ ÖLÇÜLDÜ: `summarizeBoostResult` motor-seti bayrağını özete taşıyor ve
     `services/growth/guarantee.js` onu okuyup "netleşmedi" diyor; bu dosya
     OKUMUYORDU. Panel "garanti durumu netleşmedi" derken aynı kiracının giriş
     gerektirmeyen public linki "✓ Doğrulanmış sonuç %20 -> %38" diyordu. */
  const html = renderHealthReportHtml({
    tenant: { name: 'X', url: 'https://x.com' },
    result: { beforePct: 20, afterPct: 38, deltaPct: 18, measuredQueries: 4, days: 7, engineSetChanged: true },
    visibility: {}, goals: [],
  }, {});
  assert.ok(!/Doğrulanmış sonuç/.test(html), 'Ölçüm kapsamı değişmişken doğrulanmış sonuç ilan ediliyor.');
  assert.ok(!/%20 → %38/.test(html));
});

test('⚠️ kapsamı ÖLÇÜLEMEMİŞ boost da "Doğrulanmış sonuç" üretmiyor', () => {
  /* "Değişmedi" ile "ölçemedim" farklı şeyler; ikisi de doğrulanmış sonuç değil. */
  const html = renderHealthReportHtml({
    tenant: { name: 'X', url: 'https://x.com' },
    result: { beforePct: 20, afterPct: 38, deltaPct: 18, measuredQueries: 4, days: 7, coverageUnknown: true },
    visibility: {}, goals: [],
  }, {});
  assert.ok(!/Doğrulanmış sonuç/.test(html));
});

test('⚠️ rakip ölçümü yokken "rakip ort. %0" değil tire basılıyor', () => {
  const html = renderHealthReportHtml({
    tenant: { name: 'X', url: 'https://x.com' },
    visibility: { baseline: 10, current: 66, lift: 56 },
    competitorGap: { current: null, avgCompetitor: null },
    queryWins: { count: 0 }, goals: [],
  }, {});
  assert.ok(!/rakip ort\. %0/.test(html), 'Hiç ölçülmemiş rakip ortalaması %0 diye basılıyor.');
  assert.match(html, /rakip ort\. —/);
});

test('⚠️ sorgu seti değişmişse GEO kartı "kıyaslanamaz" diyor + ilk ölçüm sayısı görünüyor', () => {
  const html = renderHealthReportHtml({
    tenant: { name: 'X', url: 'https://x.com' },
    visibility: { baseline: 0, current: 40, lift: null, comparable: false },
    querySet: { comparable: false, changed: true },
    queryWins: { count: 0 },
    newlyTracked: { count: 1 },
    goals: [],
  }, {});
  assert.match(html, /kıyaslanamaz/);
  assert.ok(!/%0 → %40/.test(html), 'Kıyaslanamaz taban→güncel hâlâ basılıyor.');
  assert.match(html, /1 sorgu ilk kez ölçüldü/);
  assert.ok(!/AI sizi öneriyor/.test(html), 'Kazanım olmadan "AI sizi öneriyor" yazıyor.');
});

test('⚠️ SERP kapsamı değişmişse public raporda "kıyaslanamaz" etiketi', () => {
  const html = renderHealthReportHtml({
    tenant: { name: 'X', url: 'https://x.com' },
    visibility: {}, goals: [],
    seo: {
      serpRank: {
        avgPosition: 3, rankedCount: 1, totalQueries: 2, trend: 'incomparable', delta: null,
        comparison: { basis: null, queries: 0, previousRanked: 2, previousTotal: 2, reason: 'coverage_changed' },
      },
    },
  }, {});
  assert.match(html, /kapsam değişti; kıyaslanamaz \(2\/2 -&gt; 1\/2\)/);
  assert.ok(!/sıra iyileşti/.test(html));
});

test('renderHealthReportHtml: snapshot.brand → özel marka + logo basar (white-label)', () => {
  const html = renderHealthReportHtml({
    tenant: { name: 'Müşteri', url: 'https://m.com' },
    brand: { name: 'Acme Ajans', logoUrl: 'https://acme.example/logo.png' },
    visibility: { baseline: 10, current: 20, lift: 10 }, goals: [],
  }, { brand: 'Okami' }); // opsiyon 'Okami' olsa bile snapshot markası kazanır
  assert.match(html, /Acme Ajans/);
  assert.match(html, /<img[^>]+src="https:\/\/acme\.example\/logo\.png"/);
  assert.equal(/Okami · GEO \+ SEO/.test(html), false); // varsayılan marka görünmez
});
