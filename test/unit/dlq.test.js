import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../services/db/prisma.js';
import {
  dlqJobView,
  cleanReplayPayload,
  listDLQJobs,
  replayDLQJob,
  discardDLQJob,
} from '../../services/queue/dlq.js';
import { assetDeduplicationId, enqueueAssetGeneration, QUEUE_NAMES } from '../../services/queue/index.js';
import { cacheConnection, connection } from '../../services/queue/connection.js';

// dlq/index modülleri üst seviyede paylaşılan ioredis bağlantısını açar; süreç
// temiz kapansın diye kapat (lock/edge-key testlerindeki kalıp).
after(() => {
  connection.disconnect();
  cacheConnection.disconnect();
});

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: 'w1', name: 'Workspace', plan: 'PRO' }]);
});

function fakeJob(id, parked, timestamp = Date.now()) {
  return { id, timestamp, data: parked };
}

function makeFakeQueue(jobs) {
  const map = new Map(jobs.map((j) => [String(j.id), j]));
  for (const j of jobs) {
    j.remove = async () => { map.delete(String(j.id)); j._removed = true; };
  }
  const queue = {
    async getJobs() { return [...map.values()]; },
    async getJob(id) { return map.get(String(id)) || null; },
    async getJobCounts() { return { waiting: map.size }; },
  };
  return { queue, map };
}

function makeEnqueuers() {
  const calls = { onboarding: [], citation: [], asset: [], comparison: [], scheduled: [] };
  const enqueuers = {
    [QUEUE_NAMES.ONBOARDING]: async (d) => { calls.onboarding.push(d); return { id: 'new-onb' }; },
    [QUEUE_NAMES.CITATION]: async (d) => { calls.citation.push(d); return { id: 'new-cit' }; },
    [QUEUE_NAMES.ASSET_GEN]: async (d) => { calls.asset.push(d); return { id: 'new-ast' }; },
    [QUEUE_NAMES.COMPARISON]: async (d) => { calls.comparison.push(d); return { id: 'new-cmp' }; },
  };
  const enqueueScheduledScan = async (args) => { calls.scheduled.push(args); return { id: 'new-sched' }; };
  return { calls, enqueuers, enqueueScheduledScan };
}

const parked = (originQueue, data, reason = 'circuit-tripped') => ({ originQueue, data, reason, failedAt: '2026-06-08T00:00:00.000Z' });

test('asset kuyruğu yalnız aynı tenant ve aynı Boost niyetini tekilleştirir', () => {
  const first = assetDeduplicationId({
    tenantId: 'tenant-a',
    source: 'CONTENT_CHANGE',
    context: { siteContentHash: 'hash-1', changedPages: ['/a'] },
  });
  const reordered = assetDeduplicationId({
    tenantId: 'tenant-a',
    source: 'CONTENT_CHANGE',
    context: { changedPages: ['/a'], siteContentHash: 'hash-1' },
  });
  const changed = assetDeduplicationId({
    tenantId: 'tenant-a',
    source: 'CONTENT_CHANGE',
    context: { siteContentHash: 'hash-2', changedPages: ['/a'] },
  });

  assert.equal(first, reordered);
  assert.notEqual(first, changed);
});

test('asset kuyruğu mevcut tekilleştirilmiş iş için yeni tracker açmaz', async () => {
  let trackerCalls = 0;
  const existing = { id: 'existing-job', data: { trackerId: 'existing-tracker' } };
  const queue = {
    getDeduplicationJobId: async () => existing.id,
    getJob: async () => existing,
    add: async () => { throw new Error('çağrılmamalı'); },
  };

  const job = await enqueueAssetGeneration({ tenantId: 'tenant-a', source: 'ONBOARDING' }, {
    queue,
    createTrackerFn: async () => { trackerCalls += 1; },
  });

  assert.equal(job, existing);
  assert.equal(trackerCalls, 0);
});

test('asset kuyruğu eşzamanlı dedupe yarışında fazla trackerı tamamlar', async () => {
  const statusUpdates = [];
  const existing = { id: 'existing-job', data: { trackerId: 'existing-tracker' } };
  const queue = {
    getDeduplicationJobId: async () => null,
    add: async (_name, data) => ({ id: existing.id, data }),
    getJob: async () => existing,
  };

  const job = await enqueueAssetGeneration({ tenantId: 'tenant-a', source: 'ONBOARDING' }, {
    queue,
    createTrackerFn: async () => 'candidate-tracker',
    setTrackerStatusFn: async (...args) => { statusUpdates.push(args); },
  });

  assert.equal(job, existing);
  assert.equal(statusUpdates.length, 1);
  assert.equal(statusUpdates[0][0], 'candidate-tracker');
  assert.equal(statusUpdates[0][1], 'COMPLETED');
});

