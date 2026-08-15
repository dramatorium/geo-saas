/**
 * "ATLANDI" kaydı: plan/kota kararıyla hiç üretilmemiş iş, izlemede
 * "başarıyla tamamlandı" gibi görünmemeli, HATA olarak da basılmamalı.
 *
 * ⚠️⚠️ BULGU (08-14 dördüncü tur, devralınan madde): Boost üretimi plan/kota
 *    kapısının arkasına alındığında reddedilen iş bilerek FIRLATMIYOR
 *    (`attempts:5` beş kez tekrarlamasın). Sonuç: BullMQ işi başarıyla biter,
 *    worker izleyiciye düz **COMPLETED** yazar. Yani hiç üretim yapılmamış hafta,
 *    üretim yapılmış haftadan ayırt edilemiyordu. Önceki tur bunu `errorLog`a
 *    yazmayı bilerek reddetti (o alan hata kanalı); dördüncü tur damgalı bir not +
 *    API sınırında ayrıştırma ile çözdü.
 *
 * ⚠️⚠️ BEŞİNCİ TUR (şema açıldı): kayıt artık `JobStatus.SKIPPED` +
 *    `JobQueueTracker.skipCode` / `skipReason` kolonlarında. `errorLog` damgası
 *    GEÇİCİ KÖPRÜ olarak yazılmaya devam ediyor, tek nedeni
 *    `controllers/dashboardController.js`in `atlamaCoz(j.errorLog)` çağrısı
 *    (o dosya bu turda başka bir ajanda). Aşağıda İKİ YOL DA kilitli:
 *    kolonlardan okuma (yeni satırlar) ve damgadan okuma (migration ÖNCESİ
 *    yazılmış satırlar; onlarda kolonlar NULL).
 *
 * ⚠️ Aşağıdaki testlerin çoğu ESKİ KODDA DÜŞER: `outcome`/`skipped`/`skipCode`
 *    alanları yoktu, tekilleştirme notu `hasError: true` üretiyordu ve atlanan iş
 *    COMPLETED yazılıyordu.
 */

import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import {
  ATLAMA_DURUMU,
  ATLAMA_KODLARI,
  atlamaAlanlari,
  atlamaCoz,
  atlamaKodu,
  atlamaNotu,
  sonucAtlamasi,
} from '../services/queue/jobSkip.js';
import { markTrackerFinished, setTrackerStatus } from '../services/queue/jobTracker.js';
import { processAssetGeneration } from '../services/queue/processors/assetGenerationProcessor.js';
import { boostUretimKapisi } from '../services/boost/boostQuota.js';
import { autoGenerateContentDrafts } from '../services/content/contentDrafts.js';
import { USAGE_OPERATIONS } from '../services/billing/usageService.js';
import { operations } from '../controllers/dashboardController.js';
import { mockReq, mockRes } from './helpers/http.js';
import { cacheConnection, connection } from '../services/queue/connection.js';

const WS = 'ws-atlama';
const TENANT = 'tnt-atlama';
const AY = new Date().toISOString().slice(0, 7);
const gecirLock = async (_tenantId, fn) => fn();
const sahteLlmsTxt = async (tenant) => ({ markdown: `# ${tenant.name}`, content: null });

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'Atlama WS', plan: 'FREE' }]);
  prisma.__seed('tenant', [{
    id: TENANT,
    name: 'Atlama İşletme',
    url: 'https://atlama.test',
    workspaceId: WS,
    industryKeywords: ['geo'],
    trackedQueries: ['geo ajansı'],
    isActive: true,
  }]);
});

after(() => {
  connection.disconnect();
  cacheConnection.disconnect();
});

/* ─────────────── KOD TÜRETME: GERÇEK KAPI DİZELERİYLE KİLİTLİ ─────────────── */

