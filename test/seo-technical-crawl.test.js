/**
 * Teknik SEO crawl (tam SEO paketi — Faz 4). Saf yardımcılar + enjekte-fetch'li
 * orkestrasyon (canlı çağrı yok). services/seo/technicalCrawl.js.
 */

import { after, test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import {
  resolveUrl,
  extractLinks,
  normalizeContentText,
  contentHash,
  findDuplicates,
  followRedirectChain,
  crawlTenantSite,
  crawlCompetitorSite,
  getTechnicalCrawlHistory,
  getCompetitorCrawls,
} from '../services/seo/technicalCrawl.js';
import { connection, cacheConnection } from '../services/queue/connection.js';

const TENANT = 'tenant_crawl_seo_1';
const SITE = 'https://karanfilcicek.com';

beforeEach(() => prisma.__reset());

after(() => {
  connection.disconnect();
  cacheConnection.disconnect();
});

test('resolveUrl: relative çözer, mailto/tel/js/#/data atlar, fragment temizler', () => {
  assert.equal(resolveUrl('/hizmetler', SITE), 'https://karanfilcicek.com/hizmetler');
  assert.equal(resolveUrl('https://x.com/a#b', SITE), 'https://x.com/a');
  assert.equal(resolveUrl('mailto:a@b.com', SITE), null);
  assert.equal(resolveUrl('#bolum', SITE), null);
  assert.equal(resolveUrl('javascript:void(0)', SITE), null);
});

test('extractLinks: iç/dış ayrımı (aynı host = iç), tekilleştirme', () => {
  const html = `<a href="/a">a</a><a href="https://karanfilcicek.com/b">b</a>
    <a href="https://www.karanfilcicek.com/a">dup</a>
    <a href="https://baska.com/c">dış</a><a href="#x">çapa</a>`;
  const { internal, external } = extractLinks(html, SITE);
  assert.ok(internal.includes('https://karanfilcicek.com/a'));
  assert.ok(internal.includes('https://karanfilcicek.com/b'));
  assert.equal(external.length, 1);
  assert.equal(external[0], 'https://baska.com/c');
});

test('contentHash + findDuplicates: aynı içerikli sayfaları gruplar', () => {
  const a = contentHash(normalizeContentText('<body><h1>Merhaba</h1>  dünya</body>'));
  const b = contentHash(normalizeContentText('<body><h1>MERHABA</h1> DÜNYA</body>')); // normalize → aynı
  assert.equal(a, b);
  const dups = findDuplicates([
    { url: 'https://s/1', hash: a },
    { url: 'https://s/2', hash: b },
    { url: 'https://s/3', hash: contentHash('benzersiz') },
  ]);
  assert.equal(dups.length, 1);
  assert.deepEqual(dups[0].urls.sort(), ['https://s/1', 'https://s/2']);
});

test('followRedirectChain: çok-hoplu zincir + döngü tespiti', async () => {
  const map = {
    'https://s/a': { status: 301, location: 'https://s/b' },
    'https://s/b': { status: 302, location: '/c' },
    'https://s/c': { status: 200, location: null },
  };
  const headFn = async (u) => map[u] || { status: 404, location: null };
  const chain = await followRedirectChain('https://s/a', headFn);
  assert.deepEqual(chain.chain, ['https://s/a', 'https://s/b', 'https://s/c']);
  assert.equal(chain.hops, 2);
  assert.equal(chain.finalStatus, 200);
  assert.equal(chain.loop, false);

  // Döngü
  const loopMap = {
    'https://s/x': { status: 301, location: 'https://s/y' },
    'https://s/y': { status: 301, location: 'https://s/x' },
  };
  const loopChain = await followRedirectChain('https://s/x', async (u) => loopMap[u]);
  assert.equal(loopChain.loop, true);
});

test('crawlTenantSite: kırık link + redirect + duplicate bulur ve TechnicalCrawl yazar', async () => {
  prisma.__seed('tenant', [{ id: TENANT, url: SITE }]);
  // İki sayfa AYNI içerik (duplicate); sayfalarda iç linkler var.
  const pageBody = '<html><head><title>Sayfa</title></head><body><p>aynı içerik</p>'
    + '<a href="/ok"></a><a href="/broken"></a><a href="/old"></a></body></html>';
  const getFn = async (url) => ({ status: 200, finalUrl: url, body: pageBody });
  const headFn = async (url) => {
    if (url.endsWith('/ok')) return { status: 200, location: null };
    if (url.endsWith('/broken')) return { status: 404, location: null };
    if (url.endsWith('/old')) return { status: 301, location: '/new' };
    return { status: 200, location: null }; // /new
  };

  const res = await crawlTenantSite(TENANT, {
    getFn,
    headFn,
    pageUrls: [`${SITE}/sayfa1`, `${SITE}/sayfa2`], // aynı body → duplicate
  });

  assert.equal(res.skipped, false);
  assert.equal(res.pagesCrawled, 3); // ana sayfa + 2 (ana sayfa otomatik eklenir)
  // kırık: /broken
  assert.ok(res.brokenLinks.some((b) => b.url.endsWith('/broken') && b.status === 404));
  // redirect: /old → /new (hops 1)
  assert.ok(res.redirectChains.some((r) => r.url.endsWith('/old') && r.hops === 1));
  // duplicate: tüm sayfalar aynı body → en az bir grup
  assert.ok(res.duplicates.length >= 1);

  assert.equal(prisma.technicalCrawl.rows.length, 1);
  assert.equal(prisma.technicalCrawl.rows[0].brokenCount, res.brokenLinks.length);

  const history = await getTechnicalCrawlHistory(TENANT, { limit: 5 });
  assert.equal(history.length, 1);
});

test('crawlTenantSite: tenant yoksa sessiz atlanır (fırlatmaz)', async () => {
  const res = await crawlTenantSite('yok', { pageUrls: ['https://x.com'] });
  assert.equal(res.skipped, true);
  assert.equal(res.reason, 'no_tenant');
});

test('crawlTenantSite: tek fetch hatası taramayı bozmaz (graceful)', async () => {
  prisma.__seed('tenant', [{ id: TENANT, url: SITE }]);
  const getFn = async (url) => {
    if (url.endsWith('/patlar')) throw new Error('ECONNRESET');
    return { status: 200, finalUrl: url, body: '<html><body><a href="/ok"></a></body></html>' };
  };
  const headFn = async () => ({ status: 200, location: null });
  const res = await crawlTenantSite(TENANT, { getFn, headFn, pageUrls: [`${SITE}/patlar`, `${SITE}/iyi`] });
  assert.equal(res.skipped, false);
  // /patlar atlandı; ana sayfa + /iyi tarandı (≥1)
  assert.ok(res.pagesCrawled >= 1);
});

// ───────────── rakip crawl (#12-B) ─────────────

test('crawlCompetitorSite: rakip sitesini tarar; TechnicalCrawl competitorId + sahip tenantId ile saklanır', async () => {
  prisma.__seed('tenant', [{ id: TENANT, url: SITE }]);
  prisma.__seed('competitor', [{ id: 'comp1', tenantId: TENANT, name: 'Rakip', url: 'https://rakip.com' }]);
  const body = '<html><head><title>R</title></head><body><a href="/kirik"></a></body></html>';
  const getFn = async (url) => ({ status: 200, finalUrl: url, body });
  const headFn = async (url) => (url.endsWith('/kirik') ? { status: 404, location: null } : { status: 200, location: null });

  const res = await crawlCompetitorSite('comp1', { getFn, headFn, pageUrls: ['https://rakip.com/'] });
  assert.equal(res.skipped, false);
  assert.equal(res.competitorId, 'comp1');
  assert.ok(res.brokenLinks.some((b) => b.url.endsWith('/kirik')));

  const row = prisma.technicalCrawl.rows.find((r) => r.competitorId === 'comp1');
  assert.ok(row);
  assert.equal(row.tenantId, TENANT); // sahip tenant
});

test('crawlCompetitorSite: rakip yoksa skipped', async () => {
  const res = await crawlCompetitorSite('yok', { pageUrls: ['https://x.com'] });
  assert.equal(res.skipped, true);
  assert.equal(res.reason, 'no_competitor');
});

test('getTechnicalCrawlHistory rakip crawl\'larını HARİÇ tutar; getCompetitorCrawls rakip-başına en güncel verir', async () => {
  prisma.__seed('tenant', [{ id: TENANT, url: SITE }]);
  prisma.__seed('competitor', [{ id: 'comp1', tenantId: TENANT, name: 'R', url: 'https://r.com' }]);
  // tenant kendi crawl'ı (competitorId null) + rakip crawl (competitorId set)
  prisma.__seed('technicalCrawl', [
    { id: 'tc-tenant', tenantId: TENANT, competitorId: null, results: { pagesCrawled: 5 }, brokenCount: 1, checkedAt: new Date(2) },
    { id: 'tc-comp-old', tenantId: TENANT, competitorId: 'comp1', results: { pagesCrawled: 3 }, brokenCount: 9, checkedAt: new Date(1) },
    { id: 'tc-comp-new', tenantId: TENANT, competitorId: 'comp1', results: { pagesCrawled: 4 }, brokenCount: 2, checkedAt: new Date(5) },
  ]);

  const tenantHistory = await getTechnicalCrawlHistory(TENANT);
  assert.equal(tenantHistory.length, 1); // yalnız competitorId null
  assert.equal(tenantHistory[0].id, 'tc-tenant');

  const compCrawls = await getCompetitorCrawls(TENANT);
  assert.equal(compCrawls.length, 1); // rakip başına EN GÜNCEL
  assert.equal(compCrawls[0].id, 'tc-comp-new');
  assert.equal(compCrawls[0].brokenCount, 2);
});