test('dlqJobView park edilmiş işi panele uygun görünüme çevirir', () => {
  const view = dlqJobView(fakeJob('j1', parked(QUEUE_NAMES.CITATION, {
    tenantId: 't1', workspaceId: 'w1', competitorId: 'c1', scheduled: true, trackerId: 'tr1',
  }), 1_700_000_000_000));

  assert.equal(view.id, 'j1');
  assert.equal(view.originQueue, QUEUE_NAMES.CITATION);
  assert.equal(view.tenantId, 't1');
  assert.equal(view.workspaceId, 'w1');
  assert.equal(view.competitorId, 'c1');
  assert.equal(view.scheduled, true);
  assert.equal(view.reason, 'circuit-tripped');
  assert.equal(view.parkedAt, new Date(1_700_000_000_000).toISOString());
});

test('cleanReplayPayload eski ve yeni execution alanlarını çıkarır', () => {
  const clean = cleanReplayPayload({
    tenantId: 't1', workspaceId: 'w1', scheduled: true,
    trackerId: 'tr1', creditReservationId: 'legacy', usageReservationId: 'res1', queries: ['x'],
  });
  assert.deepEqual(clean, { tenantId: 't1', workspaceId: 'w1', scheduled: true, queries: ['x'] });
});

test('listDLQJobs en yeni park edileni üstte döndürür', async () => {
  const { queue } = makeFakeQueue([
    fakeJob('old', parked(QUEUE_NAMES.ONBOARDING, { url: 'https://a.com' }), 1000),
    fakeJob('new', parked(QUEUE_NAMES.ONBOARDING, { url: 'https://b.com' }), 9000),
  ]);
  const jobs = await listDLQJobs({ queue });
  assert.equal(jobs.length, 2);
  assert.equal(jobs[0].id, 'new');
  assert.equal(jobs[1].id, 'old');
});

test('replay: manuel atıf taraması temizlenmiş yükle origin kuyruğuna eklenir ve DLQ’dan silinir', async () => {
  const job = fakeJob('j1', parked(QUEUE_NAMES.CITATION, {
    tenantId: 't1', workspaceId: 'w1', trackerId: 'tr-old', usageReservationId: 'res-old', runsPerQuery: 3,
  }));
  const { queue, map } = makeFakeQueue([job]);
  const { calls, enqueuers, enqueueScheduledScan } = makeEnqueuers();

  const result = await replayDLQJob('j1', { queue, enqueuers, enqueueScheduledScan });

  assert.equal(calls.citation.length, 1);
  assert.equal(calls.citation[0].tenantId, 't1');
  assert.equal(calls.citation[0].workspaceId, 'w1');
  assert.equal(calls.citation[0].runsPerQuery, 3);
  assert.ok(calls.citation[0].usageReservationId);
  assert.equal(calls.scheduled.length, 0);
  assert.equal(result.newJobId, 'new-cit');
  assert.equal(map.has('j1'), false, 'başarılı replay sonrası DLQ’dan silinmeli');
});

test('replay: zamanlanmış tarama taze rezervasyon için enqueueScheduledScan’den geçer', async () => {
  const job = fakeJob('j2', parked(QUEUE_NAMES.CITATION, {
    tenantId: 't1', workspaceId: 'w1', competitorId: 'c1', scheduled: true, usageReservationId: 'res-old',
  }));
  const { queue, map } = makeFakeQueue([job]);
  const { calls, enqueuers, enqueueScheduledScan } = makeEnqueuers();

  const result = await replayDLQJob('j2', { queue, enqueuers, enqueueScheduledScan });

  assert.equal(calls.scheduled.length, 1);
  assert.equal(calls.citation.length, 0);
  assert.equal(calls.scheduled[0].tenantId, 't1');
  assert.equal(calls.scheduled[0].workspaceId, 'w1');
  assert.equal(calls.scheduled[0].competitorId, 'c1');
  assert.equal(calls.scheduled[0].enqueueScan, enqueuers[QUEUE_NAMES.CITATION]);
  assert.equal(result.scheduled, true);
  assert.equal(map.has('j2'), false);
});