test('kod türetme, Boost kapısının GERÇEK sebep dizeleriyle eşleşiyor', async () => {
  const planKapali = await boostUretimKapisi(TENANT, { source: 'CONTENT_CHANGE' });
  assert.equal(planKapali.izinli, false);
  assert.equal(atlamaKodu(planKapali.sebep), ATLAMA_KODLARI.PLAN, planKapali.sebep);

  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  for (let i = 0; i < 30; i += 1) {
    await prisma.usageEvent.create({
      data: {
        workspaceId: WS, operation: USAGE_OPERATIONS.BOOST_RUN, periodKey: AY,
        amount: 1, reason: 'kullanıldı', reservationId: `ra${i}`,
      },
    });
  }
  const kotaDolu = await boostUretimKapisi(TENANT, { source: 'CONTENT_CHANGE' });
  assert.equal(kotaDolu.izinli, false);
  assert.equal(atlamaKodu(kotaDolu.sebep), ATLAMA_KODLARI.KOTA, kotaDolu.sebep);
});

test('kod türetme, autopilot taslak kapısının GERÇEK sebep dizesiyle eşleşiyor', async () => {
  const sonuc = await autoGenerateContentDrafts(TENANT, {
    generateFn: async () => { throw new Error('üretim çağrılmamalıydı'); },
  });
  assert.match(sonuc.skipped, /plan/i);
  assert.equal(atlamaKodu(sonuc.skipped), ATLAMA_KODLARI.PLAN, sonuc.skipped);
});

test('atlamaNotu ↔ atlamaCoz gidiş dönüşü; damgasız metin HATA sayılır', () => {
  const not = atlamaNotu('plan Boost üretimini kapsamıyor');
  const cozum = atlamaCoz(not);
  assert.equal(cozum.kod, ATLAMA_KODLARI.PLAN);
  assert.equal(cozum.sebep, 'plan Boost üretimini kapsamıyor');
  assert.ok(cozum.etiket);
  // Gerçek hata kaydı (stack) ASLA atlama sayılmamalı.
  assert.equal(atlamaCoz('TypeError: x is not a function\n  at y'), null);
  assert.equal(atlamaCoz(null), null);
  // Sebep içinde ayraç geçse bile kod kaybolmamalı.
  const ayracli = atlamaCoz(atlamaNotu('a::b::c', ATLAMA_KODLARI.KOTA));
  assert.equal(ayracli.kod, ATLAMA_KODLARI.KOTA);
  assert.equal(ayracli.sebep, 'a::b::c');
});

/* ⚠️ ŞEMA AÇILDIKTAN SONRAKİ OKUMA SÖZLEŞMESİ: `atlamaCoz` hem izleyici SATIRINI
   hem serbest metni kabul ediyor. Satır yolunda kolon damgayı EZER; kolon boşsa
   damgaya düşer (migration öncesi satırlar); ikisi de yoksa yalnız durum kalır. */
test('atlamaCoz satırdan okuyor: kolon > damga > durum', () => {
  const kolondan = atlamaCoz({
    status: ATLAMA_DURUMU, skipCode: 'KOTA', skipReason: 'aylık Boost üretim kotası dolu', errorLog: null,
  });
  assert.equal(kolondan.kod, ATLAMA_KODLARI.KOTA);
  assert.equal(kolondan.sebep, 'aylık Boost üretim kotası dolu');

  // Kolon doluyken damga farklı bir şey diyorsa KOLON kazanır (tek doğruluk kaynağı).
  const catisma = atlamaCoz({
    status: ATLAMA_DURUMU, skipCode: 'PLAN', skipReason: 'plan kapsamıyor',
    errorLog: atlamaNotu('aylık Boost üretim kotası dolu', ATLAMA_KODLARI.KOTA),
  });
  assert.equal(catisma.kod, ATLAMA_KODLARI.PLAN);

  // MIGRATION ÖNCESİ SATIR: durum COMPLETED, kolonlar NULL, bilgi damgada.
  const eskiSatir = atlamaCoz({
    status: 'COMPLETED', skipCode: null, skipReason: null,
    errorLog: atlamaNotu('plan Boost üretimini kapsamıyor'),
  });
  assert.equal(eskiSatir.kod, ATLAMA_KODLARI.PLAN, 'eski satırlar okunamaz hâle gelmemeli');

  // Durum SKIPPED ama gerekçe hiç yok (elle müdahale): bilgi kaybolmasın.
  const sadeceDurum = atlamaCoz({ status: ATLAMA_DURUMU, skipCode: null, skipReason: null, errorLog: null });
  assert.equal(sadeceDurum.kod, ATLAMA_KODLARI.BILINMEYEN);
  assert.ok(sadeceDurum.sebep, 'etiket dolgusu boş bırakmamalı');

  // GERÇEK HATA satırı atlama DEĞİL.
  assert.equal(atlamaCoz({ status: 'FAILED', skipCode: null, skipReason: null, errorLog: 'TypeError: x' }), null);
  assert.equal(atlamaCoz({ status: 'COMPLETED', skipCode: null, skipReason: null, errorLog: null }), null);
});

