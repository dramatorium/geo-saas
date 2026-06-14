import { test } from 'node:test';
import assert from 'node:assert/strict';
import boostEngine, { buildAuthorSchema, buildOfferCatalog } from '../../services/boostEngine.js';

const biz = { companyName: 'Test', websiteUrl: 'https://t.com', industryKeywords: ['çiçek'], lang: 'tr', dateModified: '2026-06-10' };

test('generateSemanticAssets: vertical entity dateModified (tazelik) içerir', () => {
  const { jsonLd } = boostEngine.generateSemanticAssets(biz);
  const vertical = jsonLd.find((e) => e.dateModified);
  assert.ok(vertical, 'dateModified içeren entity olmalı');
  assert.equal(vertical.dateModified, '2026-06-10');
});

test('generateLlmTxt: "Son güncelleme" satırı içerir', () => {
  assert.match(boostEngine.generateLlmTxt(biz), /Son güncelleme: 2026-06-10/);
});

test('dateModified verilmezse bugünün tarihine düşer (deploy anı; uydurma değil)', () => {
  const { jsonLd } = boostEngine.generateSemanticAssets({ ...biz, dateModified: undefined });
  const vertical = jsonLd.find((e) => e.dateModified);
  assert.match(vertical.dateModified, /^\d{4}-\d{2}-\d{2}$/);
});

test('buildAuthorSchema: gerçek author → Person (jobTitle+sameAs); yoksa null', () => {
  assert.equal(buildAuthorSchema({}), null);
  const a = buildAuthorSchema({ authorName: 'Dr. Ada', authorTitle: 'Kurucu', authorUrl: 'https://linkedin.com/in/ada' });
  assert.equal(a['@type'], 'Person');
  assert.equal(a.name, 'Dr. Ada');
  assert.equal(a.jobTitle, 'Kurucu');
  assert.deepEqual(a.sameAs, ['https://linkedin.com/in/ada']);
});

test('buildOfferCatalog: gerçek hizmetler → OfferCatalog/Service; boş/null → null', () => {
  assert.equal(buildOfferCatalog([]), null);
  assert.equal(buildOfferCatalog(null), null);
  const oc = buildOfferCatalog([{ name: 'Boya', description: 'iç cephe' }, { name: '' }]);
  assert.equal(oc['@type'], 'OfferCatalog');
  assert.equal(oc.itemListElement.length, 1); // adsız elendi
  assert.equal(oc.itemListElement[0].itemOffered.name, 'Boya');
});

test('generateSemanticAssets: GERÇEK veri → author + hasOfferCatalog + foundingDate', () => {
  const { jsonLd } = boostEngine.generateSemanticAssets({ ...biz, authorName: 'Ada', services: [{ name: 'Boya' }], foundingYear: 2010 });
  assert.equal(jsonLd.find((e) => e['@type'] === 'Organization').foundingDate, '2010');
  const vertical = jsonLd.find((e) => e.author);
  assert.equal(vertical.author.name, 'Ada');
  assert.ok(vertical.hasOfferCatalog);
});

test('generateSemanticAssets: veri YOKSA author/offerCatalog/foundingDate eklenmez (uydurma yok)', () => {
  const { jsonLd } = boostEngine.generateSemanticAssets({ ...biz, authorName: undefined, services: undefined, foundingYear: undefined });
  assert.ok(!jsonLd.some((e) => e.author || e.hasOfferCatalog || e.foundingDate));
});
