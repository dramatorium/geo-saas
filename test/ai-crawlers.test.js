/**
 * AI tarayıcı izleme (#3) — UA sınıflandırma + kayıt + edge endpoint + panel özeti.
 *
 * services/attribution/{aiCrawlers,aiTraffic}.js + controllers/edgeController.edgeCrawlHandler.
 * Botu SUNUCU, User-Agent'tan belirler (istemci etiketine güvenmez); AI olmayan
 * UA saklanmaz; genel Googlebot AI tarayıcısı SAYILMAZ (yanlış pozitif olmasın).
 */

import { after, test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { createEdgeApiKey } from '../services/edgeApiKeys.js';
import { edgeCrawlHandler } from '../controllers/edgeController.js';
import { classifyAiCrawler, crawlerMeta } from '../services/attribution/aiCrawlers.js';
import { recordAiCrawlHit, getAiCrawlSummary } from '../services/attribution/aiTraffic.js';
import { connection, cacheConnection } from '../services/queue/connection.js';
import { mockReq, mockRes } from './helpers/http.js';

const TENANT = 'tenant_crawl_1';

const GPTBOT_UA = 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.2; +https://openai.com/gptbot';
const CLAUDEBOT_UA = 'Mozilla/5.0 AppleWebKit/537.36 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)';
const CHATGPT_USER_UA = 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot';

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: 'ws-crawl', name: 'Crawl', plan: 'PRO' }]);
  prisma.__seed('tenant', [{ id: TENANT, name: 'Crawl Tenant', url: 'https://example.com', workspaceId: 'ws-crawl' }]);
});

after(() => {
  connection.disconnect();
  cacheConnection.disconnect();
});

test('classifyAiCrawler tanınan AI botlarını UA içinden eşler (büyük/küçük harf duyarsız)', () => {
  assert.equal(classifyAiCrawler(GPTBOT_UA)?.bot, 'gptbot');
  assert.equal(classifyAiCrawler(CLAUDEBOT_UA)?.bot, 'claudebot');
  assert.equal(classifyAiCrawler('PerplexityBot/1.0 (+https://perplexity.ai/perplexitybot)')?.bot, 'perplexitybot');
  // category: 'user' = kullanıcı AI'a sorduğu anda çekim (en güçlü öncü sinyal)
  assert.equal(classifyAiCrawler(CHATGPT_USER_UA)?.category, 'user');
  assert.equal(classifyAiCrawler(GPTBOT_UA)?.category, 'training');
});

test('classifyAiCrawler genel Googlebot/insan tarayıcısını AI saymaz (yanlış pozitif yok)', () => {
  assert.equal(classifyAiCrawler('Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'), null);
  assert.equal(classifyAiCrawler('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15'), null);
  assert.equal(classifyAiCrawler(''), null);
  assert.equal(classifyAiCrawler(null), null);
});

test('recordAiCrawlHit AI botunu sunucu-taraflı sınıflar, path normalize ederek kaydeder', async () => {
  const result = await recordAiCrawlHit({
    tenantId: TENANT,
    userAgent: GPTBOT_UA,
    path: '/hizmetler/cicek?utm=x#frag',
  });
  assert.equal(result.recorded, true);
  assert.equal(result.bot, 'gptbot');

  const rows = prisma.aiCrawlHit.rows;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].bot, 'gptbot');
  assert.equal(rows[0].path, '/hizmetler/cicek'); // query/fragment atıldı
  assert.equal(rows[0].tenantId, TENANT);
});

test('recordAiCrawlHit AI olmayan UA için satır yazmaz', async () => {
  const result = await recordAiCrawlHit({
    tenantId: TENANT,
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/125.0',
    path: '/',
  });
  assert.equal(result.recorded, false);
  assert.equal(prisma.aiCrawlHit.rows.length, 0);
});

test('edge crawl endpoint geçerli anahtarla kaydeder; botu sunucu belirler', async () => {
  const { rawKey } = await createEdgeApiKey(TENANT, 'wp');
  const req = mockReq({
    headers: { 'x-edge-key': rawKey },
    params: { tenantId: TENANT },
    // İstemci yanlış bot etiketi gönderse bile sunucu UA'dan belirler.
    body: { userAgent: CLAUDEBOT_UA, path: '/llms.txt', bot: 'gptbot' },
  });
  const res = mockRes();
  await edgeCrawlHandler(req, res);

  assert.equal(res.statusCode, 202);
  assert.equal(res.body.recorded, true);
  assert.equal(res.body.bot, 'claudebot'); // istemci etiketi yok sayıldı
  assert.equal(prisma.aiCrawlHit.rows.length, 1);
  assert.equal(prisma.aiCrawlHit.rows[0].path, '/llms.txt');
});