test('atlamaAlanlari yazılacak üçlüyü tek yerden veriyor', () => {
  assert.equal(atlamaAlanlari(null), null);
  const alanlar = atlamaAlanlari({ kod: 'KOTA', sebep: '  aylık   kota   dolu ' });
  assert.deepEqual(alanlar, { status: 'SKIPPED', skipCode: 'KOTA', skipReason: 'aylık kota dolu' });
  // Bilinmeyen kod sessizce BILINMEYEN'e düşer, sebep boşsa etiket dolgusu gelir.
  const bos = atlamaAlanlari({ kod: 'YOK_BOYLE_BIR_KOD', sebep: '' });
  assert.equal(bos.skipCode, ATLAMA_KODLARI.BILINMEYEN);
  assert.ok(bos.skipReason);
});

test('sonucAtlamasi: üreten iş atlama sayılmaz', () => {
  assert.equal(sonucAtlamasi({ boostRunId: 'br1' }), null);
  assert.equal(sonucAtlamasi({ skipped: '   ' }), null);
  assert.equal(sonucAtlamasi({ skipped: 'aylık Boost üretim kotası dolu' }).kod, ATLAMA_KODLARI.KOTA);
  /* ⚠️ `citationScannerProcessor` erişilemeyen rakip için `skipped: true`
     (BOOLEAN) döndürüyor; o bir ALTYAPI olayı, plan kararı değil ve panelde
     "paketiniz kapsamıyor" diye görünmemeli. Sözleşme bu yüzden DİZE istiyor. */
  assert.equal(sonucAtlamasi({ competitorId: 'c1', skipped: true, httpStatus: 403 }), null);
});

/* ─────────────── İZLEYİCİ: DURUMUN KENDİSİ "ÜRETMEDİ" DİYOR ─────────────── */

test('plan yüzünden atlanan asset işi izleyicide SKIPPED + gerekçe kolonları', async () => {
  prisma.__seed('jobQueueTracker', [{
    id: 'trk-atlanan', jobType: 'ASSET_GEN', status: 'ACTIVE', workspaceId: WS, tenantId: TENANT,
  }]);

  const sonuc = await processAssetGeneration(
    { data: { tenantId: TENANT, trackerId: 'trk-atlanan', source: 'CONTENT_CHANGE' } },
    { tenantLock: gecirLock, llmsTxtFn: sahteLlmsTxt },
  );
  assert.equal(sonuc.skipKod, ATLAMA_KODLARI.PLAN, 'işlemci atlama kodunu döndürmeli');

  const atlama = await markTrackerFinished('trk-atlanan', { tenantId: TENANT, result: sonuc });
  assert.equal(atlama.kod, ATLAMA_KODLARI.PLAN);

  const tracker = await prisma.jobQueueTracker.findUnique({ where: { id: 'trk-atlanan' } });
  // ESKİ KODDA 'COMPLETED' İDİ: "tamamlandı" ile "hiç üretmedi" aynı satırdı.
  assert.equal(tracker.status, ATLAMA_DURUMU);
  assert.equal(tracker.skipCode, ATLAMA_KODLARI.PLAN, 'ESKİ KODDA BU KOLON YOKTU');
  assert.match(tracker.skipReason, /plan/i);
  assert.equal(atlamaCoz(tracker).kod, ATLAMA_KODLARI.PLAN, 'satırdan okuma kolondan gelmeli');
  /* ⚠️ KÖPRÜ: dashboardController hâlâ `atlamaCoz(j.errorLog)` çağırıyor, o satır
     `atlamaCoz(j)` olana kadar damga da yazılıyor. Köprü kalkarsa bu satır
     silinir, üstteki kolon iddiaları AYNEN kalır. */
  assert.equal(atlamaCoz(tracker.errorLog).kod, ATLAMA_KODLARI.PLAN);
});

