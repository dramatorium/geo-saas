/**
 * AI-kaynaklı trafik atfı — kayıt + edge endpoint + panel özeti.
 *
 * services/attribution/aiTraffic.js + controllers/edgeController.edgeVisitHandler.
 * Motoru SUNUCU, Referer host'undan belirler (istemci etiketine güvenmez); AI
 * olmayan yönlendiren saklanmaz; özet motor/sayfa kırılımı + zaman penceresi.
 */

import { after, test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { createEdgeApiKey } from '../services/edgeApiKeys.js';
import { edgeVisitHandler } from '../controllers/edgeController.js';
import {
  recordAiReferralHit,
  getAiTrafficSummary,
  normalizePath,
  recordAiConversion,
  normalizeConversionType,
  normalizeConversionValue,
  normalizeCurrency,
} from '../services/attribution/aiTraffic.js';
import { edgeConversionHandler } from '../controllers/edgeController.js';
import { connection, cacheConnection } from '../services/queue/connection.js';
import { mockReq, mockRes } from './helpers/http.js';

const TENANT = 'tenant_ai_1';

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: 'ws-traffic', name: 'Traffic', plan: 'PRO' }]);
  prisma.__seed('tenant', [{ id: TENANT, name: 'Traffic Tenant', url: 'https://example.com', workspaceId: 'ws-traffic' }]);
});

after(() => {
  connection.disconnect();
  cacheConnection.disconnect();
});

test('normalizePath keeps the pathname only and defaults to /', () => {
  assert.equal(normalizePath('/hizmetler/cicek?utm=ai#frag'), '/hizmetler/cicek');
  assert.equal(normalizePath('https://site.com/a/b?x=1'), '/a/b');
  assert.equal(normalizePath(''), '/');
  assert.equal(normalizePath('rel'), '/rel');
  assert.equal(normalizePath(null), '/');
});

test('recordAiReferralHit stores an AI referrer with server-derived engine and no query leak', async () => {
  const result = await recordAiReferralHit({
    tenantId: TENANT,
    referrer: 'https://www.perplexity.ai/search?q=gizli+sorgu',
    path: '/hizmetler?utm=x',
  });
  assert.equal(result.recorded, true);
  assert.equal(result.engine, 'perplexity');

  const rows = prisma.aiReferralHit.rows;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].engine, 'perplexity');
  assert.equal(rows[0].path, '/hizmetler'); // query atıldı — sorgu metni sızmaz
  assert.equal(rows[0].referrerHost, 'www.perplexity.ai');
  assert.equal(rows[0].tenantId, TENANT);
});

test('recordAiReferralHit ignores non-AI referrers (no row written)', async () => {
  const result = await recordAiReferralHit({
    tenantId: TENANT,
    referrer: 'https://www.google.com/search?q=foo',
    path: '/',
  });
  assert.equal(result.recorded, false);
  assert.equal(prisma.aiReferralHit.rows.length, 0);
});

test('edge visit endpoint records a hit with a valid key and derives the engine server-side', async () => {
  const { rawKey } = await createEdgeApiKey(TENANT, 'wp');
  const req = mockReq({
    headers: { 'x-edge-key': rawKey },
    params: { tenantId: TENANT },
    // İstemci yanlış motor etiketi gönderse bile sunucu Referer host'undan belirler.
    body: { referrer: 'https://chatgpt.com/', path: '/iletisim', engine: 'perplexity' },
  });
  const res = mockRes();
  await edgeVisitHandler(req, res);

  assert.equal(res.statusCode, 202);
  assert.equal(res.body.recorded, true);
  assert.equal(res.body.engine, 'chatgpt'); // istemci etiketi yok sayıldı
  assert.equal(prisma.aiReferralHit.rows.length, 1);
  assert.equal(prisma.aiReferralHit.rows[0].engine, 'chatgpt');
  assert.equal(prisma.aiReferralHit.rows[0].path, '/iletisim');
});

test('edge visit endpoint accepts but does not store a non-AI referrer', async () => {
  const { rawKey } = await createEdgeApiKey(TENANT, 'wp');
  const req = mockReq({
    headers: { 'x-edge-key': rawKey },
    params: { tenantId: TENANT },
    body: { referrer: 'https://example.com/', path: '/' },
  });
  const res = mockRes();
  await edgeVisitHandler(req, res);

  assert.equal(res.statusCode, 202);
  assert.equal(res.body.recorded, false);
  assert.equal(res.body.engine, null);
  assert.equal(prisma.aiReferralHit.rows.length, 0);
});

