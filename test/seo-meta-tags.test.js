/**
 * SEO meta etiket üreteci (tam SEO paketi — Faz 2). Saf + deterministik üreteç
 * (services/seo/metaTags.js) + edge `assets` payload'ında meta/metaBlock servisi.
 */

import { after, test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { createEdgeApiKey } from '../services/edgeApiKeys.js';
import { edgeAssetsHandler } from '../controllers/edgeController.js';
import { generateMetaTags, metaTagsHtmlBlock } from '../services/seo/metaTags.js';
import { connection, cacheConnection } from '../services/queue/connection.js';
import { mockReq, mockRes } from './helpers/http.js';

const TENANT = 'tenant_meta_1';

beforeEach(() => prisma.__reset());

after(() => {
  connection.disconnect();
  cacheConnection.disconnect();
});

test('generateMetaTags: doğrulanmış veriden title/description/OG üretir; sınırlara uyar', () => {
  const meta = generateMetaTags({
    companyName: 'Karanfil Çiçekçilik',
    websiteUrl: 'https://karanfilcicek.com',
    industryKeywords: ['çiçek teslimatı', 'düğün aranjmanı'],
    city: 'Rize',
    reviews: { rating: 4.7, count: 132 },
  });
  assert.ok(meta);
  assert.ok(meta.title.includes('Karanfil Çiçekçilik'));
  assert.ok(meta.title.length <= 60);
  assert.match(meta.description, /Rize'de/);
  assert.match(meta.description, /çiçek teslimatı/);
  assert.match(meta.description, /4\.7\/5 \(132 değerlendirme\)/);
  assert.ok(meta.description.length <= 160);
  assert.equal(meta.og.title, meta.title);
  assert.equal(meta.og.description, meta.description);
  assert.equal(meta.og.image, null); // doğrulanmış görsel yok → atlanır
  assert.equal(meta.meaningful, true);
});

test('generateMetaTags: uydurma yok — yorum/şehir yoksa eklemez', () => {
  const meta = generateMetaTags({ companyName: 'Acme', industryKeywords: ['yazılım'] });
  assert.ok(meta);
  assert.equal(meta.description.includes('değerlendirme'), false); // yorum uydurulmaz
  assert.equal(meta.description.includes("'de"), false); // şehir uydurulmaz
});

test('generateMetaTags: ad yoksa null (boş > yanlış)', () => {
  assert.equal(generateMetaTags({ industryKeywords: ['x'] }), null);
  assert.equal(generateMetaTags({}), null);
});

test('generateMetaTags: uzun ad/odak title\'ı 60 karakterde kelime-sınırında kırpar', () => {
  const meta = generateMetaTags({
    companyName: 'Çok Uzun Bir İşletme Adı Buraya Geliyor Limited Şirketi',
    industryKeywords: ['kapsamlı danışmanlık hizmetleri', 'kurumsal eğitim'],
    city: 'İstanbul',
  });
  assert.ok(meta.title.length <= 60);
  assert.ok(!meta.title.endsWith(' ')); // mid-word/boşluk kesme yok
});

test('metaTagsHtmlBlock: yalnız OG etiketleri üretir (title/desc değil, additive)', () => {
  const meta = generateMetaTags({ companyName: 'Acme', industryKeywords: ['yazılım'], city: 'Ankara' });
  const block = metaTagsHtmlBlock(meta);
  assert.match(block, /<meta property="og:title"/);
  assert.match(block, /<meta property="og:description"/);
  assert.equal(/og:image/.test(block), false); // görsel yok
  // title/description doğrudan <title>/<meta name=description> olarak basılMAZ (injector değiştirir)
  assert.equal(/<title>/.test(block), false);
  assert.equal(/name="description"/.test(block), false);
});

test('metaTagsHtmlBlock: og:image varsa ekler; HTML-escape uygular', () => {
  const meta = generateMetaTags({ companyName: 'A & B "Şirket"', industryKeywords: ['x'], ogImage: 'https://a.com/o.jpg' });
  const block = metaTagsHtmlBlock(meta);
  assert.match(block, /<meta property="og:image" content="https:\/\/a\.com\/o\.jpg">/);
  assert.match(block, /A &amp; B &quot;Şirket&quot;/); // & ve " escape edildi
});

test('metaTagsHtmlBlock: null/boş güvenli', () => {
  assert.equal(metaTagsHtmlBlock(null), '');
  assert.equal(metaTagsHtmlBlock({}), '');
});

// Injector PRO/AGENCY gerektirir → tenant + ücretli workspace seed'le.
function seedPaidTenant() {
  prisma.__seed('workspace', [{ id: 'ws-meta', name: 'Meta', plan: 'PRO' }]);
  prisma.__seed('tenant', [{ id: TENANT, name: 'Meta Tenant', url: 'https://example.com', workspaceId: 'ws-meta' }]);
}

test('edge assets endpoint: META_TAGS asset\'i meta + OG metaBlock olarak servis eder', async () => {
  seedPaidTenant();
  const { rawKey } = await createEdgeApiKey(TENANT, 'wp');
  const metaObj = generateMetaTags({ companyName: 'Karanfil', industryKeywords: ['çiçek'], city: 'Rize' });
  prisma.assetCache.create({ data: { tenantId: TENANT, assetType: 'JSON_LD', content: '<script>{}</script>', version: 3 } });
  prisma.assetCache.create({ data: { tenantId: TENANT, assetType: 'META_TAGS', content: JSON.stringify(metaObj), version: 1 } });

  const req = mockReq({ headers: { 'x-edge-key': rawKey }, params: { tenantId: TENANT } });
  const res = mockRes();
  await edgeAssetsHandler(req, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.meta.title, metaObj.title);
  assert.equal(res.body.meta.description, metaObj.description);
  assert.match(res.body.metaBlock, /og:title/);
  assert.equal(res.body.scriptBlock, '<script>{}</script>');
});

test('edge assets endpoint: META_TAGS yoksa meta null + metaBlock boş (geriye dönük uyumlu)', async () => {
  seedPaidTenant();
  const { rawKey } = await createEdgeApiKey(TENANT, 'wp');
  prisma.assetCache.create({ data: { tenantId: TENANT, assetType: 'JSON_LD', content: '<script>{}</script>', version: 1 } });

  const req = mockReq({ headers: { 'x-edge-key': rawKey }, params: { tenantId: TENANT } });
  const res = mockRes();
  await edgeAssetsHandler(req, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.meta, null);
  assert.equal(res.body.metaBlock, '');
});