/* ⚠️ ADMIN "HATALI JOB" LİSTESİ: `status IN (FAILED, PAUSED)`. SKIPPED yeni bir
   enum değeri; oraya sızarsa operatör her plan kararını arıza sanır. */
test('atlanan iş admin "Hatalı job" süzgecine DÜŞMÜYOR', async () => {
  prisma.__seed('jobQueueTracker', [
    { id: 'adm-atlanan', jobType: 'ASSET_GEN', status: ATLAMA_DURUMU, workspaceId: WS, tenantId: TENANT, skipCode: 'PLAN', skipReason: 'plan kapsamıyor' },
    { id: 'adm-patlayan', jobType: 'CITATION_SCAN', status: 'FAILED', workspaceId: WS, tenantId: TENANT, errorLog: 'TypeError: x' },
    { id: 'adm-duraklayan', jobType: 'ASSET_GEN', status: 'PAUSED', workspaceId: WS, tenantId: TENANT, errorLog: 'Devre açık' },
  ]);
  const hatalilar = await prisma.jobQueueTracker.findMany({ where: { status: { in: ['FAILED', 'PAUSED'] } } });
  assert.deepEqual(hatalilar.map((j) => j.id).sort(), ['adm-duraklayan', 'adm-patlayan']);
  assert.equal(await prisma.jobQueueTracker.count({ where: { status: { in: ['FAILED', 'PAUSED'] } } }), 2);
});

/* ⚠️ `services/queue/index.js` (tekilleştirme) izleyiciye hâlâ
   `COMPLETED + damgalı errorLog` yazıyor ve o dosya bu turda BAŞKA BİR AJANDA.
   `setTrackerStatus` damgayı görüp yeni şemaya çeviriyor; bu test o köprüyü
   kilitliyor (çağıran güncellenirse normalizasyon no-op'a döner, test yine geçer). */
test('damgalı eski yazım setTrackerStatus içinde SKIPPED + kolona normalize oluyor', async () => {
  prisma.__seed('jobQueueTracker', [{
    id: 'trk-normalize', jobType: 'ASSET_GEN', status: 'PENDING', workspaceId: WS, tenantId: TENANT,
  }]);
  await setTrackerStatus('trk-normalize', 'COMPLETED', {
    errorLog: atlamaNotu('Aynı Boost işi zaten kuyrukta (job-42); tekrar işlenmedi.', ATLAMA_KODLARI.TEKRAR),
  });
  const tracker = await prisma.jobQueueTracker.findUnique({ where: { id: 'trk-normalize' } });
  assert.equal(tracker.status, ATLAMA_DURUMU, 'çağıran COMPLETED dedi ama damga ATLANDI diyor');
  assert.equal(tracker.skipCode, ATLAMA_KODLARI.TEKRAR);
  assert.match(tracker.skipReason, /zaten kuyrukta/);
});

test('GERÇEK hata yazımı normalizasyondan etkilenmiyor (FAILED FAILED kalır)', async () => {
  prisma.__seed('jobQueueTracker', [{
    id: 'trk-hata', jobType: 'CITATION_SCAN', status: 'ACTIVE', workspaceId: WS, tenantId: TENANT,
  }]);
  await setTrackerStatus('trk-hata', 'FAILED', { errorLog: 'TypeError: x is not a function\n  at y' });
  const tracker = await prisma.jobQueueTracker.findUnique({ where: { id: 'trk-hata' } });
  assert.equal(tracker.status, 'FAILED');
  assert.equal(tracker.skipCode, null);
  assert.equal(tracker.skipReason, null);
});

test('gerçekten üreten iş damga TAŞIMAZ (yanlış pozitif yok)', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  prisma.__seed('jobQueueTracker', [{
    id: 'trk-ureten', jobType: 'ASSET_GEN', status: 'ACTIVE', workspaceId: WS, tenantId: TENANT,
  }]);

  const sonuc = await processAssetGeneration(
    { data: { tenantId: TENANT, trackerId: 'trk-ureten', source: 'CONTENT_CHANGE' } },
    { tenantLock: gecirLock, llmsTxtFn: sahteLlmsTxt },
  );
  assert.ok(sonuc.boostRunId);
  const atlama = await markTrackerFinished('trk-ureten', { tenantId: TENANT, result: sonuc });
  assert.equal(atlama, null);

  const tracker = await prisma.jobQueueTracker.findUnique({ where: { id: 'trk-ureten' } });
  assert.equal(tracker.status, 'COMPLETED');
  assert.equal(tracker.errorLog, null);
});

