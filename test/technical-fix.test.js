/**
 * Otomatik düzeltme önerisi → WP taslak köprüsü (#14): crawl+audit bulguları →
 * eyleme dönük düzeltme listesi → WP draft (HTML). Enjekte-fetch → ağsız.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { buildTechnicalFixSuggestions, buildTechnicalFixHtml, assembleTechnicalFix } from '../services/content/technicalFix.js';

const T = 'tenant_techfix_1';

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('tenant', [{ id: T, name: 'Benim Çiçek', url: 'https://benim.com' }]);
});

test('buildTechnicalFixSuggestions: crawl bulguları (kırık/redirect/dup) + audit (eksik alt/meta) → öneriler', () => {
  const crawl = { results: {
    brokenLinks: [{ url: 'https://benim.com/eski', status: 404 }],
    redirectChains: [{ url: 'https://benim.com/a', finalUrl: 'https://benim.com/b', hops: 2, loop: false }],
    duplicates: [{ urls: ['https://benim.com/x', 'https://benim.com/y'] }],
  } };
  const audit = { checks: [
    { key: 'imageAlt', label: 'Görsel alt metni', status: 'warning', detail: '5 görselde alt yok', fix: 'Görsellere açıklayıcı alt ekleyin.' },
    { key: 'title', label: 'Sayfa başlığı', status: 'good' }, // good → öneri değil
  ] };
  const out = buildTechnicalFixSuggestions({ crawl, audit });
  const types = out.map((s) => s.type);
  assert.ok(types.includes('broken_links'));
  assert.ok(types.includes('redirects'));
  assert.ok(types.includes('duplicates'));
  assert.ok(types.includes('onpage_imageAlt')); // eksik alt
  assert.ok(!types.includes('onpage_title')); // good elendi
  const broken = out.find((s) => s.type === 'broken_links');
  assert.equal(broken.severity, 'critical');
  assert.ok(broken.items[0].includes('/eski'));
});

test('buildTechnicalFixSuggestions: GEO eksikleri → geo_content düzeltme görevi (T1.2)', () => {
  const geo = { signals: { citations: false, statistics: false, quotations: true, faq: true }, recommendations: ['Kaynak gösterin: ...', 'İstatistik ekleyin: ...'] };
  const item = buildTechnicalFixSuggestions({ geo }).find((s) => s.type === 'geo_content');
  assert.ok(item);
  assert.equal(item.severity, 'warning');
  assert.equal(item.items.length, 2);
  assert.deepEqual(buildTechnicalFixSuggestions({ geo: { recommendations: [] } }), []);
});

test('buildTechnicalFixSuggestions: bulgu yoksa boş', () => {
  assert.deepEqual(buildTechnicalFixSuggestions({}), []);
  assert.deepEqual(buildTechnicalFixSuggestions({ crawl: { results: { brokenLinks: [], redirectChains: [], duplicates: [] } } }), []);
});

test('buildTechnicalFixHtml: görev-listesi HTML (yayınlama uyarısı + maddeler)', () => {
  const html = buildTechnicalFixHtml(
    [{ type: 'broken_links', severity: 'critical', title: '1 kırık link', detail: 'düzeltin', items: ['https://x/404 (HTTP 404)'] }],
    { name: 'Test Firma' },
  );
  assert.match(html, /Test Firma/);
  assert.match(html, /DAHİLİ/); // yayınlama uyarısı
  assert.match(html, /kırık link/);
  assert.match(html, /404/);
});

test('assembleTechnicalFix: en güncel crawl + canlı on-page audit birleşir (enjekte-fetch)', async () => {
  prisma.__seed('technicalCrawl', [{
    id: 'tc1', tenantId: T, competitorId: null,
    results: { brokenLinks: [{ url: 'https://benim.com/404', status: 404 }], redirectChains: [], duplicates: [], pagesCrawled: 5 },
    brokenCount: 1, checkedAt: new Date(),
  }]);
  // Eksik meta/title olan zayıf HTML → audit critical/warning üretir.
  const getFn = async () => ({ html: '<html><head></head><body><p>içerik</p></body></html>' });
  const out = await assembleTechnicalFix(T, { getFn });
  assert.equal(out.skipped, false);
  assert.equal(out.hasCrawl, true);
  const types = out.suggestions.map((s) => s.type);
  assert.ok(types.includes('broken_links')); // crawl
  assert.ok(types.some((t) => t.startsWith('onpage_'))); // audit (eksik title/meta vb.)
});

test('assembleTechnicalFix: tenant yoksa skipped', async () => {
  const out = await assembleTechnicalFix('yok', { getFn: async () => ({ html: '<html></html>' }) });
  assert.equal(out.skipped, true);
});
