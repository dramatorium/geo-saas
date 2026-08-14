/**
 * Teknik SEO taraması "Yeniden tara": rol kapısı + tenant başına bekleme.
 *
 * ⚠️ Bulgu (08-14): uç `checkRole(['ADMIN'])` ile kapalıydı ama düğme SEO
 *    ekranında herkese görünüyor ve bağlıydı → ödeme yapan her CLIENT'te 403.
 *    Üstelik bu taramayı tazeleyen başka hiçbir yol yok (haftalık ajan
 *    `crawlTenantSite` çağırmıyor), yani veri sonsuza kadar bayat kalıyordu.
 * ⚠️ ÜRÜN KARARI: uç CLIENT'e açıldı. Kota yok (ücretli API/LLM harcamıyor),
 *    fren tenant başına bekleme + JWT başına yazma limitleyicisi.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import prisma from '../services/db/prisma.js';
import { requireCrawlCooldown, CRAWL_COOLDOWN_MINUTES } from '../middleware/crawlCooldown.js';
import { mockReq, mockRes, runMiddleware } from './helpers/http.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TENANT = 'tnt-crawl';

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('tenant', [{ id: TENANT, name: 'T', url: 'https://t.example', workspaceId: 'ws-crawl' }]);
});

test('rota: teknik tarama CLIENT\'e açık ve bekleme kapısı bağlı', () => {
  const source = readFileSync(path.join(ROOT, 'routes', 'insights.js'), 'utf8');
  const start = source.indexOf("'/:tenantId/technical-crawl/run'");
  assert.ok(start > -1, 'rota bulunamadı');
  const block = source.slice(start, source.indexOf('router.', start + 10));
  assert.match(block, /checkRole\(\['ADMIN', 'CLIENT'\]\)/, 'ESKİ KODDA ADMIN-only idi');
  assert.match(block, /requireCrawlCooldown\(\)/);
  assert.match(block, /tenantWriteLimiter/);
});

test('taraması olmayan tenant hemen tarayabilir', async () => {
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: 'ws-crawl' }, params: { tenantId: TENANT } });
  const err = await runMiddleware(requireCrawlCooldown(), req, mockRes());
  assert.equal(err, undefined);
});

test('taze tarama varken 429 + Retry-After (müşterinin sitesine yağmur yağmasın)', async () => {
  prisma.__seed('technicalCrawl', [{
    id: 'c1', tenantId: TENANT, competitorId: null, results: {}, checkedAt: new Date(Date.now() - 60 * 1000),
  }]);
  const res = mockRes();
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: 'ws-crawl' }, params: { tenantId: TENANT } });
  const err = await runMiddleware(requireCrawlCooldown(), req, res);
  assert.equal(err?.statusCode, 429);
  assert.equal(err.details.code, 'CRAWL_COOLDOWN');
  assert.ok(Number(res.headers['Retry-After']) > 0);
});

test('bekleme dolunca yeniden taranabilir', async () => {
  prisma.__seed('technicalCrawl', [{
    id: 'c1',
    tenantId: TENANT,
    competitorId: null,
    results: {},
    checkedAt: new Date(Date.now() - (CRAWL_COOLDOWN_MINUTES + 1) * 60 * 1000),
  }]);
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: 'ws-crawl' }, params: { tenantId: TENANT } });
  const err = await runMiddleware(requireCrawlCooldown(), req, mockRes());
  assert.equal(err, undefined);
});

test('rakip crawl\'ı tenant beklemesini tetiklemez (ayrı uç, ayrı sayaç)', async () => {
  prisma.__seed('technicalCrawl', [{
    id: 'c1', tenantId: TENANT, competitorId: 'comp-1', results: {}, checkedAt: new Date(),
  }]);
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: 'ws-crawl' }, params: { tenantId: TENANT } });
  const err = await runMiddleware(requireCrawlCooldown(), req, mockRes());
  assert.equal(err, undefined);
});

test('ADMIN beklemeden muaf (destek sırasında arka arkaya koşturur)', async () => {
  prisma.__seed('technicalCrawl', [{
    id: 'c1', tenantId: TENANT, competitorId: null, results: {}, checkedAt: new Date(),
  }]);
  const req = mockReq({ user: { role: 'ADMIN' }, params: { tenantId: TENANT } });
  const err = await runMiddleware(requireCrawlCooldown(), req, mockRes());
  assert.equal(err, undefined);
});
