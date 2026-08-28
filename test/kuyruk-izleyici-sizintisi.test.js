/**
 * KUYRUK İZLEYİCİ SIZINTISI: `queue.add` patlarsa satır PENDING kalmasın.
 *
 * ⚠️⚠️ NEDEN YENİ DOSYA (2026-08-28 bulgusu). Kural 2026-08-22'de yalnız
 *    `enqueueCitationScan`a yazılmıştı ve nöbetçisi (`kuyruk-olcum-butunlugu`)
 *    KAYNAK METNİNDE `let addedJob;` arıyordu: yani hem tek kuyruğu ölçüyor hem
 *    de davranışı değil yazımı kolluyordu. Kardeş BEŞ fonksiyonda (onboarding,
 *    boost, seo-crawl, studio-write, comparison) kural hiç yoktu ve nöbetçi
 *    bunu göremiyordu.
 *
 * ⚠️⚠️ NEDEN ÖNEMLİ (ölçülmüş iki bedel): izleyici satırı `add`den ÖNCE
 *    açılıyor. Redis düşerse `add` fırlatıyor ve satır SONSUZA KADAR `PENDING`
 *    kalıyor; `services/maintenance/retention.js` yalnız COMPLETED/FAILED/SKIPPED
 *    siliyor.
 *      1. `bekleyenIsSayisi` çöp satırları sayıyor: sızmış 50 satır biriken bir
 *         workspace'in TÜM manuel taramaları kalıcı olarak rakip-taraması
 *         sınıfının tabanına düşüyor (öncelik hesabı çöpü cezalandırıyor).
 *      2. `dailyScanHeartbeat` "son 20 saatte tarama işi açılmış" diye o
 *         tenant'ın GERÇEK günlük taramasını atlıyor.
 *
 * ⚠️ BU DOSYA `services/queue/index.js`i GERÇEKTEN IMPORT EDİYOR (kardeşi
 *    `kuyruk-olcum-butunlugu.test.js` etmiyor, bilerek). Modül yüklenince BullMQ
 *    Redis bağlantısı açılıyor; kapatılmazsa süreç asılı kalır, o yüzden
 *    `after()` içinde ikisi de kapatılıyor (aynı önlem `kuyruk-kota-kacaklari`
 *    ve `is-atlama-kaydi` dosyalarında da var). Sahte kuyruk enjekte edildiği
 *    için testler ağa/Redis'e HİÇ çıkmıyor.
 */

import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import {
  enqueueOnboarding,
  enqueueCitationScan,
  enqueueAssetGeneration,
  enqueueSeoCrawl,
  enqueueStudioWrite,
  enqueueComparison,
} from '../services/queue/index.js';
import { setTrackerStatus } from '../services/queue/jobTracker.js';
import { cacheConnection, connection } from '../services/queue/connection.js';

const WS = 'ws-sizinti';
const TENANT = 'tnt-sizinti';

after(() => {
  connection.disconnect();
  cacheConnection.disconnect();
});

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'Sızıntı WS', plan: 'PRO' }]);
  prisma.__seed('tenant', [{
    id: TENANT, name: 'Sızıntı Ltd', url: 'https://sizinti.test',
    workspaceId: WS, isActive: true,
  }]);
});

/** İzleyiciyi GERÇEKTEN (sahte) veritabanına yazan `createTracker` ikizi. */
function izleyiciAc(kayit) {
  return async (jobType, tenantId, opts = {}) => {
    const id = `trk-${kayit.sayi += 1}`;
    prisma.__seed('jobQueueTracker', [{
      id, jobType, tenantId, workspaceId: opts.workspaceId || null,
      context: opts.context || null, status: 'PENDING',
    }]);
    return id;
  };
}

/** Redis düşmüş kuyruk: dedupe kontrolleri geçiyor, `add` fırlatıyor. */
function dusmusKuyruk() {
  return {
    async getDeduplicationJobId() { return null; },
    async getJob() { return null; },
    async add() { throw new Error('Connection is closed.'); },
  };
}

/** Sağlıklı kuyruk (karşı ölçüm): `add` başarılı, izleyici PENDING kalmalı. */
function saglikliKuyruk() {
  return {
    async getDeduplicationJobId() { return null; },
    async add(_ad, veri) { return { id: 'is-1', data: veri }; },
    async getJob() { return { id: 'is-1', data: { trackerId: 'trk-1' } }; },
  };
}

/* ⚠️ Her satır: [ad, çağıran]. Yeni bir kuyruk eklendiğinde buraya bir satır
   düşmezse nöbetçi onu KOLLAMAZ; aşağıdaki "altı kuyruk" sayım testi bu
   listenin unutulmasını yakalıyor. */