test('replay: onboarding işi onboarding enqueuer’ına gider', async () => {
  const job = fakeJob('j3', parked(QUEUE_NAMES.ONBOARDING, { url: 'https://x.com', workspaceId: 'w1', trackerId: 'tr' }));
  const { queue } = makeFakeQueue([job]);
  const { calls, enqueuers, enqueueScheduledScan } = makeEnqueuers();

  await replayDLQJob('j3', { queue, enqueuers, enqueueScheduledScan });
  assert.equal(calls.onboarding.length, 1);
  assert.equal(calls.onboarding[0].url, 'https://x.com');
  assert.ok(calls.onboarding[0].usageReservationId);
});

test('replay: zamanlanmış tarama plan koşulu sağlanmıyorsa DLQ işi KORUNUR ve 409 atar', async () => {
  const job = fakeJob('j4', parked(QUEUE_NAMES.CITATION, { tenantId: 't1', workspaceId: 'w1', scheduled: true }));
  const { queue, map } = makeFakeQueue([job]);
  const { enqueuers } = makeEnqueuers();
  const enqueueScheduledScan = async () => null;

  await assert.rejects(
    replayDLQJob('j4', { queue, enqueuers, enqueueScheduledScan }),
    (err) => err.code === 'DLQ_REPLAY_SKIPPED' && err.statusCode === 409
  );
  assert.equal(map.has('j4'), true, 'replay atlanınca iş DLQ’da kalmalı');
});

test('replay: bilinmeyen origin kuyruğu 422 atar ve işi silmez', async () => {
  const job = fakeJob('j5', parked('mystery-queue', { tenantId: 't1' }));
  const { queue, map } = makeFakeQueue([job]);
  const { enqueuers, enqueueScheduledScan } = makeEnqueuers();

  await assert.rejects(
    replayDLQJob('j5', { queue, enqueuers, enqueueScheduledScan }),
    (err) => err.code === 'DLQ_UNKNOWN_ORIGIN' && err.statusCode === 422
  );
  assert.equal(map.has('j5'), true);
});

test('replay: olmayan iş 404 atar', async () => {
  const { queue } = makeFakeQueue([]);
  const { enqueuers, enqueueScheduledScan } = makeEnqueuers();
  await assert.rejects(
    replayDLQJob('nope', { queue, enqueuers, enqueueScheduledScan }),
    (err) => err.code === 'DLQ_JOB_NOT_FOUND' && err.statusCode === 404
  );
});

/* ─────────── DLQ ↔ "ATLANDI" SÖZLEŞMESİ (08-14, yeni tur incelemesi) ───────────
   Üç soru vardı: (a) plan yüzünden atlanan iş DLQ'ya düşüyor mu, (b) replay
   edilirse ne oluyor, (c) kota rezervasyonu ne oluyor. Ölçümler aşağıda. */

test('replay: plan Boost üretimini kapsamıyorsa 409 ve park edilmiş iş KORUNUR', async () => {
  prisma.__seed('workspace', [{ id: 'w-free', name: 'Free WS', plan: 'FREE' }]);
  prisma.__seed('tenant', [{ id: 't-free', name: 'T', url: 'https://t.example', workspaceId: 'w-free' }]);
  const job = fakeJob('j7', parked(QUEUE_NAMES.ASSET_GEN, {
    tenantId: 't-free', workspaceId: 'w-free', source: 'CONTENT_CHANGE',
  }));
  const { queue, map } = makeFakeQueue([job]);
  const { calls, enqueuers, enqueueScheduledScan } = makeEnqueuers();

  await assert.rejects(
    replayDLQJob('j7', { queue, enqueuers, enqueueScheduledScan }),
    (err) => err.code === 'DLQ_REPLAY_SKIPPED' && err.statusCode === 409,
  );
  assert.equal(calls.asset.length, 0, 'ESKİ KODDA KUYRUĞA GİRİYORDU: üreten sessizce atlıyor, DLQ kaydı siliniyordu');
  assert.equal(map.has('j7'), true, 'plan düzeltilince tekrar denenebilsin diye park KORUNMALI');
});

test('replay: plan açıkken Boost işi kuyruğa girer ve DLQ’dan silinir', async () => {
  prisma.__seed('tenant', [{ id: 't-pro', name: 'T', url: 'https://t2.example', workspaceId: 'w1' }]);
  const job = fakeJob('j8', parked(QUEUE_NAMES.ASSET_GEN, {
    tenantId: 't-pro', workspaceId: 'w1', source: 'CONTENT_CHANGE',
  }));
  const { queue, map } = makeFakeQueue([job]);
  const { calls, enqueuers, enqueueScheduledScan } = makeEnqueuers();

  const result = await replayDLQJob('j8', { queue, enqueuers, enqueueScheduledScan });
  assert.equal(calls.asset.length, 1);
  assert.equal(result.newJobId, 'new-ast');
  assert.equal(map.has('j8'), false);
});

