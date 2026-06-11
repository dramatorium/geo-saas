/**
 * GSC istemcisi — saf yardımcılar (ağ yok): domain, property eşleme, inspection
 * parse, özet, denetlenecek URL'ler.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  domainOf,
  pickPropertyForUrl,
  parseInspection,
  buildIndexSummary,
  tenantInspectionUrls,
  searchAnalyticsDateRange,
  parseSearchAnalyticsRows,
  buildQueryPageRoutes,
  buildSearchPerformance,
  mergeInspectionUrls,
  enrichSearchPerformanceWithIndex,
  fetchGscSummary,
} from '../../services/gsc/client.js';

test('domainOf www. atar ve şemasız URL’i tolere eder', () => {
  assert.equal(domainOf('https://www.Example.com/a/b'), 'example.com');
  assert.equal(domainOf('example.com'), 'example.com');
});

test('pickPropertyForUrl sc-domain’i url-prefix’e tercih eder', () => {
  const props = [
    { siteUrl: 'https://example.com/', permissionLevel: 'siteOwner' },
    { siteUrl: 'sc-domain:example.com', permissionLevel: 'siteOwner' },
  ];
  assert.equal(pickPropertyForUrl(props, 'https://www.example.com'), 'sc-domain:example.com');
});

test('pickPropertyForUrl sc-domain yoksa eşleşen url-prefix’i seçer; yoksa null', () => {
  const props = [{ siteUrl: 'https://example.com/', permissionLevel: 'siteOwner' }];
  assert.equal(pickPropertyForUrl(props, 'http://example.com/x'), 'https://example.com/');
  assert.equal(pickPropertyForUrl(props, 'https://baska.com'), null);
});

test('parseInspection indexStatusResult alanlarını sadeleştirir', () => {
  const data = { inspectionResult: { indexStatusResult: {
    verdict: 'PASS', coverageState: 'Submitted and indexed', robotsTxtState: 'ALLOWED',
    indexingState: 'INDEXING_ALLOWED', pageFetchState: 'SUCCESSFUL', lastCrawlTime: '2026-06-01T00:00:00Z',
  } } };
  const out = parseInspection(data, 'https://example.com/');
  assert.equal(out.url, 'https://example.com/');
  assert.equal(out.verdict, 'PASS');
  assert.equal(out.coverageState, 'Submitted and indexed');
  assert.equal(out.robotsTxtState, 'ALLOWED');
});

test('parseInspection boş yanıtta güvenli varsayılanlar', () => {
  const out = parseInspection({}, 'https://x.com/');
  assert.equal(out.verdict, 'VERDICT_UNSPECIFIED');
  assert.equal(out.coverageState, null);
});

test('buildIndexSummary indexli sayısını ve sorunluları çıkarır', () => {
  const summary = buildIndexSummary([
    { url: 'a', verdict: 'PASS' },
    { url: 'b', verdict: 'FAIL', coverageState: 'Crawled - not indexed', robotsTxtState: 'ALLOWED' },
    { url: 'c', verdict: 'NEUTRAL', robotsTxtState: 'DISALLOWED' },
  ], new Date('2026-06-09T00:00:00Z'));
  assert.equal(summary.checked, 3);
  assert.equal(summary.indexed, 1);
  assert.equal(summary.problems.length, 2);
  assert.equal(summary.problems[0].url, 'b');
  assert.equal(summary.inspections.length, 3);
  assert.equal(summary.inspectedAt, '2026-06-09T00:00:00.000Z');
});

test('tenantInspectionUrls ana sayfa + aynı-site sitemap sayfalarını sınırlar', () => {
  assert.deepEqual(tenantInspectionUrls({ url: 'example.com' }), ['https://example.com/']);
  assert.deepEqual(tenantInspectionUrls({ url: 'https://x.com/y' }), ['https://x.com/y']);
  assert.deepEqual(tenantInspectionUrls(
    { url: 'https://example.com' },
    ['https://example.com/hizmetler', 'https://evil.test/x', 'https://www.example.com/iletisim'],
    3,
  ), ['https://example.com/', 'https://example.com/hizmetler', 'https://www.example.com/iletisim']);
  assert.deepEqual(tenantInspectionUrls({}), []);
});

test('searchAnalyticsDateRange tamamlanmış son 28 günü seçer', () => {
  assert.deepEqual(searchAnalyticsDateRange(new Date('2026-06-10T12:00:00Z')), {
    startDate: '2026-05-11',
    endDate: '2026-06-07',
  });
});

test('Search Analytics sorgu/sayfa performansı düşük CTR ve Boost rotası üretir', () => {
  const rows = parseSearchAnalyticsRows({ rows: [
    { keys: ['rize çiçekçi', 'https://example.com/cicek'], clicks: 1, impressions: 100, ctr: 0.01, position: 5 },
    { keys: ['rize çiçekçi', 'https://example.com/'], clicks: 1, impressions: 20, ctr: 0.05, position: 9 },
    { keys: ['çiçek teslimatı', 'https://example.com/teslimat'], clicks: 5, impressions: 50, ctr: 0.1, position: 3 },
  ] });
  const perf = buildSearchPerformance(rows, {
    targetQueries: ['rize çiçekçi', 'hızlı çiçek teslimatı'],
    startDate: '2026-05-11',
    endDate: '2026-06-07',
    now: new Date('2026-06-10T12:00:00Z'),
  });

  assert.equal(perf.totals.impressions, 170);
  assert.equal(perf.queries[0].query, 'rize çiçekçi');
  assert.equal(perf.lowCtr[0].page, 'https://example.com/cicek');
  assert.equal(perf.targetRoutes[0].targetPage, 'https://example.com/cicek');
  assert.equal(perf.targetRoutes[0].matchType, 'exact');
  assert.equal(perf.targetRoutes[1].targetPage, 'https://example.com/teslimat');
  assert.equal(perf.targetRoutes[1].matchType, 'related');
});

test('buildQueryPageRoutes ilgisiz sorguya rastgele sayfa önermez', () => {
  const routes = buildQueryPageRoutes([
    { query: 'çiçek siparişi', page: 'https://example.com/cicek', clicks: 2, impressions: 50, ctr: 0.04, position: 4 },
  ], ['hukuk danışmanlığı']);
  assert.deepEqual(routes, []);
});

test('inspection planı Boost rotası ve yüksek gösterimli GSC sayfalarını sitemap sayfalarının önüne alır', () => {
  const urls = mergeInspectionUrls([
    'https://example.com/',
    'https://example.com/hizmetler',
    'https://example.com/iletisim',
  ], {
    targetRoutes: [{ targetPage: 'https://example.com/kurumsal' }],
    pages: [
      { page: 'https://example.com/yuksek-gosterim', impressions: 500 },
      { page: 'https://evil.test/dis-site', impressions: 900 },
    ],
  }, 4);
  assert.deepEqual(urls, [
    'https://example.com/',
    'https://example.com/kurumsal',
    'https://example.com/yuksek-gosterim',
    'https://example.com/hizmetler',
  ]);
});

test('Search Analytics rotaları index durumuyla Boost kararı üretir', () => {
  const performance = enrichSearchPerformanceWithIndex({
    pages: [
      { page: 'https://example.com/indexli', impressions: 100 },
      { page: 'https://example.com/index-disi', impressions: 80 },
    ],
    lowCtr: [{ page: 'https://example.com/index-disi', query: 'q', impressions: 80 }],
    targetRoutes: [
      { query: 'indexli hedef', targetPage: 'https://example.com/indexli', impressions: 100 },
      { query: 'sorunlu hedef', targetPage: 'https://example.com/index-disi', impressions: 80 },
      { query: 'inspection hata hedef', targetPage: 'https://example.com/inspection-hata', impressions: 40 },
    ],
  }, buildIndexSummary([
    { url: 'https://example.com/indexli', verdict: 'PASS' },
    { url: 'https://example.com/index-disi', verdict: 'FAIL', coverageState: 'Crawled - currently not indexed' },
    { url: 'https://example.com/inspection-hata', verdict: 'ERROR', coverageState: 'temporary API error' },
  ]));

  assert.equal(performance.targetRoutes[0].boostEligible, true);
  assert.equal(performance.targetRoutes[0].recommendedAction, 'boost');
  assert.equal(performance.targetRoutes[1].boostEligible, false);
  assert.equal(performance.targetRoutes[1].recommendedAction, 'fix_index');
  assert.equal(performance.targetRoutes[2].boostEligible, true);
  assert.equal(performance.targetRoutes[2].indexState, 'search_visible');
  assert.equal(performance.lowCtr[0].indexState, 'not_indexed');
  assert.equal(performance.routeIssues.length, 1);
});

test('fetchGscSummary önce Search Analytics ile inspection planını genişletir', async () => {
  let inspectedUrls = null;
  const summary = await fetchGscSummary({
    refreshToken: 'refresh',
    siteUrl: 'sc-domain:example.com',
    urls: ['https://example.com/', 'https://example.com/hizmetler'],
    targetQueries: ['rize çiçekçi'],
  }, {
    accessTokenFn: async () => 'access',
    searchPerformanceFn: async () => ({
      pages: [{ page: 'https://example.com/cicek', impressions: 200 }],
      lowCtr: [],
      targetRoutes: [{ query: 'rize çiçekçi', targetPage: 'https://example.com/cicek', impressions: 200 }],
    }),
    indexSummaryFn: async ({ urls }) => {
      inspectedUrls = urls;
      return buildIndexSummary(urls.map((url) => ({
        url,
        verdict: url.endsWith('/cicek') ? 'FAIL' : 'PASS',
      })));
    },
  });

  assert.deepEqual(inspectedUrls, [
    'https://example.com/',
    'https://example.com/cicek',
    'https://example.com/hizmetler',
  ]);
  assert.equal(summary.searchPerformance.targetRoutes[0].boostEligible, false);
});
