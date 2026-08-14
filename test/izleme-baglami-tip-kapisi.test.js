/**
 * ÖLÇÜLMÜŞ BUG: `JobQueueTracker.context` (`String?`) kolonuna NESNE yazılıyordu,
 * yani nöbetin açtığı Boost işlerinin izleme kaydı HİÇ OLUŞMUYORDU.
 *
 * ÖLÇÜM (bu turda, yerel Postgres 16 + GERÇEK @prisma/client, dış servis yok):
 *   scratch DB `okami_olcum_tmp` üstünde gerçek `createTracker` koşturuldu.
 *     context 'ONBOARDING' (dize) → trackerId=cmst91cit…  · tabloda 1 satır
 *     context {reason:'website-content-changed', addedPages:['/a']} (nesne)
 *                                → trackerId=null        · tabloda YİNE 1 satır
 *     ham hata: PrismaClientValidationError · "Argument `context`: Invalid value
 *               provided. Expected String or Null, provided Object."
 *   `createTracker` hatayı yutup `null` döndüğü için zincir sessizce kopuyordu:
 *     - `JobQueueTracker` satırı yok  → panel "Son işlemler" o işi HİÇ görmüyor,
 *     - iş verisine `trackerId:null` gidiyor → iş plan/kota yüzünden atlandığında
 *       `ATLANDI::KOD::sebep` damgası yazılacak satır da yok,
 *     - `enqueueAssetGeneration`ın tekilleştirme dalı da (`if (trackerId …)`) ölü.
 *   Nesne geçiren iki GERÇEK çağıran: `services/boost/contentMonitor.js`
 *   (CONTENT_CHANGE) ve `services/analytics/trendEngine.js` (AUTO_REBOOST).
 *
 * ⚠️⚠️ NEDEN BU TESTTE "TİP KAPISI" VAR: sahte Prisma (`test/helpers/fakePrisma.js`)
 *    tip doğrulamıyor, nesneyi mutlu mesut saklıyor. Yani sınıfı ağsız yakalamanın
 *    tek yolu, ölçülen gerçek hatayı taklit eden bir kapı takmak. Kapı yalnız bu
 *    dosyada; uygulama kodunda karşılığı yok.
 * ⚠️ `prisma-json-null.test.js` bu sınıfın AYNASINI (Json? kolona düz null)
 *    kolluyor. İkisi birlikte "kolon tipi ile yazılan değer uyuşmuyor" ailesini
 *    kapatıyor.
 */

import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { createTracker } from '../services/queue/jobTracker.js';
import { enqueueAssetGeneration, izlemeBaglami } from '../services/queue/index.js';
import { cacheConnection, connection } from '../services/queue/connection.js';

after(() => {
  connection.disconnect();
  cacheConnection.disconnect();
});

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: 'ws-izleme', name: 'İzleme WS', plan: 'PRO' }]);
  prisma.__seed('tenant', [{
    id: 'tnt-izleme', name: 'İzleme', url: 'https://izleme.test', workspaceId: 'ws-izleme', isActive: true,
  }]);
});

/**
 * Gerçek Prisma'nın ölçülen davranışını taklit eder: `String?` kolona dize/null
 * dışında bir şey gelirse fırlatır (mesaj birebir ölçülen metin).
 */
function tipKapisiTak() {
  const tablo = prisma.jobQueueTracker;
  // ⚠️ `bind` şart: `create` prototip metodu, `this` olmadan çağrılırsa patlar.
  const gercek = tablo.create.bind(tablo);
  tablo.create = async (args) => {
    const deger = args?.data?.context;
    if (deger !== null && deger !== undefined && typeof deger !== 'string') {
      const err = new Error(
        'Invalid `prisma.jobQueueTracker.create()` invocation:\n\n'
        + 'Argument `context`: Invalid value provided. '
        + `Expected String or Null, provided ${Array.isArray(deger) ? 'List' : (typeof deger === 'object' ? 'Object' : 'Int')}.`,
      );
      err.name = 'PrismaClientValidationError';
      throw err;
    }
    return gercek(args);
  };
  return () => { delete tablo.create; }; // prototip metoduna geri dön
}

/** contentMonitor'ün GERÇEKTEN geçirdiği şekil (services/boost/contentMonitor.js). */
const ICERIK_DEGISTI_BAGLAMI = {
  reason: 'website-content-changed',
  previousContentHash: 'hash-eski',
  siteContentHash: 'hash-yeni',
  addedPages: ['/hizmetler'],
  changedPages: ['/'],
  removedPages: [],
};

/** trendEngine.strategicReboost'un geçirdiği şekil (services/analytics/trendEngine.js). */
const RE_BOOST_BAGLAMI = {
  reason: 'content-gap',
  semanticSimilarityScore: 0.31,
  strategistKeywords: ['rize çiçekçi'],
  targetQueries: ['rize çiçek siparişi'],
  boostPolicy: { reason: 'no_recent_run', evaluatedAt: '2026-08-14T00:00:00.000Z', matchedRunId: null },
};