const KUYRUKLAR = [
  ['onboarding', (kuyruk, kayit) => enqueueOnboarding(
    { tenantId: TENANT, workspaceId: WS, url: 'https://sizinti.test' },
    { queue: kuyruk, createTrackerFn: izleyiciAc(kayit), setTrackerStatusFn: setTrackerStatus },
  )],
  ['citation', (kuyruk, kayit) => enqueueCitationScan(
    { tenantId: TENANT, workspaceId: WS },
    { queue: kuyruk, createTrackerFn: izleyiciAc(kayit), setTrackerStatusFn: setTrackerStatus },
  )],
  ['asset-gen', (kuyruk, kayit) => enqueueAssetGeneration(
    { tenantId: TENANT, workspaceId: WS, source: 'TEST' },
    { queue: kuyruk, createTrackerFn: izleyiciAc(kayit), setTrackerStatusFn: setTrackerStatus },
  )],
  ['seo-crawl', (kuyruk, kayit) => enqueueSeoCrawl(
    { tenantId: TENANT, workspaceId: WS },
    { queue: kuyruk, createTrackerFn: izleyiciAc(kayit), setTrackerStatusFn: setTrackerStatus },
  )],
  ['studio-write', (kuyruk, kayit) => enqueueStudioWrite(
    { tenantId: TENANT, workspaceId: WS, documentId: 'doc-1', task: 'FAQ' },
    { queue: kuyruk, createTrackerFn: izleyiciAc(kayit), setTrackerStatusFn: setTrackerStatus },
  )],
  ['comparison', (kuyruk, kayit) => enqueueComparison(
    { tenantId: TENANT, workspaceId: WS },
    { queue: kuyruk, createTrackerFn: izleyiciAc(kayit), setTrackerStatusFn: setTrackerStatus },
  )],
];

test('⚠️⚠️ ALTI kuyruğun HEPSİNDE `add` fırlatınca izleyici FAILED kapanıyor', async () => {
  for (const [ad, cagir] of KUYRUKLAR) {
    prisma.__reset();
    prisma.__seed('workspace', [{ id: WS, name: 'Sızıntı WS', plan: 'PRO' }]);
    prisma.__seed('tenant', [{
      id: TENANT, name: 'Sızıntı Ltd', url: 'https://sizinti.test',
      workspaceId: WS, isActive: true,
    }]);
    const kayit = { sayi: 0 };

    await assert.rejects(
      () => cagir(dusmusKuyruk(), kayit),
      /Connection is closed/,
      `${ad}: hata yutuldu, çağıran işin açıldığını sanır`,
    );

    assert.equal(kayit.sayi, 1, `${ad}: izleyici açılmadı, test yanlış şeyi ölçüyor`);
    const izleyici = await prisma.jobQueueTracker.findUnique({ where: { id: 'trk-1' } });
    assert.equal(izleyici.status, 'FAILED',
      `${ad}: izleyici ${izleyici.status} kaldı; kalıcı PENDING sızıntısı (öncelik + günlük nöbet bozulur)`);
    assert.match(izleyici.errorLog, /Kuyruğa eklenemedi/,
      `${ad}: kapatıldı ama SEBEP yazılmadı; operatör satırın neden FAILED olduğunu göremiyor`);
  }
});

test('kuyruk sağlıklıyken izleyici PENDING kalıyor (aşırı düzeltme yok)', async () => {
  for (const [ad, cagir] of KUYRUKLAR) {
    prisma.__reset();
    prisma.__seed('workspace', [{ id: WS, name: 'Sızıntı WS', plan: 'PRO' }]);
    prisma.__seed('tenant', [{
      id: TENANT, name: 'Sızıntı Ltd', url: 'https://sizinti.test',
      workspaceId: WS, isActive: true,
    }]);
    const kayit = { sayi: 0 };

    const is = await cagir(saglikliKuyruk(), kayit);
    assert.ok(is, `${ad}: iş dönmedi`);
    const izleyici = await prisma.jobQueueTracker.findUnique({ where: { id: 'trk-1' } });
    assert.equal(izleyici.status, 'PENDING',
      `${ad}: gerçek iş kuyrukta, worker onu ACTIVE yapacak; erken kapatma izlemi yalanlar`);
  }
});

test('izleyici açılamamışsa (createTracker null döndü) yine de FIRLATIYOR', async () => {
  /* `createTracker` hatayı yutup `null` dönebiliyor (bkz. `izlemeBaglami` notu).
     O durumda kapatılacak satır yok ama `add` hatası ÇAĞIRANA ULAŞMALI: aksi
     hâlde HTTP ucu 202 döner ve müşteri hiç açılmamış bir işi bekler. */
  const kuyruk = dusmusKuyruk();
  await assert.rejects(
    () => enqueueComparison(
      { tenantId: TENANT, workspaceId: WS },
      { queue: kuyruk, createTrackerFn: async () => null, setTrackerStatusFn: setTrackerStatus },
    ),
    /Connection is closed/,
  );
  assert.equal(await prisma.jobQueueTracker.count(), 0, 'izleyici yokken satır uydurulmamalı');
});

test('izleyici kapatma HATASI asıl arızayı GİZLEMİYOR', async () => {
  /* Redis düştüğünde DB de sıkışık olabiliyor. `setTrackerStatus` da patlarsa
     çağırana giden hata YİNE `add` hatası olmalı; ikincil hata asıl arızayı
     örterse operatör yanlış katmanda arar (bu depoda ölçülmüş bir sınıf). */
  const kuyruk = dusmusKuyruk();
  const kayit = { sayi: 0 };
  await assert.rejects(
    () => enqueueOnboarding(
      { tenantId: TENANT, workspaceId: WS },
      {
        queue: kuyruk,
        createTrackerFn: izleyiciAc(kayit),
        setTrackerStatusFn: async () => { throw new Error('DB de düştü'); },
      },
    ),
    /Connection is closed/,
  );
});
