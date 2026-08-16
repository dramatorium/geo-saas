/**
 * Boost doğrulama & etki — saf kontroller (ağsız).
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractJsonLdBlocks,
  jsonLdReferencesTenant,
  checkJsonLdDeployed,
  checkLlmsTxtDeployed,
  perQueryVisibility,
  computeQueryImpact,
} from '../../services/boost/boostVerifier.js';

const ORG_JSONLD = '<script type="application/ld+json">{"@type":"Organization","name":"Rize Çiçek","url":"https://rizecicek.com"}</script>';

test('extractJsonLdBlocks ld+json bloklarını çıkarır ve parse eder', () => {
  const blocks = extractJsonLdBlocks(`<html><head>${ORG_JSONLD}</head><body>x</body></html>`);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].parsed['@type'], 'Organization');
});

test('jsonLdReferencesTenant domain/ad eşleşmesi', () => {
  const parsed = { '@type': 'Organization', url: 'https://www.rizecicek.com/' };
  assert.equal(jsonLdReferencesTenant(parsed, { url: 'https://rizecicek.com' }), true);
  assert.equal(jsonLdReferencesTenant({ url: 'https://baska.com' }, { url: 'https://rizecicek.com', name: 'Rize Çiçek' }), false);
});

test('checkJsonLdDeployed: canlıda var → found; aynı içerik → contentMatch', () => {
  const live = `<html>${ORG_JSONLD}</html>`;
  const r = checkJsonLdDeployed(live, ORG_JSONLD, { url: 'https://rizecicek.com', name: 'Rize Çiçek' });
  assert.equal(r.found, true);
  assert.equal(r.contentMatch, true);
});

test('checkJsonLdDeployed: bizim şema yoksa found=false', () => {
  const live = '<html><script type="application/ld+json">{"@type":"WebSite","url":"https://baska.com"}</script></html>';
  const r = checkJsonLdDeployed(live, ORG_JSONLD, { url: 'https://rizecicek.com', name: 'Rize Çiçek' });
  assert.equal(r.found, false);
});

test('checkJsonLdDeployed: beklenen tüm bloklar canlıda olmalı', () => {
  const website = '<script type="application/ld+json">{"url":"https://rizecicek.com","@type":"WebSite"}</script>';
  const expected = `${ORG_JSONLD}\n${website}`;
  const partial = checkJsonLdDeployed(`<html>${ORG_JSONLD}</html>`, expected, { url: 'https://rizecicek.com' });
  const complete = checkJsonLdDeployed(`<html>${website}${ORG_JSONLD}</html>`, expected, { url: 'https://rizecicek.com' });

  assert.equal(partial.found, true);
  assert.equal(partial.contentMatch, false);
  assert.equal(partial.matchedBlockCount, 1);
  assert.equal(partial.expectedBlockCount, 2);
  assert.equal(complete.contentMatch, true);
});

test('checkLlmsTxtDeployed: 200+gövde → found; eşleşme → contentMatch', () => {
  assert.deepEqual(checkLlmsTxtDeployed('# Rize Çiçek\nTaze çiçek.', 200, '# Rize Çiçek\nTaze çiçek.'), { found: true, contentMatch: true });
  assert.equal(checkLlmsTxtDeployed('', 404, 'x').found, false);
  assert.equal(checkLlmsTxtDeployed('farkli', 200, 'beklenen').contentMatch, false);
});

test('perQueryVisibility: per-sorgu görünürlük oranı', () => {
  const metric = { selfMentions: { runs: [
    { query: 'en iyi rize çiçekçi', visible: true },
    { query: 'en iyi rize çiçekçi', visible: false },
    { query: 'rize çiçek siparişi', mentioned: true },
  ] } };
  const pq = perQueryVisibility(metric, ['en iyi rize çiçekçi', 'rize çiçek siparişi']);
  assert.equal(pq['en iyi rize çiçekçi'].rate, 0.5);
  assert.equal(pq['rize çiçek siparişi'].rate, 1);
});

test('computeQueryImpact: iyileşme → improved + per-sorgu delta', () => {
  const baseline = { 'q1': { rate: 0.2 }, 'q2': { rate: 0.5 } };
  const after = { 'q1': { query: 'q1', rate: 0.6 }, 'q2': { query: 'q2', rate: 0.5 } };
  const r = computeQueryImpact(baseline, after, ['q1', 'q2']);
  assert.equal(r.verdict, 'improved');
  assert.equal(r.improved, true);
  assert.equal(r.queries.find((q) => q.query === 'q1').delta, 0.4);
  assert.equal(r.avgDelta, 0.2);
});

test('computeQueryImpact: kötüleşme → worse', () => {
  const r = computeQueryImpact({ 'q1': { rate: 0.6 } }, { 'q1': { rate: 0.1 } }, ['q1']);
  assert.equal(r.verdict, 'worse');
  assert.equal(r.improved, false);
});

test('computeQueryImpact: sonraki taramada yoksa → pending (measured 0)', () => {
  const r = computeQueryImpact({ 'q1': { rate: 0.3 } }, {}, ['q1']);
  assert.equal(r.verdict, 'pending');
  assert.equal(r.measured, 0);
});

test('computeQueryImpact: baseline yoksa sonraki görünürlüğü sahte 0→X iyileşmesi saymaz', () => {
  const r = computeQueryImpact({}, {
    q1: { query: 'q1', visible: 3, total: 3, rate: 1 },
  }, ['q1']);
  assert.equal(r.verdict, 'pending');
  assert.equal(r.measured, 0);
  assert.deepEqual(r.queries[0], {
    query: 'q1', before: null, after: 1, delta: null, measured: false,
  });
  assert.equal(r.aggregate.significant, false);
});