function sahteKuyruk() {
  const eklenen = [];
  return {
    eklenen,
    queue: {
      getDeduplicationJobId: async () => null,
      add: async (_ad, data) => ({ id: `job-${eklenen.push(data)}`, data }),
      getJob: async (id) => ({ id, data: eklenen[eklenen.length - 1] }),
    },
  };
}

/* ───────────────────── SINIFIN KENDİSİ (ölçümün aynası) ───────────────────── */

test('ÖLÇÜM AYNASI: String? kolona nesne → createTracker null döner, satır yazılmaz', async () => {
  const geriAl = tipKapisiTak();
  try {
    const dizeIle = await createTracker('ASSET_GEN', 'tnt-izleme', { context: 'ONBOARDING' });
    assert.ok(dizeIle, 'dize bağlam normal çalışmalı');
    assert.equal(prisma.jobQueueTracker.rows.length, 1);

    const nesneIle = await createTracker('ASSET_GEN', 'tnt-izleme', { context: { reason: 'x' } });
    assert.equal(nesneIle, null, 'gerçek Prisma bunu reddediyor; createTracker hatayı yutuyor');
    assert.equal(prisma.jobQueueTracker.rows.length, 1, 'satır sayısı ARTMAMALI (kayıt hiç oluşmadı)');
  } finally {
    geriAl();
  }
});

/* ─────────────────── DÜZELTME: enqueue artık dize normalize ediyor ─────────────────── */

test('içerik değişikliği Boost işi izleme kaydı OLUŞTURUYOR (eski kodda oluşmuyordu)', async () => {
  const geriAl = tipKapisiTak();
  const { queue } = sahteKuyruk();
  try {
    const job = await enqueueAssetGeneration({
      tenantId: 'tnt-izleme',
      workspaceId: 'ws-izleme',
      source: 'CONTENT_CHANGE',
      context: ICERIK_DEGISTI_BAGLAMI,
    }, { queue });

    const satirlar = prisma.jobQueueTracker.rows;
    assert.equal(satirlar.length, 1, 'ESKİ KODDA 0 SATIR: nesne bağlam createTracker\'ı sessizce düşürüyordu');
    assert.equal(satirlar[0].context, 'website-content-changed');
    assert.equal(satirlar[0].jobType, 'ASSET_GEN');
    assert.equal(satirlar[0].workspaceId, 'ws-izleme');
    assert.equal(satirlar[0].status, 'PENDING');
    assert.equal(job.data.trackerId, satirlar[0].id, 'iş verisi izleyiciyi taşımalı (atlama damgası oraya yazılıyor)');
  } finally {
    geriAl();
  }
});

test('otonom re-boost (trend motoru) izleme kaydı OLUŞTURUYOR', async () => {
  const geriAl = tipKapisiTak();
  const { queue } = sahteKuyruk();
  try {
    await enqueueAssetGeneration({
      tenantId: 'tnt-izleme',
      workspaceId: 'ws-izleme',
      variation: true,
      source: 'AUTO_REBOOST',
      context: RE_BOOST_BAGLAMI,
    }, { queue });

    assert.equal(prisma.jobQueueTracker.rows.length, 1);
    assert.equal(prisma.jobQueueTracker.rows[0].context, 'content-gap');
  } finally {
    geriAl();
  }
});

test('bağlamsız iş (onboarding kaynaklı asset) kaynağı yazıyor, düşmüyor', async () => {
  const geriAl = tipKapisiTak();
  const { queue } = sahteKuyruk();
  try {
    await enqueueAssetGeneration({ tenantId: 'tnt-izleme', workspaceId: 'ws-izleme', source: 'ONBOARDING' }, { queue });
    assert.equal(prisma.jobQueueTracker.rows.length, 1);
    assert.equal(prisma.jobQueueTracker.rows[0].context, 'ONBOARDING');
  } finally {
    geriAl();
  }
});

/* ────────── ÜRÜN ETKİSİ: "ATLANDI" SÖZLEŞMESİ BU BUG YÜZÜNDEN ÖLÜYDÜ ────────── */