/* ─────────────── PANEL SÖZLEŞMESİ: ATLANDI ≠ KIRMIZI HATA ─────────────── */

test('operations ucu atlanan işi SKIPPED verir ve hata alanlarını BOŞ bırakır', async () => {
  prisma.__seed('jobQueueTracker', [{
    id: 'op-atlanan',
    jobType: 'ASSET_GEN',
    status: ATLAMA_DURUMU,
    workspaceId: WS,
    tenantId: TENANT,
    skipCode: ATLAMA_KODLARI.PLAN,
    skipReason: 'plan Boost üretimini kapsamıyor',
    // Köprü (dashboardController hâlâ errorLog'tan okuyor); kalkınca bu satır gider.
    errorLog: atlamaNotu('plan Boost üretimini kapsamıyor'),
  }]);

  const res = mockRes();
  await operations(mockReq({ user: { role: 'CLIENT', workspaceId: WS }, method: 'GET' }), res);
  const op = res.body.operations.find((o) => o.id === 'op-atlanan');

  assert.equal(op.outcome, 'SKIPPED', 'ESKİ KODDA outcome ALANI YOKTU');
  assert.equal(op.skipped, true);
  assert.equal(op.skipCode, ATLAMA_KODLARI.PLAN);
  assert.equal(op.skipReason, 'plan Boost üretimini kapsamıyor');
  assert.ok(op.skipLabel, 'panel kendi cümlesini kurmazsa gösterecek bir etiket olmalı');
  // ⚠️ Sözleşmenin can alıcı yeri: panel bunu KIRMIZI HATA olarak basmamalı.
  assert.equal(op.hasError, false, 'ESKİ KODDA errorLog dolu olduğu için true OLURDU');
  assert.equal(op.error, null);
  /* ⚠️ HAM DURUM ARTIK 'SKIPPED' (şema açıldı). Panel `status`ı yalnız
     PENDING/ACTIVE ("çalışıyor") için okuyor, rengi `outcome`tan seçiyor; yine de
     panel ajanına bildirilmesi gereken tek sözleşme değişikliği bu alan. */
  assert.equal(op.status, ATLAMA_DURUMU);
});

/* MIGRATION ÖNCESİ SATIRLAR: durum COMPLETED, gerekçe yalnız damgada. Bu satırlar
   canlı DB'de duruyor; geriye dönük okuma kırılırsa panelde eski atlamalar "OK"
   olarak yeşerir. */
test('operations ucu ESKİ (damgalı, COMPLETED) satırı da SKIPPED okuyor', async () => {
  prisma.__seed('jobQueueTracker', [{
    id: 'op-eski',
    jobType: 'ASSET_GEN',
    status: 'COMPLETED',
    workspaceId: WS,
    tenantId: TENANT,
    errorLog: atlamaNotu('aylık Boost üretim kotası dolu', ATLAMA_KODLARI.KOTA),
  }]);
  const res = mockRes();
  await operations(mockReq({ user: { role: 'CLIENT', workspaceId: WS }, method: 'GET' }), res);
  const op = res.body.operations.find((o) => o.id === 'op-eski');
  assert.equal(op.outcome, 'SKIPPED');
  assert.equal(op.skipCode, ATLAMA_KODLARI.KOTA);
  assert.equal(op.hasError, false);
});

test('operations ucu GERÇEK hatayı hâlâ hata olarak veriyor (regresyon)', async () => {
  prisma.__seed('jobQueueTracker', [{
    id: 'op-hata',
    jobType: 'CITATION_SCAN',
    status: 'FAILED',
    workspaceId: WS,
    tenantId: TENANT,
    errorLog: 'citation: tüm motorlar ölçüm yapamadı (429)\n  at process (file.js:1)',
  }]);

  const res = mockRes();
  await operations(mockReq({ user: { role: 'CLIENT', workspaceId: WS }, method: 'GET' }), res);
  const op = res.body.operations.find((o) => o.id === 'op-hata');

  assert.equal(op.outcome, 'FAILED');
  assert.equal(op.skipped, false);
  assert.equal(op.skipCode, null);
  assert.equal(op.hasError, true);
  assert.match(op.error, /tüm motorlar/);
});

