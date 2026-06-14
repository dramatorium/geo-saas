import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildServiceComparison, renderContentDraftHtml } from '../../services/content/contentDrafts.js';

test('buildServiceComparison: <2 gerçek hizmet → null (uydurma yok)', () => {
  assert.equal(buildServiceComparison({ services: [] }), null);
  assert.equal(buildServiceComparison({ services: [{ name: 'Tek' }] }), null);
  assert.equal(buildServiceComparison({}), null);
});

test('buildServiceComparison: ≥2 hizmet → tablo + ItemList şema (gerçek veriden)', () => {
  const c = buildServiceComparison({
    services: [
      { name: 'İç cephe boya', description: 'Salon, oda, koridor' },
      { name: 'Dış cephe boya' }, // açıklamasız → '—'
      { name: '' }, // adsız → elenir
    ],
  });
  assert.deepEqual(c.columns, ['Hizmet', 'Kapsam']);
  assert.equal(c.rows.length, 2);
  assert.deepEqual(c.rows[0], ['İç cephe boya', 'Salon, oda, koridor']);
  assert.deepEqual(c.rows[1], ['Dış cephe boya', '—']);
  assert.equal(c.itemList['@type'], 'ItemList');
  assert.equal(c.itemList.itemListElement.length, 2);
  assert.equal(c.itemList.itemListElement[0].name, 'İç cephe boya');
  assert.equal(c.itemList.itemListElement[1].description, undefined); // açıklamasız → alan yok
});

test('renderContentDraftHtml: comparison varsa wp:table + ItemList script basar', () => {
  const draft = {
    h2: 'Boya hizmetleri',
    shortAnswer: 'Kısa cevap.',
    serviceScope: null,
    faqItems: [],
    comparison: buildServiceComparison({ services: [{ name: 'A', description: 'a' }, { name: 'B', description: 'b' }] }),
  };
  const html = renderContentDraftHtml(draft);
  assert.match(html, /wp:table/);
  assert.match(html, /Hizmet karşılaştırması/);
  assert.match(html, /application\/ld\+json/);
  assert.match(html, /"@type":"ItemList"/);
});

test('renderContentDraftHtml: comparison yoksa tablo basmaz (geriye uyumlu)', () => {
  const html = renderContentDraftHtml({ h2: 'X', shortAnswer: 'Y', serviceScope: null, faqItems: [] });
  assert.doesNotMatch(html, /wp:table/);
});