test('plan yüzünden atlanan nöbet Boost\'u panelin "Son işlemler" listesinde ATLANDI görünüyor', async () => {
  /* Zincir: nöbet nesne bağlamıyla iş açar → izleyici oluşur → üreten plan
     kapısında atlar (fırlatmaz) → worker `markTrackerFinished` ile atlama damgasını
     yazar → `GET /api/dashboard/operations` bunu HATA DEĞİL ATLAMA olarak gösterir.
     ⚠️ ESKİ KODDA ZİNCİRİN İLK HALKASI KOPUKTU: izleyici hiç oluşmadığı için
        `trackerId` null gidiyordu, damga yazılacak satır yoktu ve iş listede HİÇ
        görünmüyordu. Yani bir önceki turda eklenen "atlandı" sözleşmesi tam da
        onu en çok gerektiren iki yolda (CONTENT_CHANGE, AUTO_REBOOST) ölüydü. */
  const { processAssetGeneration } = await import('../services/queue/processors/assetGenerationProcessor.js');
  const { markTrackerFinished } = await import('../services/queue/jobTracker.js');
  const { operations } = await import('../controllers/dashboardController.js');
  const { mockReq, mockRes } = await import('./helpers/http.js');

  prisma.__reset();
  prisma.__seed('workspace', [{ id: 'ws-free', name: 'Free WS', plan: 'FREE' }]);
  prisma.__seed('tenant', [{
    id: 'tnt-free', name: 'Free İşletme', url: 'https://free.test', workspaceId: 'ws-free',
    industryKeywords: ['geo'], trackedQueries: ['geo ajansı'], isActive: true,
  }]);

  const geriAl = tipKapisiTak();
  const { queue } = sahteKuyruk();
  let job;
  try {
    job = await enqueueAssetGeneration({
      tenantId: 'tnt-free',
      workspaceId: 'ws-free',
      source: 'CONTENT_CHANGE',
      context: ICERIK_DEGISTI_BAGLAMI,
    }, { queue });
  } finally {
    geriAl();
  }
  assert.ok(job.data.trackerId, 'ESKİ KODDA null: zincirin geri kalanı buradan kopuyordu');

  const sonuc = await processAssetGeneration(
    { data: job.data },
    { tenantLock: async (_t, fn) => fn(), llmsTxtFn: async () => ({ markdown: '# x', content: null }) },
  );
  assert.match(sonuc.skipped, /plan/i);
  await markTrackerFinished(job.data.trackerId, { tenantId: 'tnt-free', result: sonuc });

  const res = mockRes();
  await operations(mockReq({ user: { role: 'CLIENT', workspaceId: 'ws-free' }, method: 'GET' }), res);
  const kayit = res.body.operations.find((o) => o.id === job.data.trackerId);

  assert.ok(kayit, 'ESKİ KODDA LİSTE BOŞTU: iş hiç görünmüyordu');
  assert.equal(kayit.outcome, 'SKIPPED');
  assert.equal(kayit.skipped, true);
  assert.equal(kayit.skipCode, 'PLAN');
  assert.equal(kayit.hasError, false, 'plan kararı KIRMIZI HATA olarak basılmamalı');
  assert.equal(kayit.context, 'website-content-changed', 'işin neden açıldığı okunabilir olmalı');
  assert.equal(await prisma.boostRun.count(), 0, 'üretim yapılmadı');
});

/* ─────────────────────────── NORMALİZE KURALI ─────────────────────────── */

test('izlemeBaglami: her girdi için DİZE ya da null döner', () => {
  // Dize bağlam aynen korunur (mevcut sözlük: ONBOARDING/FIRST_SCAN/MANUAL_SCAN…).
  assert.equal(izlemeBaglami({ context: 'FIRST_SCAN' }), 'FIRST_SCAN');
  assert.equal(izlemeBaglami({ context: '  MANUAL_SCAN  ' }), 'MANUAL_SCAN');
  // Nesne → reason.
  assert.equal(izlemeBaglami({ context: { reason: 'content-gap' } }), 'content-gap');
  // reason'ı olmayan nesne → source'a düşer.
  assert.equal(izlemeBaglami({ context: { targetQueries: ['a'] }, source: 'AUTO_REBOOST' }), 'AUTO_REBOOST');
  // Dizi/sayı da nesne sayılır; reason yok → source.
  assert.equal(izlemeBaglami({ context: ['a'], source: 'CONTENT_CHANGE' }), 'CONTENT_CHANGE');
  assert.equal(izlemeBaglami({ context: 42, source: 'CONTENT_CHANGE' }), 'CONTENT_CHANGE');
  // Hiçbiri yoksa null (kolon nullable).
  assert.equal(izlemeBaglami({}), null);
  assert.equal(izlemeBaglami({ context: {} }), null);
  assert.equal(izlemeBaglami({ context: '   ' }), null);
  // Uzun sebep indeksi şişirmesin.
  assert.equal(izlemeBaglami({ context: { reason: 'x'.repeat(500) } }).length, 120);
});

test('nöbetin ürettiği HER bağlam şekli tip kapısından geçiyor', () => {
  for (const veri of [
    { context: ICERIK_DEGISTI_BAGLAMI, source: 'CONTENT_CHANGE' },
    { context: RE_BOOST_BAGLAMI, source: 'AUTO_REBOOST', variation: true },
    { source: 'ONBOARDING' },
    { context: null },
    { context: undefined, source: undefined },
  ]) {
    const deger = izlemeBaglami(veri);
    assert.ok(deger === null || typeof deger === 'string', JSON.stringify(veri));
  }
});
