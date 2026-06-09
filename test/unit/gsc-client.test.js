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
  assert.equal(summary.inspectedAt, '2026-06-09T00:00:00.000Z');
});

test('tenantInspectionUrls ana sayfayı normalize eder (şema ekler)', () => {
  assert.deepEqual(tenantInspectionUrls({ url: 'example.com' }), ['https://example.com']);
  assert.deepEqual(tenantInspectionUrls({ url: 'https://x.com/y' }), ['https://x.com/y']);
  assert.deepEqual(tenantInspectionUrls({}), []);
});