test('edge visit endpoint rejects a missing edge key (401)', async () => {
  const req = mockReq({
    headers: {},
    params: { tenantId: TENANT },
    body: { referrer: 'https://chatgpt.com/', path: '/' },
  });
  await assert.rejects(
    () => edgeVisitHandler(req, mockRes()),
    (err) => err.statusCode === 401,
  );
});

test('edge visit endpoint rejects a key scoped to another tenant (403)', async () => {
  const { rawKey } = await createEdgeApiKey('tenant_other', 'wp');
  const req = mockReq({
    headers: { 'x-edge-key': rawKey },
    params: { tenantId: TENANT },
    body: { referrer: 'https://chatgpt.com/', path: '/' },
  });
  await assert.rejects(
    () => edgeVisitHandler(req, mockRes()),
    (err) => err.statusCode === 403,
  );
});

test('getAiTrafficSummary aggregates by engine + top pages and respects the time window', async () => {
  const now = Date.now();
  const minutesAgo = (mins) => new Date(now - mins * 60 * 1000);
  const seed = (data) => prisma.aiReferralHit.create({ data });

  // Pencere içi (TENANT)
  await seed({ tenantId: TENANT, engine: 'chatgpt', path: '/', referrerHost: 'chatgpt.com', createdAt: minutesAgo(10) });
  await seed({ tenantId: TENANT, engine: 'chatgpt', path: '/hizmetler', referrerHost: 'chatgpt.com', createdAt: minutesAgo(20) });
  await seed({ tenantId: TENANT, engine: 'perplexity', path: '/hizmetler', referrerHost: 'perplexity.ai', createdAt: minutesAgo(30) });
  // Başka tenant — sızmamalı
  await seed({ tenantId: 'tenant_other', engine: 'gemini', path: '/', referrerHost: 'gemini.google.com', createdAt: minutesAgo(5) });
  // Pencere dışı (40 gün önce) — hariç tutulmalı
  await seed({ tenantId: TENANT, engine: 'gemini', path: '/eski', referrerHost: 'gemini.google.com', createdAt: new Date(now - 40 * 24 * 60 * 60 * 1000) });

  const summary = await getAiTrafficSummary(TENANT, { days: 30 });

  assert.equal(summary.totalHits, 3); // pencere dışı + diğer tenant hariç
  assert.equal(summary.windowDays, 30);

  const byEngine = Object.fromEntries(summary.byEngine.map((e) => [e.engine, e.count]));
  assert.equal(byEngine.chatgpt, 2);
  assert.equal(byEngine.perplexity, 1);
  assert.equal(byEngine.gemini, undefined); // pencere dışı sayılmadı
  assert.equal(summary.byEngine[0].engine, 'chatgpt'); // en çok → ilk sıra
  assert.equal(summary.byEngine[0].label, 'ChatGPT');

  const pages = Object.fromEntries(summary.topPages.map((p) => [p.path, p.count]));
  assert.equal(pages['/hizmetler'], 2);
  assert.equal(pages['/'], 1);
});

// ───────────────────────── A2 — AI dönüşüm atfı ─────────────────────────

test('conversion normalize helpers (pure)', () => {
  assert.equal(normalizeConversionType('FORM'), 'form');
  assert.equal(normalizeConversionType('nope'), 'custom');
  assert.equal(normalizeConversionValue('12.345'), 12.35); // 2 ondalık yuvarlama
  assert.equal(normalizeConversionValue(0), null);
  assert.equal(normalizeConversionValue('x'), null);
  assert.equal(normalizeCurrency('usd'), 'USD');
  assert.equal(normalizeCurrency('TL'), null);
});

test('recordAiConversion stores an AI-attributed conversion with server-derived engine', async () => {
  const r = await recordAiConversion({
    tenantId: TENANT, referrer: 'https://chatgpt.com/', type: 'purchase',
    value: '1250.5', currency: 'try', path: '/tesekkurler?order=9',
  });
  assert.equal(r.recorded, true);
  assert.equal(r.engine, 'chatgpt');
  const rows = prisma.aiConversion.rows;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].engine, 'chatgpt');
  assert.equal(rows[0].type, 'purchase');
  assert.equal(Number(rows[0].value), 1250.5);
  assert.equal(rows[0].currency, 'TRY');
  assert.equal(rows[0].path, '/tesekkurler'); // query atıldı
});