test('replay: Boost işi REZERVASYON ALMAZ (kotanın tek sahibi üreten)', async () => {
  prisma.__seed('tenant', [{ id: 't-pro2', name: 'T', url: 'https://t3.example', workspaceId: 'w1' }]);
  const job = fakeJob('j9', parked(QUEUE_NAMES.ASSET_GEN, { tenantId: 't-pro2', workspaceId: 'w1' }));
  const { queue } = makeFakeQueue([job]);
  const { calls, enqueuers, enqueueScheduledScan } = makeEnqueuers();
  const rezervasyonlar = [];

  await replayDLQJob('j9', {
    queue,
    enqueuers,
    enqueueScheduledScan,
    reserveUsage: async (args) => { rezervasyonlar.push(args); return { id: 'rez-1' }; },
  });

  assert.equal(rezervasyonlar.length, 0, 'ÇİFT REZERVASYON UYARISI: kota `boostUretimKapisi`de rezerve ediliyor');
  assert.equal(calls.asset[0].usageReservationId, undefined);
  assert.equal(await prisma.usageReservation.count(), 0);
});

test('replay: park edilmiş içerik-değişikliği işi İZLEME KAYDI oluşturur', async () => {
  prisma.__seed('tenant', [{ id: 't-ctx', name: 'T', url: 'https://t4.example', workspaceId: 'w1' }]);
  /* Park edilmiş yük, `contentMonitor`ün gerçekten gönderdiği NESNE bağlamı
     taşıyor. Gerçek `enqueueAssetGeneration` ile replay ediliyor; eski kodda
     `createTracker` bu nesnede sessizce null dönüyordu (bkz.
     `test/izleme-baglami-tip-kapisi.test.js`), yani replay edilen iş izlemede
     hiç görünmüyordu. */
  const job = fakeJob('j10', parked(QUEUE_NAMES.ASSET_GEN, {
    tenantId: 't-ctx',
    workspaceId: 'w1',
    source: 'CONTENT_CHANGE',
    trackerId: 'eski-tracker',
    context: { reason: 'website-content-changed', changedPages: ['/'] },
  }));
  const { queue } = makeFakeQueue([job]);
  const eklenen = [];
  const assetQueue = {
    getDeduplicationJobId: async () => null,
    add: async (_ad, data) => ({ id: `ast-${eklenen.push(data)}`, data }),
    getJob: async (id) => ({ id, data: eklenen[eklenen.length - 1] }),
  };
  const { enqueuers, enqueueScheduledScan } = makeEnqueuers();
  enqueuers[QUEUE_NAMES.ASSET_GEN] = (data) => enqueueAssetGeneration(data, { queue: assetQueue });

  await replayDLQJob('j10', { queue, enqueuers, enqueueScheduledScan });

  const izleyiciler = prisma.jobQueueTracker.rows;
  assert.equal(izleyiciler.length, 1, 'ESKİ KODDA 0: replay edilen iş "Son işlemler"de hiç görünmüyordu');
  assert.equal(izleyiciler[0].context, 'website-content-changed');
  assert.equal(eklenen[0].trackerId, izleyiciler[0].id, 'yeni izleyici işe bağlanmalı');
  assert.notEqual(eklenen[0].trackerId, 'eski-tracker', 'eski tracker temizlenmeli (PAUSED kalır)');
});

