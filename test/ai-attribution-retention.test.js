/**
 * AI-atıf retention temizliği (fake DB): pruneOldAttributionHits eski
 * AiReferralHit/AiCrawlHit satırlarını siler, yenileri korur. Beacon tablo
 * şişmesine karşı (güvenlik #1). services/attribution/aiTraffic.js.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { pruneOldAttributionHits } from '../services/attribution/aiTraffic.js';

const T = 'tenant_retention';
const DAY = 24 * 60 * 60 * 1000;
const now = Date.UTC(2026, 5, 13); // sabit "şimdi" — deterministik kesim

function daysAgo(d) {
  return new Date(now - d * DAY);
}

beforeEach(() => prisma.__reset());

test('pruneOldAttributionHits: 180 günden eski satırları siler, yenileri korur', async () => {
  await prisma.aiReferralHit.create({ data: { tenantId: T, engine: 'chatgpt', path: '/yeni', referrerHost: 'chatgpt.com', createdAt: daysAgo(10) } });
  await prisma.aiReferralHit.create({ data: { tenantId: T, engine: 'chatgpt', path: '/eski', referrerHost: 'chatgpt.com', createdAt: daysAgo(200) } });
  await prisma.aiCrawlHit.create({ data: { tenantId: T, bot: 'gptbot', path: '/yeni', createdAt: daysAgo(50) } });
  await prisma.aiCrawlHit.create({ data: { tenantId: T, bot: 'gptbot', path: '/eski', createdAt: daysAgo(365) } });

  const res = await pruneOldAttributionHits({ retentionDays: 180, now });

  assert.equal(res.retentionDays, 180);
  assert.equal(res.referralDeleted, 1);
  assert.equal(res.crawlDeleted, 1);
  // Yeniler kaldı, eskiler gitti.
  assert.equal(prisma.aiReferralHit.rows.length, 1);
  assert.equal(prisma.aiReferralHit.rows[0].path, '/yeni');
  assert.equal(prisma.aiCrawlHit.rows.length, 1);
  assert.equal(prisma.aiCrawlHit.rows[0].path, '/yeni');
});

test('pruneOldAttributionHits: tam kesimde (lt) sınırdaki satır korunur', async () => {
  // cutoff = now - 180g; createdAt === cutoff "lt" değil → KALIR.
  await prisma.aiReferralHit.create({ data: { tenantId: T, engine: 'gemini', path: '/sinir', referrerHost: 'gemini.google.com', createdAt: daysAgo(180) } });
  const res = await pruneOldAttributionHits({ retentionDays: 180, now });
  assert.equal(res.referralDeleted, 0);
  assert.equal(prisma.aiReferralHit.rows.length, 1);
});

test('pruneOldAttributionHits: geçersiz retentionDays → varsayılan 180', async () => {
  await prisma.aiCrawlHit.create({ data: { tenantId: T, bot: 'claudebot', path: '/x', createdAt: daysAgo(300) } });
  const res = await pruneOldAttributionHits({ retentionDays: 'abc', now });
  assert.equal(res.retentionDays, 180);
  assert.equal(res.crawlDeleted, 1);
});

test('pruneOldAttributionHits: argümansız çağrı patlamaz (varsayılanlar)', async () => {
  const res = await pruneOldAttributionHits();
  assert.equal(res.retentionDays, 180);
  assert.equal(res.referralDeleted, 0);
  assert.equal(res.crawlDeleted, 0);
});