/* ⚠️ İKİNCİ SESSİZ YALAN AYNI ALANDAYDI: tekilleştirme notu düz metin olarak
   `errorLog`a yazılıyordu, yani "aynı iş zaten kuyrukta" kararı panelde
   `hasError: true` ile KIRMIZI çıkıyordu (ölçüldü, eski kod). */
test('tekilleştirilen Boost işi hata değil, ATLANDI olarak raporlanıyor', async () => {
  const { enqueueAssetGeneration } = await import('../services/queue/index.js');
  const yazilan = {};
  const sahteKuyruk = {
    async getDeduplicationJobId() { return null; },
    async add() { return { id: 'job-42' }; },
    // Tekilleştirme çarptı: kalıcı iş BAŞKA bir izleyiciye bağlı.
    async getJob() { return { id: 'job-42', data: { trackerId: 'baska-izleyici' } }; },
  };
  await enqueueAssetGeneration({ tenantId: TENANT, workspaceId: WS }, {
    queue: sahteKuyruk,
    createTrackerFn: async () => 'trk-dedupe',
    setTrackerStatusFn: async (id, status, extra) => { yazilan[id] = { status, ...extra }; },
  });

  /* ⚠️ ÇAĞIRAN HANGİ YAZIMI KULLANIRSA KULLANSIN sonuç ATLAMA olmalı:
     eski yazım (COMPLETED + damgalı errorLog) `setTrackerStatus` içinde SKIPPED +
     kolona normalize ediliyor; çağıran güncellenip doğrudan SKIPPED + kolon
     yazarsa da aynı yere varılır. Bu yüzden durum tek bir sabite kilitlenmiyor. */
  assert.ok(
    ['COMPLETED', ATLAMA_DURUMU].includes(yazilan['trk-dedupe'].status),
    `tekilleştirme kararı beklenmedik durum yazdı: ${yazilan['trk-dedupe'].status}`,
  );
  const cozum = atlamaCoz(yazilan['trk-dedupe']);
  assert.equal(cozum.kod, ATLAMA_KODLARI.TEKRAR, 'ESKİ KODDA DAMGASIZ DÜZ METİNDİ');
  assert.match(cozum.sebep, /zaten kuyrukta/);

  prisma.__seed('jobQueueTracker', [{
    id: 'op-dedupe', jobType: 'ASSET_GEN', workspaceId: WS, tenantId: TENANT,
    ...yazilan['trk-dedupe'],
  }]);
  const res = mockRes();
  await operations(mockReq({ user: { role: 'CLIENT', workspaceId: WS }, method: 'GET' }), res);
  const op = res.body.operations.find((o) => o.id === 'op-dedupe');
  assert.equal(
    op.outcome, 'SKIPPED',
    'panel sözleşmesi kırıldı: dashboardController hâlâ `atlamaCoz(j.errorLog)` çağırıyor,'
    + ' yani damga köprüsü kalkarsa o satır `atlamaCoz(j)` olmalı.',
  );
  assert.equal(op.hasError, false, 'ESKİ KODDA true İDİ (ölçüldü)');
});

/* ⚠️⚠️ AYNI YARIŞ SEO TARAMASINDA AÇIKTI (08-15 denetimi, DÜŞÜK ama sessiz).
   `enqueueSeoCrawl` izleyiciyi `queue.add`den ÖNCE açıyordu ve kardeşinin
   ("aynı iş zaten kuyrukta mı") ikinci kontrolünü YAPMIYORDU. Tetikleyici
   gerçekçi: dedupe anahtarı Redis'te duruyor ama işin kendisi silinmiş (DLQ
   replay, elle `job.remove()`, removeOnComplete penceresi) → ilk kontrol "iş
   yok" der, izleyici açılır, `add` BullMQ tarafında MEVCUT işi döndürür. Sonuç:
   hiçbir worker'ın tüketmeyeceği bir `JobQueueTracker` satırı sonsuza dek
   PENDING kalır ve panelin "Son işlemler" listesine kalıcı sahte bir bekleyen iş
   yazar (müşteri ekranı). */