test('ÖLÇÜM: plan yüzünden atlanan Boost işi FIRLATMIYOR → DLQ yoluna hiç girmiyor', async () => {
  /* DLQ'ya park eden TEK yol `worker.js`in devre-kesici dalları ve ikisi de
     işlemcinin FIRLATMASINA bağlı. Atlama fırlatmıyorsa park da yok, yani
     "atlandı" ile "park edildi" kümeleri kesişmiyor. Ölçüm: gerçek işlemci,
     FREE workspace, sahte LLM. */
  const { processAssetGeneration } = await import('../../services/queue/processors/assetGenerationProcessor.js');
  prisma.__seed('workspace', [{ id: 'w-free2', name: 'Free', plan: 'FREE' }]);
  prisma.__seed('tenant', [{
    id: 't-free2', name: 'T', url: 'https://t5.example', workspaceId: 'w-free2',
    industryKeywords: ['geo'], trackedQueries: ['geo ajansı'], isActive: true,
  }]);

  const sonuc = await processAssetGeneration(
    { data: { tenantId: 't-free2', source: 'CONTENT_CHANGE' } },
    { tenantLock: async (_t, fn) => fn(), llmsTxtFn: async () => ({ markdown: '# x', content: null }) },
  );

  assert.match(sonuc.skipped, /plan/i, 'atlama sebebi dize olarak dönmeli');
  assert.equal(sonuc.skipKod, 'PLAN');
  assert.equal(sonuc.boostRunId, null, 'üretim YAPILMAMALI');
  assert.equal(await prisma.boostRun.count(), 0);
  assert.equal(await prisma.usageReservation.count(), 0, 'reddedilen iş rezervasyon bırakmamalı');
});

test('discard: işi siler; olmayan iş 404 atar', async () => {
  const job = fakeJob('j6', parked(QUEUE_NAMES.COMPARISON, { tenantId: 't1' }));
  const { queue, map } = makeFakeQueue([job]);

  const result = await discardDLQJob('j6', { queue });
  assert.equal(result.dlqJobId, 'j6');
  assert.equal(map.has('j6'), false);

  await assert.rejects(
    discardDLQJob('j6', { queue }),
    (err) => err.code === 'DLQ_JOB_NOT_FOUND' && err.statusCode === 404
  );
});

test('HER KUYRUK replay haritasinda var (kuyruk eklenip harita unutulmasin)', () => {
  /* ⚠️⚠️ 08-17'de OLCULDU: `studio-writer-queue` haritada YOKTU. Devre kesici o
     kuyrugun isini park edince replay `DLQ_UNKNOWN_ORIGIN` (422) veriyor ve is
     BIR DAHA calistirilamiyordu. O kuyruk bilerek `attempts: 1`, yani isin tek
     sansi vardi; park edilen is 30 gun sonra retention ile siliniyor ve
     kullanicinin odedigi icerik uretimi hic yapilmadan kayboluyordu.
     `dlq.js`in kendi yorumu bu hatayi ISMEN tarif ediyordu ama kimse haritayi
     kuyruk listesiyle KARSILASTIRMIYORDU: uyari yazmak yetmiyor, esitleyen bir
     test gerekiyor.
     ⚠️ Bu testin degeri bugunku eksigi bulmakta degil, BIR SONRAKI kuyrugu
        yakalamakta. */
  /* ⚠️ KAYNAK TARANIYOR: `DEFAULT_DEPS` disa aktarilmiyor (ve aktarilmasi da
     gerekmiyor, ic detay). Bu depodaki diger yapisal nobetciler de ayni usluda:
     iki listeyi METIN olarak esitliyoruz. */
  const kok = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const dlqKaynak = readFileSync(path.join(kok, 'services/queue/dlq.js'), 'utf8');
  const enqueuersBlok = dlqKaynak.slice(dlqKaynak.indexOf('enqueuers: {'), dlqKaynak.indexOf('enqueueScheduledScan'));
  const haritadakiler = [...enqueuersBlok.matchAll(/QUEUE_NAMES\.(\w+)\]/g)].map((m) => m[1]).sort();
  /* ⚠️ `DLQ` MUAF ve bu gerçek bir istisna: park alanının KENDİSİ, oraya replay
     edilmez. Muafiyeti listelemek, sessizce dışarıda bırakmaktan iyi; yarın
     başka bir kuyruk "zaten çalışmıyor" diye atlanırsa burada gerekçesiyle
     görünmek zorunda kalır. */
  const MUAF = ['DLQ'];
  const tumKuyruklar = Object.keys(QUEUE_NAMES).filter((k) => !MUAF.includes(k)).sort();

  const eksik = tumKuyruklar.filter((q) => !haritadakiler.includes(q));
  assert.deepEqual(
    eksik,
    [],
    'su kuyruklarin park edilmis isleri replay EDILEMEZ (DLQ_UNKNOWN_ORIGIN):\n  ' + eksik.join('\n  '),
  );

  // Ters yon: haritada olup artik var olmayan kuyruk da temizlenmeli.
  const fazla = haritadakiler.filter((q) => !tumKuyruklar.includes(q));
  assert.deepEqual(fazla, [], 'haritada var olmayan kuyruk kalmis: ' + fazla.join(', '));
});
