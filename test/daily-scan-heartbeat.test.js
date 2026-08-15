/**
 * Günlük tarama nöbeti: Kurumsal pakette satılan "günlük otomatik tarama".
 *
 * ⚠️ Bulgu (08-14): `taramaSikligi:'GÜNLÜK'` katalogda satılıyordu ama
 *    zamanlayıcıda tek bir HAFTALIK cron vardı → ₺20.000'lik pakette panelde
 *    yazan vaat karşılıksızdı. `runDailyScanHeartbeat` o boşluğu kapatıyor.
 * ⚠️ Bu dosya Redis/BullMQ İMPORT ETMEZ: `enqueueScan` enjekte ediliyor
 *    (agentHeartbeat gerçek kuyruğu bağlıyor).
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import prisma from '../services/db/prisma.js';
import { runDailyScanHeartbeat } from '../services/scheduler/dailyScanHeartbeat.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const WS_GUNLUK = 'ws-gunluk';
const WS_HAFTALIK = 'ws-haftalik';

function abonelik(workspaceId, packageId, status = 'ACTIVE') {
  return {
    id: `sub-${workspaceId}`,
    workspaceId,
    provider: 'iyzico',
    packageId,
    plan: 'PRO',
    status,
    subscriptionReferenceCode: `ref-${workspaceId}`,
    pricingPlanReferenceCode: 'plan-ref',
  };
}

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [
    { id: WS_GUNLUK, name: 'Kurumsal', plan: 'PRO' },
    { id: WS_HAFTALIK, name: 'Yapay Zeka', plan: 'PRO' },
  ]);
  prisma.__seed('billingSubscription', [
    abonelik(WS_GUNLUK, 'kurumsal-danismanlik'),
    abonelik(WS_HAFTALIK, 'yapay-zeka-danismanlik'),
  ]);
  prisma.__seed('tenant', [
    { id: 't-gunluk', name: 'Kurumsal site', url: 'https://k.example', workspaceId: WS_GUNLUK, isActive: true },
    { id: 't-haftalik', name: 'AI site', url: 'https://a.example', workspaceId: WS_HAFTALIK, isActive: true },
  ]);
});

test('yalnız GÜNLÜK paketli workspace taranır (haftalık paket dokunulmaz)', async () => {
  const enqueued = [];
  const ozet = await runDailyScanHeartbeat({
    enqueueScan: async (data) => { enqueued.push(data); return { id: `job-${enqueued.length}` }; },
  });
  assert.equal(ozet.gunlukWorkspace, 1);
  assert.equal(ozet.kuyruga, 1);
  assert.equal(enqueued.length, 1);
  assert.equal(enqueued[0].tenantId, 't-gunluk');
  assert.equal(enqueued[0].scheduled, true);
  assert.equal(enqueued[0].competitorId, null, 'rakipler günlük taranmaz (maliyet)');
  assert.ok(enqueued[0].usageReservationId, 'zamanlanmış tarama rezervasyonsuz koşamaz');

  const reservation = await prisma.usageReservation.findUnique({ where: { id: enqueued[0].usageReservationId } });
  assert.equal(reservation.operation, 'SCHEDULED_SCAN');
  assert.match(reservation.reason, /^daily-citation-scan:/, 'kullanım kaydında hangi nöbetin harcadığı okunmalı');
});

test('son 20 saatte tarama İŞİ açıldıysa atlanır (haftalık nöbetle çakışmaz + idempotent)', async () => {
  prisma.__seed('jobQueueTracker', [{
    id: 'jt1', tenantId: 't-gunluk', workspaceId: WS_GUNLUK, jobType: 'CITATION_SCAN',
    status: 'PENDING', createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
  }]);
  let calls = 0;
  const ozet = await runDailyScanHeartbeat({ enqueueScan: async () => { calls += 1; return { id: 'x' }; } });
  assert.equal(calls, 0);
  assert.equal(ozet.kuyruga, 0);
  assert.equal(ozet.atlanan, 1);
  assert.equal(await prisma.usageReservation.count(), 0, 'atlanan tenant için rezervasyon açılmamalı');
});

test('pencerede tamamlanmış ölçüm varsa atlanır', async () => {
  prisma.__seed('citationMetric', [{
    id: 'm1', tenantId: 't-gunluk', competitorMentions: {}, selfMentions: {}, score: 40,
    scannedAt: new Date(Date.now() - 3 * 60 * 60 * 1000),
  }]);
  let calls = 0;
  const ozet = await runDailyScanHeartbeat({ enqueueScan: async () => { calls += 1; return { id: 'x' }; } });
  assert.equal(calls, 0);
  assert.equal(ozet.atlanan, 1);
});

test('pencereden eski tarama günlük nöbeti engellemez', async () => {
  prisma.__seed('citationMetric', [{
    id: 'm1', tenantId: 't-gunluk', competitorMentions: {}, selfMentions: {}, score: 40,
    scannedAt: new Date(Date.now() - 30 * 60 * 60 * 1000),
  }]);
  const ozet = await runDailyScanHeartbeat({ enqueueScan: async () => ({ id: 'job' }) });
  assert.equal(ozet.kuyruga, 1);
});

test('iptal edilmiş Kurumsal abonelik günlük tarama vermez (bayat satır para yakmasın)', async () => {
  await prisma.billingSubscription.update({ where: { id: `sub-${WS_GUNLUK}` }, data: { status: 'CANCELED' } });
  const ozet = await runDailyScanHeartbeat({ enqueueScan: async () => ({ id: 'job' }) });
  assert.equal(ozet.gunlukWorkspace, 0);
  assert.equal(ozet.kuyruga, 0);
});

test('pasif tenant taranmaz', async () => {
  await prisma.tenant.update({ where: { id: 't-gunluk' }, data: { isActive: false } });
  const ozet = await runDailyScanHeartbeat({ enqueueScan: async () => ({ id: 'job' }) });
  assert.equal(ozet.kuyruga, 0);
});

test('bir tenant patlarsa diğerleri devam eder (nöbet çökmez)', async () => {
  prisma.__seed('tenant', [
    { id: 't-gunluk-2', name: 'İkinci', url: 'https://k2.example', workspaceId: WS_GUNLUK, isActive: true },
  ]);
  let calls = 0;
  const ozet = await runDailyScanHeartbeat({
    enqueueScan: async () => {
      calls += 1;
      if (calls === 1) throw new Error('redis yok');
      return { id: 'job-2' };
    },
  });
  assert.equal(ozet.hata, 1);
  assert.equal(ozet.kuyruga, 1);
  // Patlayan iş rezervasyonu bırakmış olmalı (kota sızmasın).
  const reservations = await prisma.usageReservation.findMany({});
  assert.equal(reservations.filter((r) => r.status === 'RELEASED').length, 1);
});

test('enqueueScan verilmezse net hata (sessiz no-op değil)', async () => {
  await assert.rejects(() => runDailyScanHeartbeat({}), /enqueueScan gerekli/);
});

/* Nöbet yazıldı ama cron'a bağlanmadıysa vaat yine karşılıksızdır. agentHeartbeat
   import EDİLMİYOR: dosya BullMQ/Redis çekiyor, test ağsız kalmalı (aynı gerekçe
   `agent-heartbeat-boost-order.test.js`te de var). */
test('agentHeartbeat günlük cron\'u kuruyor ve gerçek kuyruğu bağlıyor', () => {
  const source = readFileSync(path.join(ROOT, 'services', 'scheduler', 'agentHeartbeat.js'), 'utf8');
  assert.match(source, /env\.AGENT_DAILY_CRON/);
  assert.match(source, /runDailyScanHeartbeat\(\{ enqueueScan: enqueueCitationScan \}\)/);
  assert.match(source, /cron\.schedule\(\s*DAILY_CRON/);
  // Dağıtık kilit: çok worker'da günlük nöbet iki kez koşup parayı iki katlamasın.
  assert.match(source, /withLock\(DAILY_LOCK_KEY/);
});