test('recordAiConversion ignores non-AI referrers and normalizes bad input', async () => {
  const skipped = await recordAiConversion({ tenantId: TENANT, referrer: 'https://google.com/', type: 'form' });
  assert.equal(skipped.recorded, false);
  assert.equal(prisma.aiConversion.rows.length, 0);
  // AI ama geçersiz tür/değer → custom + value null + currency null (değer yoksa para birimi de yok)
  await recordAiConversion({ tenantId: TENANT, referrer: 'https://claude.ai/', type: 'weird', value: -5, currency: 'TRY' });
  const row = prisma.aiConversion.rows[0];
  assert.equal(row.type, 'custom');
  assert.equal(row.value, null);
  assert.equal(row.currency, null);
});

test('getAiTrafficSummary includes conversions block (rate, value, breakdowns, window)', async () => {
  const now = Date.now();
  const minAgo = (m) => new Date(now - m * 60 * 1000);
  for (const p of ['/a', '/b', '/c', '/d']) {
    await prisma.aiReferralHit.create({ data: { tenantId: TENANT, engine: 'chatgpt', path: p, referrerHost: 'chatgpt.com', createdAt: minAgo(10) } });
  }
  await prisma.aiConversion.create({ data: { tenantId: TENANT, engine: 'chatgpt', type: 'purchase', value: 1000, currency: 'TRY', path: '/x', createdAt: minAgo(5) } });
  await prisma.aiConversion.create({ data: { tenantId: TENANT, engine: 'perplexity', type: 'form', value: null, currency: null, path: '/y', createdAt: minAgo(6) } });
  // pencere dışı + diğer tenant → sızmamalı
  await prisma.aiConversion.create({ data: { tenantId: TENANT, engine: 'chatgpt', type: 'call', value: 50, currency: 'TRY', path: '/z', createdAt: new Date(now - 40 * 24 * 60 * 60 * 1000) } });
  await prisma.aiConversion.create({ data: { tenantId: 'tenant_other', engine: 'gemini', type: 'form', value: null, currency: null, path: '/', createdAt: minAgo(5) } });

  const s = await getAiTrafficSummary(TENANT, { days: 30 });
  assert.equal(s.conversions.total, 2);
  assert.equal(s.conversions.totalValue, 1000);
  assert.equal(s.conversions.conversionRate, 0.5); // 2 dönüşüm / 4 ziyaret
  const byType = Object.fromEntries(s.conversions.byType.map((t) => [t.type, t.count]));
  assert.equal(byType.purchase, 1);
  assert.equal(byType.form, 1);
  assert.equal(byType.call, undefined); // pencere dışı sayılmadı
  assert.equal(s.conversions.byCurrency[0].currency, 'TRY');
  assert.equal(s.conversions.byCurrency[0].value, 1000);
});

test('edge conversion endpoint records with a valid key + derives engine server-side', async () => {
  const { rawKey } = await createEdgeApiKey(TENANT, 'wp');
  const req = mockReq({
    headers: { 'x-edge-key': rawKey },
    params: { tenantId: TENANT },
    // İstemci yanlış motor etiketi gönderse bile sunucu Referer host'undan belirler.
    body: { referrer: 'https://chatgpt.com/', type: 'form', path: '/iletisim', engine: 'perplexity' },
  });
  const res = mockRes();
  await edgeConversionHandler(req, res);
  assert.equal(res.statusCode, 202);
  assert.equal(res.body.recorded, true);
  assert.equal(res.body.engine, 'chatgpt');
  assert.equal(prisma.aiConversion.rows.length, 1);
  assert.equal(prisma.aiConversion.rows[0].type, 'form');
});

test('edge conversion endpoint rejects a key scoped to another tenant (403)', async () => {
  const { rawKey } = await createEdgeApiKey('tenant_other', 'wp');
  const req = mockReq({
    headers: { 'x-edge-key': rawKey },
    params: { tenantId: TENANT },
    body: { referrer: 'https://chatgpt.com/', type: 'form', path: '/' },
  });
  await assert.rejects(
    () => edgeConversionHandler(req, mockRes()),
    (err) => err.statusCode === 403,
  );
});