test('edge crawl endpoint AI olmayan UA\'yı kabul eder ama saklamaz (202)', async () => {
  const { rawKey } = await createEdgeApiKey(TENANT, 'wp');
  const req = mockReq({
    headers: { 'x-edge-key': rawKey },
    params: { tenantId: TENANT },
    body: { userAgent: 'curl/8.6.0', path: '/' },
  });
  const res = mockRes();
  await edgeCrawlHandler(req, res);

  assert.equal(res.statusCode, 202);
  assert.equal(res.body.recorded, false);
  assert.equal(res.body.bot, null);
  assert.equal(prisma.aiCrawlHit.rows.length, 0);
});

test('edge crawl endpoint eksik anahtarı reddeder (401)', async () => {
  const req = mockReq({
    headers: {},
    params: { tenantId: TENANT },
    body: { userAgent: GPTBOT_UA, path: '/' },
  });
  await assert.rejects(
    () => edgeCrawlHandler(req, mockRes()),
    (err) => err.statusCode === 401,
  );
});

test('edge crawl endpoint başka tenant\'ın anahtarını reddeder (403)', async () => {
  const { rawKey } = await createEdgeApiKey('tenant_other', 'wp');
  const req = mockReq({
    headers: { 'x-edge-key': rawKey },
    params: { tenantId: TENANT },
    body: { userAgent: GPTBOT_UA, path: '/' },
  });
  await assert.rejects(
    () => edgeCrawlHandler(req, mockRes()),
    (err) => err.statusCode === 403,
  );
});

test('getAiCrawlSummary bot/sayfa kırılımı + anlık çekim sayısı + pencere/tenant izolasyonu', async () => {
  const now = Date.now();
  const minutesAgo = (mins) => new Date(now - mins * 60 * 1000);
  const seed = (data) => prisma.aiCrawlHit.create({ data });

  // Pencere içi (TENANT)
  await seed({ tenantId: TENANT, bot: 'gptbot', path: '/', createdAt: minutesAgo(10) });
  await seed({ tenantId: TENANT, bot: 'gptbot', path: '/hizmetler', createdAt: minutesAgo(20) });
  await seed({ tenantId: TENANT, bot: 'chatgpt-user', path: '/hizmetler', createdAt: minutesAgo(30) });
  // Başka tenant — sızmamalı
  await seed({ tenantId: 'tenant_other', bot: 'claudebot', path: '/', createdAt: minutesAgo(5) });
  // Pencere dışı (40 gün önce) — hariç tutulmalı
  await seed({ tenantId: TENANT, bot: 'perplexitybot', path: '/eski', createdAt: new Date(now - 40 * 24 * 60 * 60 * 1000) });

  const summary = await getAiCrawlSummary(TENANT, { days: 30 });

  assert.equal(summary.totalHits, 3); // pencere dışı + diğer tenant hariç
  assert.equal(summary.windowDays, 30);
  assert.equal(summary.onDemandHits, 1); // chatgpt-user (category 'user')
  assert.equal(summary.uniqueBots, 2);

  const byBot = Object.fromEntries(summary.byBot.map((b) => [b.bot, b]));
  assert.equal(byBot.gptbot.count, 2);
  assert.equal(byBot.gptbot.operator, 'OpenAI');
  assert.equal(byBot['chatgpt-user'].category, 'user');
  assert.equal(byBot.perplexitybot, undefined); // pencere dışı sayılmadı
  assert.equal(summary.byBot[0].bot, 'gptbot'); // en çok → ilk sıra

  const pages = Object.fromEntries(summary.topPages.map((p) => [p.path, p.count]));
  assert.equal(pages['/hizmetler'], 2);
  assert.equal(pages['/'], 1);
});

test('crawlerMeta bilinmeyen botu zarifçe etiketler', () => {
  const meta = crawlerMeta('unknown-bot');
  assert.equal(meta.label, 'unknown-bot');
  assert.equal(meta.operator, 'Bilinmiyor');
});
