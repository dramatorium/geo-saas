/**
 * Rakip SEO karşılaştırması (#12): on-page audit (competitorAudit) + SERP rank
 * rakip-parse (serpRank). Enjekte-fetch → ağsız, Redis'siz. Visby'nin yapamadığı
 * rakip teknik + GEO yan yana.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { auditSiteOnPage, buildCompetitorSeoComparison } from '../services/seo/competitorAudit.js';
import { buildRankSnapshot, summarizeCompetitorRanks } from '../services/seo/serpRank.js';

const HTML = (title) => `<!doctype html><html lang="tr"><head>`
  + `<title>${title} — Rize'nin en iyi çiçekçisi taze çiçek</title>`
  + `<meta name="description" content="Rize çiçek siparişi, aynı gün teslimat, taze çiçek aranjmanları ve özel günler için hizmet.">`
  + `<meta name="viewport" content="width=device-width, initial-scale=1">`
  + `<link rel="canonical" href="https://x.com/">`
  + `</head><body><h1>${title}</h1><a href="/iletisim">İletişim</a></body></html>`;

beforeEach(() => prisma.__reset());

test('auditSiteOnPage: HTML çekip on-page skoru üretir; hata graceful', async () => {
  const ok = await auditSiteOnPage('https://site.com', { getFn: async () => ({ status: 200, html: HTML('Site') }) });
  assert.equal(ok.ok, true);
  assert.equal(typeof ok.score, 'number');
  assert.ok(ok.summary);

  const http404 = await auditSiteOnPage('https://x.com', { getFn: async () => ({ status: 404, html: '' }) });
  assert.equal(http404.ok, false);
  assert.equal(http404.reason, 'http_404');

  const threw = await auditSiteOnPage('https://x.com', { getFn: async () => { throw new Error('ECONNRESET'); } });
  assert.equal(threw.ok, false);
  assert.match(threw.reason, /ECONNRESET/);

  assert.equal((await auditSiteOnPage('')).ok, false); // url yok
});

test('buildCompetitorSeoComparison: tenant + rakipleri yan yana audit eder', async () => {
  prisma.__seed('tenant', [{ id: 't1', name: 'Benim Çiçek', url: 'https://benim.com' }]);
  prisma.__seed('competitor', [
    { id: 'c1', tenantId: 't1', name: 'Rakip A', url: 'https://rakipa.com', createdAt: new Date(1) },
    { id: 'c2', tenantId: 't1', name: 'Rakip B', url: 'https://rakipb.com', createdAt: new Date(2) },
    { id: 'c3', tenantId: 't1', name: 'URL yok', url: '', createdAt: new Date(3) }, // url'siz → atlanır
  ]);
  const getFn = async (url) => ({ status: 200, html: HTML(url) });

  const out = await buildCompetitorSeoComparison('t1', { getFn });
  assert.equal(out.skipped, false);
  assert.equal(out.tenant.name, 'Benim Çiçek');
  assert.equal(out.tenant.ok, true);
  assert.equal(out.competitors.length, 2); // url'siz rakip elendi
  assert.deepEqual(out.competitors.map((c) => c.name).sort(), ['Rakip A', 'Rakip B']);
  assert.ok(out.competitors.every((c) => c.ok && typeof c.score === 'number'));
});

test('buildCompetitorSeoComparison: tenant yoksa skipped', async () => {
  const out = await buildCompetitorSeoComparison('yok', { getFn: async () => ({ status: 200, html: HTML('x') }) });
  assert.equal(out.skipped, true);
  assert.equal(out.reason, 'no_tenant');
});

test('buildRankSnapshot: rakipler AYNI organic sonuçlardan ayıklanır (ekstra çağrı yok)', async () => {
  // Tek requestFn çağrısı/sorgu; rakip pozisyonları aynı organic_results'tan.
  let calls = 0;
  const requestFn = async () => {
    calls += 1;
    return { organic_results: [
      { position: 1, link: 'https://rakipa.com/sayfa' },
      { position: 4, link: 'https://benim.com/hizmet' },
      { position: 7, link: 'https://rakipb.com/x' },
    ] };
  };
  const snapshot = await buildRankSnapshot(['en iyi rize çiçekçi'], 'benim.com', {
    apiKey: 'k', requestFn,
    competitors: [{ id: 'c1', name: 'Rakip A', domain: 'rakipa.com' }, { id: 'c2', name: 'Rakip B', domain: 'rakipb.com' }],
  });
  assert.equal(calls, 1); // sorgu başına TEK çağrı (rakipler ücretsiz)
  assert.equal(snapshot.avgPosition, 4); // tenant
  const row = snapshot.results[0];
  assert.equal(row.competitors.find((c) => c.id === 'c1').position, 1);
  assert.equal(row.competitors.find((c) => c.id === 'c2').position, 7);
  // aggregate
  const ranks = snapshot.competitorRanks;
  assert.equal(ranks.find((c) => c.id === 'c1').avgPosition, 1);
  assert.equal(ranks[0].id, 'c1'); // en iyi pozisyon önce sıralı
});

test('summarizeCompetitorRanks: saklanan results[].competitors\'tan rakip-başına ort. pozisyon', () => {
  const results = [
    { query: 'q1', position: 5, competitors: [{ id: 'c1', name: 'A', position: 2 }, { id: 'c2', name: 'B', position: null }] },
    { query: 'q2', position: 3, competitors: [{ id: 'c1', name: 'A', position: 4 }, { id: 'c2', name: 'B', position: 6 }] },
  ];
  const out = summarizeCompetitorRanks(results);
  const a = out.find((c) => c.id === 'c1');
  assert.equal(a.avgPosition, 3); // (2+4)/2
  assert.equal(a.rankedCount, 2);
  assert.equal(a.totalQueries, 2);
  const b = out.find((c) => c.id === 'c2');
  assert.equal(b.avgPosition, 6); // yalnız 1 sıralı
  assert.equal(b.rankedCount, 1);
});
