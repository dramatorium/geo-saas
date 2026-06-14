/**
 * Birleşik saklama temizliği (fake DB): runRetention beş tabloyu kırpar —
 * beacon/SERP/teknik crawl YAŞ ile, CitationMetric tenant başına EN YENİ N koru
 * ile. Tablo-bazlı hata izolasyonu da test edilir. services/maintenance/retention.js.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { runRetention } from '../services/maintenance/retention.js';

const T = 'tenant_ret_A';
const T2 = 'tenant_ret_B';
const DAY = 24 * 60 * 60 * 1000;
const now = Date.UTC(2026, 5, 13);
const ago = (d) => new Date(now - d * DAY);

beforeEach(() => prisma.__reset());

test('runRetention: beacon/SERP/teknik crawl yaşa göre, CitationMetric en yeni N koru', async () => {
  // Beacon (createdAt): eski silinir, yeni kalır.
  await prisma.aiReferralHit.create({ data: { tenantId: T, engine: 'chatgpt', path: '/y', referrerHost: 'chatgpt.com', createdAt: ago(10) } });
  await prisma.aiReferralHit.create({ data: { tenantId: T, engine: 'chatgpt', path: '/e', referrerHost: 'chatgpt.com', createdAt: ago(200) } });
  await prisma.aiCrawlHit.create({ data: { tenantId: T, bot: 'gptbot', path: '/y', createdAt: ago(10) } });
  await prisma.aiCrawlHit.create({ data: { tenantId: T, bot: 'gptbot', path: '/e', createdAt: ago(200) } });

  // SERP + teknik crawl (checkedAt): 365g eşiği.
  await prisma.serpRankCheck.create({ data: { tenantId: T, checkedAt: ago(30) } });
  await prisma.serpRankCheck.create({ data: { tenantId: T, checkedAt: ago(400) } });
  await prisma.technicalCrawl.create({ data: { tenantId: T, checkedAt: ago(50) } });
  await prisma.technicalCrawl.create({ data: { tenantId: T, checkedAt: ago(500) } });

  // CitationMetric: tenant A 5 tarama (keepN=3 → 2 en eski silinir), tenant B 2 (kalır).
  for (let d = 1; d <= 5; d += 1) await prisma.citationMetric.create({ data: { tenantId: T, score: d, scannedAt: ago(d) } });
  for (let d = 1; d <= 2; d += 1) await prisma.citationMetric.create({ data: { tenantId: T2, score: d, scannedAt: ago(d) } });

  const out = await runRetention({ now, beaconDays: 180, serpDays: 365, crawlDays: 365, metricKeep: 3 });

  assert.deepEqual(out.errors, []);
  assert.equal(out.referralDeleted, 1);
  assert.equal(out.aiCrawlDeleted, 1);
  assert.equal(out.serpRankDeleted, 1);
  assert.equal(out.technicalCrawlDeleted, 1);
  assert.equal(out.citationMetricDeleted, 2);

  // Beacon: yeni kaldı.
  assert.equal(prisma.aiReferralHit.rows.length, 1);
  assert.equal(prisma.aiReferralHit.rows[0].path, '/y');
  assert.equal(prisma.aiCrawlHit.rows.length, 1);
  // SERP + crawl: yeni kaldı.
  assert.equal(prisma.serpRankCheck.rows.length, 1);
  assert.equal(prisma.technicalCrawl.rows.length, 1);
  // CitationMetric: A'da en yeni 3 (gün 1,2,3) kaldı; en eski 2 (gün 4,5) gitti. B dokunulmadı.
  const aRows = prisma.citationMetric.rows.filter((r) => r.tenantId === T);
  assert.equal(aRows.length, 3);
  assert.ok(aRows.every((r) => r.score <= 3)); // score=d=gün; küçük gün = yeni = korunan
  assert.equal(prisma.citationMetric.rows.filter((r) => r.tenantId === T2).length, 2);
});

test('runRetention: süresi dolmuş davet + paylaşılan rapor silinir, taze olanlar korunur', async () => {
  const past = new Date(now - DAY);
  const future = new Date(now + DAY);
  prisma.__seed('workspaceInvite', [
    { id: 'inv-old', workspaceId: 'w', tokenHash: 'h1', role: 'CLIENT', expiresAt: past },
    { id: 'inv-new', workspaceId: 'w', tokenHash: 'h2', role: 'CLIENT', expiresAt: future },
  ]);
  prisma.__seed('sharedReport', [
    { id: 'sr-old', token: 'tk1', tenantId: null, data: {}, expiresAt: past },
    { id: 'sr-new', token: 'tk2', tenantId: null, data: {}, expiresAt: future },
  ]);
  const out = await runRetention({ now, metricKeep: 200 });
  assert.equal(out.workspaceInviteDeleted, 1);
  assert.equal(out.sharedReportDeleted, 1);
  assert.ok(prisma.workspaceInvite.rows.find((r) => r.id === 'inv-new'));
  assert.ok(prisma.sharedReport.rows.find((r) => r.id === 'sr-new'));
});

test('runRetention: CitationMetric keepN altındaki tenant dokunulmaz', async () => {
  for (let d = 1; d <= 3; d += 1) await prisma.citationMetric.create({ data: { tenantId: T, score: d, scannedAt: ago(d) } });
  const out = await runRetention({ now, metricKeep: 200 });
  assert.equal(out.citationMetricDeleted, 0);
  assert.equal(prisma.citationMetric.rows.length, 3);
});

test('runRetention: bir tablo hatası diğerlerini engellemez (izolasyon + errors)', async () => {
  await prisma.aiReferralHit.create({ data: { tenantId: T, engine: 'chatgpt', path: '/e', referrerHost: 'chatgpt.com', createdAt: ago(300) } });
  await prisma.technicalCrawl.create({ data: { tenantId: T, checkedAt: ago(500) } });
  await prisma.citationMetric.create({ data: { tenantId: T, score: 1, scannedAt: ago(1) } });

  // serpRankCheck.deleteMany patlasın; beacon (modül prisma) + diğerleri (shim) çalışsın.
  const throwingClient = {
    serpRankCheck: { deleteMany: async () => { throw new Error('boom'); } },
    technicalCrawl: prisma.technicalCrawl,
    citationMetric: prisma.citationMetric,
    usageEvent: prisma.usageEvent,
    usageReservation: prisma.usageReservation,
    workspaceInvite: prisma.workspaceInvite,
    sharedReport: prisma.sharedReport,
  };

  const out = await runRetention({ now, beaconDays: 180, crawlDays: 365, metricKeep: 200, prismaClient: throwingClient });

  assert.equal(out.errors.length, 1);
  assert.match(out.errors[0], /^serpRankCheck: boom/);
  // Diğer tablolar yine de işlendi.
  assert.equal(out.referralDeleted, 1); // beacon eski silindi
  assert.equal(out.technicalCrawlDeleted, 1);
  assert.equal(out.citationMetricDeleted, 0); // keepN=200 > 1
});

test('runRetention: usage muhasebesi — aylık event + terminal rezervasyon silinir; lifetime/sites + RESERVED korunur', async () => {
  const ue = (id, periodKey, d) => ({ id, workspaceId: 'w1', reservationId: `r-${id}`, operation: 'MANUAL_SCAN', periodKey, amount: 1, reason: 'x', createdAt: ago(d) });
  prisma.__seed('usageEvent', [
    ue('m-old', '2025-01', 400),      // aylık + eski → SİL
    ue('m-new', '2026-06', 10),       // aylık + yeni → KAL
    ue('life', 'lifetime', 400),      // kalıcı marker → KAL (yoksa FREE bedava tarama)
    ue('site', 'sites', 400),         // kalıcı marker → KAL
  ]);
  const ur = (id, status, d) => ({ id, workspaceId: 'w1', operation: 'MANUAL_SCAN', periodKey: '2025-01', amount: 1, reason: 'x', status, createdAt: ago(d) });
  prisma.__seed('usageReservation', [
    ur('consumed-old', 'CONSUMED', 400), // terminal + eski → SİL
    ur('released-old', 'RELEASED', 400), // terminal + eski → SİL
    ur('reserved-old', 'RESERVED', 400), // RESERVED → KAL (sweep'in işi, retention değil)
    ur('consumed-new', 'CONSUMED', 10),  // terminal + yeni → KAL
  ]);

  const out = await runRetention({ now, usageDays: 365 });

  assert.deepEqual(out.errors, []);
  assert.equal(out.usageEventDeleted, 1); // yalnız m-old
  assert.equal(out.usageReservationDeleted, 2); // consumed-old + released-old

  const ueIds = prisma.usageEvent.rows.map((r) => r.id).sort();
  assert.deepEqual(ueIds, ['life', 'm-new', 'site']); // lifetime/sites + yeni korundu
  const urIds = prisma.usageReservation.rows.map((r) => r.id).sort();
  assert.deepEqual(urIds, ['consumed-new', 'reserved-old']); // RESERVED + yeni korundu
});