test('tekilleştirilen SEO taraması ÖKSÜZ izleyici bırakmıyor', async () => {
  const { enqueueSeoCrawl } = await import('../services/queue/index.js');
  const yazilan = {};
  let eklendi = 0;
  const sahteKuyruk = {
    // Anahtar duruyor…
    async getDeduplicationJobId() { return 'seo-onceki'; },
    // …ama iş silinmiş: ilk sorguda null, `add` sonrası BullMQ eskisini veriyor.
    async getJob(id) {
      return eklendi === 0 ? null : { id, data: { trackerId: 'baska-izleyici' } };
    },
    async add() { eklendi += 1; return { id: 'seo-onceki' }; },
  };

  const job = await enqueueSeoCrawl({ tenantId: TENANT, workspaceId: WS, context: 'SEO_CRAWL_WEEKLY' }, {
    queue: sahteKuyruk,
    createTrackerFn: async () => 'trk-seo-dedupe',
    setTrackerStatusFn: async (id, status, extra) => { yazilan[id] = { status, ...extra }; },
  });

  assert.equal(job.data.trackerId, 'baska-izleyici', 'çağırana KALICI iş dönmeli, yeni açılan kabuk değil');
  assert.ok(
    yazilan['trk-seo-dedupe'],
    'ESKİ KODDA HİÇ YAZILMIYORDU: izleyici PENDING kalıyor, panelde sahte bekleyen iş',
  );
  const cozum = atlamaCoz(yazilan['trk-seo-dedupe']);
  assert.equal(cozum.kod, ATLAMA_KODLARI.TEKRAR);
  assert.match(cozum.sebep, /zaten kuyrukta/);

  // Panel sınırı: bu bir ATLAMA, hata değil (kırmızı satır basılmamalı).
  prisma.__seed('jobQueueTracker', [{
    id: 'op-seo-dedupe', jobType: 'SEO_CRAWL', workspaceId: WS, tenantId: TENANT,
    ...yazilan['trk-seo-dedupe'],
  }]);
  const res = mockRes();
  await operations(mockReq({ user: { role: 'CLIENT', workspaceId: WS }, method: 'GET' }), res);
  const op = res.body.operations.find((o) => o.id === 'op-seo-dedupe');
  assert.equal(op.outcome, 'SKIPPED');
  assert.equal(op.hasError, false);
});

/* Karşı ölçüm: tekilleştirme ÇARPMADIYSA izleyici kapatılmıyor (iş gerçekten
   kuyrukta, worker onu ACTIVE/COMPLETED yapacak). Aksi hâlde her SEO taraması
   daha başlamadan "atlandı" görünürdü. */
test('normal SEO taraması izleyicisi AÇIK kalıyor (atlama damgası yok)', async () => {
  const { enqueueSeoCrawl } = await import('../services/queue/index.js');
  const yazilan = {};
  const sahteKuyruk = {
    async getDeduplicationJobId() { return null; },
    async add(_ad, veri) { return { id: 'seo-yeni', data: veri }; },
    async getJob() { return { id: 'seo-yeni', data: { trackerId: 'trk-seo-yeni' } }; },
  };
  await enqueueSeoCrawl({ tenantId: TENANT, workspaceId: WS }, {
    queue: sahteKuyruk,
    createTrackerFn: async () => 'trk-seo-yeni',
    setTrackerStatusFn: async (id, status, extra) => { yazilan[id] = { status, ...extra }; },
  });
  assert.equal(Object.keys(yazilan).length, 0, 'çarpışma yokken izleyiciye dokunulmamalı');
});

test('normal tamamlanan iş OK verir', async () => {
  prisma.__seed('jobQueueTracker', [{
    id: 'op-ok', jobType: 'ONBOARDING', status: 'COMPLETED', workspaceId: WS, tenantId: TENANT,
  }]);
  const res = mockRes();
  await operations(mockReq({ user: { role: 'CLIENT', workspaceId: WS }, method: 'GET' }), res);
  const op = res.body.operations.find((o) => o.id === 'op-ok');
  assert.equal(op.outcome, 'OK');
  assert.equal(op.skipped, false);
  assert.equal(op.hasError, false);
});
