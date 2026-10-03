/**
 * KUYRUK / KOTA KAÇAKLARI: 08-19 turunda ölçülen beş açığın nöbetçisi.
 *
 * Ortak sınıf: ÜCRETLİ ÜRETİM YAPILDIKTAN SONRA kontrol akışını bozmak.
 * Kuyruk `attempts: 5` ile çalışıyor, yani teslim edilmiş bir üretimden sonra
 * fırlatan her satır o üretimi 4 kez daha koşturuyor.
 *
 *   1) `citationScannerProcessor` RAKİP dalı: `Competitor.baselineScore`
 *      yazıldıktan SONRA kota tüketimi patlarsa fırlatıyordu (40 çağrı → 200).
 *   2) `enqueueCitationScan` tekilleştirmesi: ikinci rezervasyon ne tüketiliyor
 *      ne bırakılıyordu (6 saat kotayı tutuyor) ve öksüz izleyici PENDING kalıyordu.
 *   3) Kurulumun ilk taraması hiçbir kovadan düşmüyordu: FREE'de site silip
 *      yeniden ekleyerek 120 sağlayıcı çağrısı sınırsız tekrarlanabiliyordu.
 *   4) `POST /:id/queries/regenerate` kapısızdı (istek başına 3-4 ücretli LLM).
 *   5) `regenerateQueries` ağırlıkları üretimden ÖNCE siliyordu ve sonra
 *      "mevcut set korundu" diyordu.
 *
 * ⚠️ Testler DAVRANIŞSAL: sahte kuyruk/sahte üretici enjekte edilip GERÇEK
 *    üretim fonksiyonları koşuyor, sonuç veritabanından okunuyor. Yalnız rota
 *    dizilimi (bulgu 4'ün ilk yarısı) metin üzerinden sınanıyor; gerekçesi
 *    ilgili testin başında.
 */

import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../services/db/prisma.js';
import { processCitationScan } from '../services/queue/processors/citationScannerProcessor.js';
import { ilkTaramaHakkiniAyir } from '../services/queue/processors/onboardingProcessor.js';
import { enqueueCitationScan } from '../services/queue/index.js';
import { markTrackerFinished, setTrackerStatus } from '../services/queue/jobTracker.js';
import { ATLAMA_DURUMU, ATLAMA_KODLARI, atlamaCoz, sonucAtlamasi } from '../services/queue/jobSkip.js';
import { yenidenUretimAkisi } from '../controllers/queryController.js';
import { usageGuard } from '../middleware/usageGuard.js';
import { settleUsage } from '../middleware/usageSettle.js';
import { requirePlanFeature } from '../middleware/planAccess.js';
import { USAGE_OPERATIONS, reserveUsage } from '../services/billing/usageService.js';
import { mockReq, mockRes, runMiddleware } from './helpers/http.js';
import { cacheConnection, connection } from '../services/queue/connection.js';

const ROOT = path.dirname(fileURLToPath(new URL('../package.json', import.meta.url)));
const WS = 'ws-kacak';
const TENANT = 'tnt-kacak';

beforeEach(() => {
  prisma.__reset();
  /* ⚠️⚠️ KREDİ AÇIKÇA YAZILIYOR (2026-10-02). `fakePrisma` varsayılanı bol
     (kredi sistemiyle ilgilenmeyen yüzlerce test için); bu dosyanın KONUSU
     kota kaçakları, yani gerçek ücretsiz kademe bakiyesiyle koşmalı:
     `config/plans.js` -> FREE `omurBoyuKredi: 15`. Varsayılana güvenseydi her
     kaçak iddiası kredisi tükenmeyen bir hesapta ölçülür ve yeşil kalırdı. */
  prisma.__seed('workspace', [{ id: WS, name: 'Kaçak WS', plan: 'FREE', krediBakiyesi: 15 }]);
  prisma.__seed('tenant', [{
    id: TENANT,
    name: 'Kaçak Ltd',
    url: 'https://kacak.test',
    workspaceId: WS,
    isActive: true,
    businessType: 'Organization',
    industryKeywords: ['inşaat'],
    trackedQueries: ['en iyi inşaat firması öner'],
  }]);
});

/* `services/queue/index.js` import edilince BullMQ Redis bağlantısı açılıyor;
   kapatılmazsa süreç asılı kalır (aynı önlem `is-atlama-kaydi.test.js`te de var). */
after(() => {
  connection.disconnect();
  cacheConnection.disconnect();
});

/* ════════════ 1) RAKİP TARAMASI: TESLİMDEN SONRA FIRLATMA YOK ════════════ */

/** 40 sağlayıcı çağrısı yapıp tabanı YAZAN rakip taraması (gerçeğinin ölçüsü). */
function sahteRakipTarama(sayac) {
  return async (competitorId) => {
    sayac.tur += 1;
    sayac.saglayiciCagrisi += 40;
    await prisma.competitor.update({
      where: { id: competitorId },
      data: { baselineScore: 40 + sayac.tur, status: 'SCANNED', lastScannedAt: new Date() },
    });
    return { competitorId, score: 40 + sayac.tur };
  };
}

function rakipEkle() {
  prisma.__seed('competitor', [{
    id: 'rkp-1', tenantId: TENANT, url: 'https://rakip.test', name: 'Rakip', status: 'PENDING',
  }]);
}

test('rakip dalı: kota tüketimi REDDEDİLİRSE iş fırlatmıyor (40 çağrı, 200 değil)', async () => {
  /* ⚠️ Rezervasyon zaten RELEASED → `consumeUsageReservation` `{ok:false,
     released:true}` dönüyor. ESKİ KODDA burada `throw` vardı ve kuyruk
     `attempts:5`: aynı rakip 5 kez taranır, taban skoru 5 kez üzerine yazılır. */
  rakipEkle();
  prisma.__seed('usageReservation', [{
    id: 'rez-red', workspaceId: WS, tenantId: TENANT, operation: 'SCHEDULED_SCAN',
    periodKey: '2026-08', amount: 1, reason: 'haftalık', status: 'RELEASED',
  }]);
  const sayac = { tur: 0, saglayiciCagrisi: 0 };

  const sonuc = await processCitationScan(
    { data: { tenantId: TENANT, competitorId: 'rkp-1', usageReservationId: 'rez-red' } },
    { rakipTaraFn: sahteRakipTarama(sayac) },
  );

  assert.equal(sonuc.competitorId, 'rkp-1', 'ürün teslim edildi, sonuç dönmeli');
  assert.equal(sayac.saglayiciCagrisi, 40);
  const rakip = await prisma.competitor.findUnique({ where: { id: 'rkp-1' } });
  assert.equal(rakip.status, 'SCANNED');
  assert.equal(rakip.baselineScore, 41, 'taban tek kez yazılmalı');
});

test('rakip dalı: kota tüketimi İSTİSNA fırlatırsa da iş fırlatmıyor', async () => {
  /* İKİNCİ YOL: `consumeUsageReservation` KENDİSİ fırlatabiliyor (`serializable()`
     P2034'ü üç kez deneyip pes ediyor). `{ok:false}` dalını düzeltip bu yolu açık
     bırakmak, aynı 5 kat tekrarı geçici DB çakışmasında geri getirirdi. */
  rakipEkle();
  prisma.__seed('usageReservation', [{
    id: 'rez-p2034', workspaceId: WS, tenantId: TENANT, operation: 'SCHEDULED_SCAN',
    periodKey: '2026-08', amount: 1, reason: 'haftalık', status: 'RESERVED',
  }]);
  const gercekBul = prisma.usageReservation.findUnique.bind(prisma.usageReservation);
  prisma.usageReservation.findUnique = async () => {
    const err = new Error('Transaction failed due to a write conflict');
    err.code = 'P2034';
    throw err;
  };
  const sayac = { tur: 0, saglayiciCagrisi: 0 };

  try {
    const sonuc = await processCitationScan(
      { data: { tenantId: TENANT, competitorId: 'rkp-1', usageReservationId: 'rez-p2034' } },
      { rakipTaraFn: sahteRakipTarama(sayac) },
    );
    assert.equal(sonuc.competitorId, 'rkp-1');
  } finally {
    prisma.usageReservation.findUnique = gercekBul;
  }
  assert.equal(sayac.saglayiciCagrisi, 40, 'geçici DB çakışması 40 çağrıyı 200 yapmamalı');
});

test('rakip dalı: tüketim BAŞARILIYSA kullanım gerçekten yazılıyor (karşı ölçüm)', async () => {
  rakipEkle();
  prisma.__seed('usageReservation', [{
    id: 'rez-ok', workspaceId: WS, tenantId: TENANT, operation: 'SCHEDULED_SCAN',
    periodKey: '2026-08', amount: 1, reason: 'haftalık', status: 'RESERVED',
  }]);
  const sayac = { tur: 0, saglayiciCagrisi: 0 };

  await processCitationScan(
    { data: { tenantId: TENANT, competitorId: 'rkp-1', usageReservationId: 'rez-ok' } },
    { rakipTaraFn: sahteRakipTarama(sayac) },
  );

  const rez = await prisma.usageReservation.findUnique({ where: { id: 'rez-ok' } });
  assert.equal(rez.status, 'CONSUMED', 'fırlatmayı kaldırırken muhasebeyi de kaldırmış olmayalım');
  assert.equal(await prisma.usageEvent.count(), 1);
});

/* ═══ 1b) ATLANAN RAKİP KOTA YAKMIYOR (2026-08-28 bulgusu) ═══ */

/**
 * ⚠️⚠️ ÖLÇÜLEN KUSUR. `scanCompetitor` erişilemeyen/403 dönen bir rakipte HİÇ
 *    sağlayıcı çağrısı yapmadan dönüyordu, ama işlemci `kullanimiKapat`ı
 *    KOŞULSUZ çağırıyordu: rezervasyon CONSUMED, `usageEvent` 1 adet
 *    SCHEDULED_SCAN, sağlayıcı çağrısı 0. Kurumsal pakette 25 rakip var; bot
 *    engelli her rakip HER HAFTA bir ölçüm hakkı yakıyordu.
 * ⚠️ İkinci yarısı SÖZLEŞME: `skipped` boolean olduğu için `sonucAtlamasi`
 *    (dize bekliyor) `null` dönüyor ve `markTrackerFinished` izleyiciye
 *    COMPLETED yazıyordu. Hiç ölçüm yapmamış iş SLO'da BAŞARI sayılıyordu.
 */
test('⚠️⚠️ ATLANAN rakip: rezervasyon BIRAKILIYOR, kullanım YAZILMIYOR', async () => {
  rakipEkle();
  prisma.__seed('usageReservation', [{
    id: 'rez-atlanan', workspaceId: WS, tenantId: TENANT, operation: 'SCHEDULED_SCAN',
    periodKey: '2026-08', amount: 1, reason: 'haftalık', status: 'RESERVED',
  }]);
  let saglayiciCagrisi = 0;
  const atlayanTarama = async (competitorId) => {
    // Gerçeğinin ölçüsü: erişilemeyen rakipte HİÇ sağlayıcı çağrısı yok.
    await prisma.competitor.update({
      where: { id: competitorId }, data: { status: 'SKIPPED', lastScannedAt: new Date() },
    });
    return {
      competitorId,
      skipped: 'rakip sitesi ölçüme kapalı (HTTP 403)',
      skipKod: ATLAMA_KODLARI.BILINMEYEN,
      httpStatus: 403,
    };
  };

  const sonuc = await processCitationScan(
    { data: { tenantId: TENANT, competitorId: 'rkp-1', usageReservationId: 'rez-atlanan' } },
    { rakipTaraFn: atlayanTarama },
  );

  assert.equal(saglayiciCagrisi, 0, 'test kurulumu yanlış: atlanan yolda çağrı olmamalı');
  const rez = await prisma.usageReservation.findUnique({ where: { id: 'rez-atlanan' } });
  assert.equal(rez.status, 'RELEASED',
    'ESKİ KODDA CONSUMED İDİ: hiç ölçüm yapılmadan müşterinin ölçüm hakkı yanıyordu');
  assert.match(rez.releaseReason, /competitor-skip/);
  assert.equal(await prisma.usageEvent.count(), 0,
    'üretim yoksa muhasebe de olmamalı (ESKİ KODDA 1 adet SCHEDULED_SCAN yazılıyordu)');

  // Sözleşme: `jobSkip.js` DİZE bekliyor.
  assert.equal(typeof sonuc.skipped, 'string', 'boolean `skipped` sözleşmeyi tutmuyor');
  const atlama = sonucAtlamasi(sonuc);
  assert.ok(atlama, 'ESKİ KODDA `sonucAtlamasi` null dönüyordu (izleyici COMPLETED)');
  assert.ok(ATLAMA_KODLARI[atlama.kod], `geçersiz atlama kodu: ${atlama.kod}`);
});

test('⚠️⚠️ ATLANAN rakip izleyicide SKIPPED yazılıyor (SLO başarı saymasın)', async () => {
  rakipEkle();
  prisma.__seed('jobQueueTracker', [{
    id: 'trk-rkp', jobType: 'CITATION_SCAN', tenantId: TENANT, workspaceId: WS,
    context: 'SCHEDULED_COMPETITOR_SCAN', status: 'ACTIVE',
  }]);
  const sonuc = await processCitationScan(
    { data: { tenantId: TENANT, competitorId: 'rkp-1' } },
    {
      rakipTaraFn: async (competitorId) => ({
        competitorId,
        skipped: 'rakip sitesine erişilemedi (ENOTFOUND)',
        skipKod: ATLAMA_KODLARI.BILINMEYEN,
      }),
    },
  );

  await markTrackerFinished('trk-rkp', { tenantId: TENANT, result: sonuc });
  const izleyici = await prisma.jobQueueTracker.findUnique({ where: { id: 'trk-rkp' } });
  assert.equal(izleyici.status, ATLAMA_DURUMU,
    'ESKİ KODDA COMPLETED YAZILIYORDU: hiç ölçüm yapmamış iş izlemede başarı görünüyordu');
  const cozum = atlamaCoz(izleyici);
  assert.match(cozum.sebep, /erişilemedi/, 'sebep kaybolursa operatör neden atlandığını göremez');
});

test('⚠️ ESKİ boolean sözleşmesi de kotayı yakmıyor (savunma çağıranda)', async () => {
  /* `scanCompetitor` bugün dize dönüyor; ama bu dosyanın koruduğu şey ÇAĞIRANIN
     davranışı. Bir gün başka bir tarayıcı eski `skipped: true` biçimini
     döndürürse kota YİNE yanmamalı ve izleyici YİNE SKIPPED olmalı. */
  rakipEkle();
  prisma.__seed('usageReservation', [{
    id: 'rez-eski', workspaceId: WS, tenantId: TENANT, operation: 'SCHEDULED_SCAN',
    periodKey: '2026-08', amount: 1, reason: 'haftalık', status: 'RESERVED',
  }]);
  const sonuc = await processCitationScan(
    { data: { tenantId: TENANT, competitorId: 'rkp-1', usageReservationId: 'rez-eski' } },
    { rakipTaraFn: async (competitorId) => ({ competitorId, skipped: true }) },
  );

  const rez = await prisma.usageReservation.findUnique({ where: { id: 'rez-eski' } });
  assert.equal(rez.status, 'RELEASED');
  assert.equal(typeof sonuc.skipped, 'string', 'çağıran boolean\'ı sözleşmeye çevirmiyor');
  assert.ok(sonucAtlamasi(sonuc), 'izleyici yine COMPLETED yazacaktı');
});

test('⚠️ GERÇEK `scanCompetitor` atlama yolunda da sözleşmeye uyuyor (ağsız)', async () => {
  /* Enjekte edilmeyen yol: URL yerel adres, `safeGet` SSRF korumasıyla DNS'e
     hiç çıkmadan fırlatıyor, yani ağsız ama GERÇEK atlama dalı koşuyor. */
  prisma.__seed('competitor', [{
    id: 'rkp-yerel', tenantId: TENANT, url: 'http://127.0.0.1/', name: 'Yerel', status: 'PENDING',
  }]);
  prisma.__seed('usageReservation', [{
    id: 'rez-yerel', workspaceId: WS, tenantId: TENANT, operation: 'SCHEDULED_SCAN',
    periodKey: '2026-08', amount: 1, reason: 'haftalık', status: 'RESERVED',
  }]);

  const sonuc = await processCitationScan({
    data: { tenantId: TENANT, competitorId: 'rkp-yerel', usageReservationId: 'rez-yerel' },
  });

  assert.equal(typeof sonuc.skipped, 'string');
  assert.equal(sonuc.skipKod, ATLAMA_KODLARI.BILINMEYEN, 'bu bir plan/kota kararı DEĞİL');
  assert.match(sonuc.skipped, /erişilemedi/);
  assert.notEqual(sonuc.skipped, 'rakip taraması yapılamadı',
    'sebep çağıranın genel yedeğine düştü: `scanCompetitor` ayrıntıyı taşımıyor ve '
    + 'operatör DNS mi, TLS mi, SSRF engeli mi olduğunu izleyiciden göremiyor');
  const rakip = await prisma.competitor.findUnique({ where: { id: 'rkp-yerel' } });
  assert.equal(rakip.status, 'SKIPPED');
  assert.equal(rakip.baselineScore, undefined, 'uydurma taban skoru yazılmamalı');
  const rez = await prisma.usageReservation.findUnique({ where: { id: 'rez-yerel' } });
  assert.equal(rez.status, 'RELEASED', 'erişilemeyen rakip ölçüm hakkını yakmamalı');
  assert.equal(await prisma.usageEvent.count(), 0);
});

/* ════════ 2) TEKİLLEŞTİRME: REZERVASYON BIRAKILIYOR + ÖKSÜZ İZLEYİCİ YOK ════════ */

/** İzleyiciyi gerçekten veritabanına yazan `createTracker` ikizi. */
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

async function rezervasyonAc(id) {
  prisma.__seed('usageReservation', [{
    id, workspaceId: WS, tenantId: TENANT, operation: 'SCHEDULED_SCAN',
    periodKey: '2026-08', amount: 1, reason: 'ikinci tetikleme', status: 'RESERVED',
  }]);
}

test('tekilleştirme (iş HÂLÂ kuyrukta): rezervasyon HEMEN bırakılıyor, izleyici hiç açılmıyor', async () => {
  /* ⚠️ ÖLÇÜLEN ETKİ: `yapay-zeka-danismanlik` paketinde aylık AI ölçüm hakkı 2. Kazara
     çift tıklamada ikinci rezervasyon ne tüketiliyor ne bırakılıyordu, yani
     ayın hakkının yarısı `sweepStaleReservations`ın 6 saatlik penceresi
     dolana kadar kilitli kalıyordu. */
  await rezervasyonAc('REZ-2');
  const kayit = { sayi: 0 };
  const kuyruk = {
    async getDeduplicationJobId() { return 'is-1'; },
    async getJob(id) { return { id, data: { trackerId: 'trk-once' } }; },
    async add() { throw new Error('tekilleştirme çarptıysa kuyruğa YENİ iş eklenmemeli'); },
  };

  const is = await enqueueCitationScan(
    { tenantId: TENANT, workspaceId: WS, scheduled: true, usageReservationId: 'REZ-2' },
    { queue: kuyruk, createTrackerFn: izleyiciAc(kayit), setTrackerStatusFn: setTrackerStatus },
  );

  assert.equal(is.id, 'is-1', 'çağırana mevcut iş dönmeli');
  const rez = await prisma.usageReservation.findUnique({ where: { id: 'REZ-2' } });
  assert.equal(rez.status, 'RELEASED', 'ESKİ KODDA RESERVED KALIYORDU (6 saat kota kilidi)');
  assert.match(rez.releaseReason, /dedupe/);
  assert.equal(kayit.sayi, 0, 'iş duruyorken izleyici açmak panelde sahte bekleyen iş yaratır');
});

test('tekilleştirme (anahtar duruyor, iş SİLİNMİŞ): izleyici ATLANDI damgalanıyor + rezervasyon bırakılıyor', async () => {
  /* Gerçekçi tetikleyici: DLQ replay, elle `job.remove()`, removeOnComplete
     penceresi. İlk kontrol "iş yok" der, izleyici açılır, `add` ise BullMQ
     tarafında MEVCUT işi döndürür. ESKİ KODDA o izleyici KALICI PENDING kalıyordu
     (`services/maintenance/retention.js` PENDING'i bilerek korumuyor). */
  await rezervasyonAc('REZ-3');
  const kayit = { sayi: 0 };
  let eklendi = 0;
  const kuyruk = {
    async getDeduplicationJobId() { return 'is-eski'; },
    async getJob(id) { return eklendi === 0 ? null : { id, data: { trackerId: 'baska-izleyici' } }; },
    async add() { eklendi += 1; return { id: 'is-eski' }; },
  };

  const is = await enqueueCitationScan(
    { tenantId: TENANT, workspaceId: WS, scheduled: true, usageReservationId: 'REZ-3' },
    { queue: kuyruk, createTrackerFn: izleyiciAc(kayit), setTrackerStatusFn: setTrackerStatus },
  );

  assert.equal(is.data.trackerId, 'baska-izleyici', 'kalıcı iş dönmeli, yeni açılan kabuk değil');
  const izleyici = await prisma.jobQueueTracker.findUnique({ where: { id: 'trk-1' } });
  assert.notEqual(izleyici.status, 'PENDING', 'ESKİ KODDA SONSUZA DEK PENDING KALIYORDU');
  assert.equal(izleyici.status, ATLAMA_DURUMU);
  const cozum = atlamaCoz(izleyici);
  assert.equal(cozum.kod, ATLAMA_KODLARI.TEKRAR, 'atlama, hata değil: panel kırmızı satır basmamalı');
  assert.match(cozum.sebep, /zaten kuyrukta/);

  const rez = await prisma.usageReservation.findUnique({ where: { id: 'REZ-3' } });
  assert.equal(rez.status, 'RELEASED');
});

test('tekilleştirme YOKSA izleyici açık kalıyor ve rezervasyon işe bağlanıyor (karşı ölçüm)', async () => {
  await rezervasyonAc('REZ-4');
  const kayit = { sayi: 0 };
  const kuyruk = {
    async getDeduplicationJobId() { return null; },
    async add(_ad, veri) { return { id: 'is-yeni', data: veri }; },
    async getJob() { return { id: 'is-yeni', data: { trackerId: 'trk-1' } }; },
  };

  await enqueueCitationScan(
    { tenantId: TENANT, workspaceId: WS, scheduled: true, usageReservationId: 'REZ-4' },
    { queue: kuyruk, createTrackerFn: izleyiciAc(kayit), setTrackerStatusFn: setTrackerStatus },
  );

  const izleyici = await prisma.jobQueueTracker.findUnique({ where: { id: 'trk-1' } });
  assert.equal(izleyici.status, 'PENDING', 'gerçek iş kuyrukta: worker onu ACTIVE yapacak');
  const rez = await prisma.usageReservation.findUnique({ where: { id: 'REZ-4' } });
  assert.equal(rez.status, 'RESERVED', 'aşırı düzeltme yok: normal yolda bırakma OLMAMALI');
  assert.equal(rez.jobTrackerId, 'trk-1');
  assert.equal(rez.queueJobId, 'is-yeni');
});

/* ══════ 3) KURULUMUN İLK TARAMASI: FREE "ÖMÜR BOYU 1 TARAMA" UYGULANIYOR ══════ */

test('FREE kurulumun ilk taraması ölçüm hakkından düşüyor', async () => {
  const karar = await ilkTaramaHakkiniAyir({ tenantId: TENANT, workspaceId: WS });
  assert.equal(karar.calissin, true);
  assert.ok(karar.rezervasyonId, 'ESKİ KODDA REZERVASYON YOKTU: tarama hiçbir kovadan düşmüyordu');

  const rez = await prisma.usageReservation.findUnique({ where: { id: karar.rezervasyonId } });
  assert.equal(rez.operation, USAGE_OPERATIONS.MANUAL_SCAN);
  /* ⚠️ 2026-10-03: ücretsiz kredi AYDA BİR yenileniyor, dönem anahtarı da
     aylık. Ölçülen şey değişmedi: kurulumun ilk taraması ölçüm kovasından
     düşüyor mu. Site slotu hâlâ ömür boyu (ayrı sayaç). */
  assert.match(rez.periodKey, /^\d{4}-\d{2}$/, 'FREE ölçüm dönemi aylık olmalı');
});

test('FREE: SİL + YENİDEN EKLE ikinci ilk-taramayı AÇMIYOR (asıl kaçak)', async () => {
  /* ⚠️ SİTE SLOTU TARAFI 08-28'DE AYRICA KAPATILDI (`usageService`de FREE'ye
     ömür boyu kurulum sayacı; nöbetçisi `test/site-slotu-geri-donusumu.test.js`).
     BU TESTİN ÖLÇTÜĞÜ ŞEY ODUR DEĞİL: buradaki ilk tenant doğrudan SEED ediliyor,
     yani ONBOARDING `UsageEvent`i hiç yazılmıyor ve site slotu bu kurguda hâlâ
     açık. Kasıtlı: ölçüm kovasının (MANUAL_SCAN) TEK BAŞINA da kaçağı kapattığını
     görmek istiyoruz. İki kapı üst üste duruyor; biri diğerinin yerine geçmiyor. */
  const ilk = await ilkTaramaHakkiniAyir({ tenantId: TENANT, workspaceId: WS });
  await prisma.usageReservation.update({
    where: { id: ilk.rezervasyonId }, data: { status: 'CONSUMED', consumedAt: new Date() },
  });
  await prisma.usageEvent.create({
    data: {
      workspaceId: WS, tenantId: TENANT, reservationId: ilk.rezervasyonId,
      operation: USAGE_OPERATIONS.MANUAL_SCAN, periodKey: 'lifetime', amount: 1, reason: 'ilk tarama',
    },
  });

  // Kullanıcı siteyi siliyor (sert silme) ve yenisini ekliyor.
  await prisma.tenant.delete({ where: { id: TENANT } });
  const siteSlotu = await reserveUsage({
    workspaceId: WS, operation: USAGE_OPERATIONS.ONBOARDING, reason: 'ikinci kurulum',
  });
  assert.ok(siteSlotu, 'bu kurguda site slotu açık kalmalı (ONBOARDING olayı yazılmadı); ölçüm kovası tek başına sınanıyor');

  prisma.__seed('tenant', [{
    id: 'tnt-2', name: 'Kaçak 2', url: 'https://kacak2.test', workspaceId: WS, isActive: true,
  }]);
  const ikinci = await ilkTaramaHakkiniAyir({ tenantId: 'tnt-2', workspaceId: WS });

  assert.equal(ikinci.calissin, false,
    'ESKİ KODDA HER TURDA 120 SAĞLAYICI ÇAĞRISI YANIYORDU (5 sorgu × 3 tekrar × 8 motor)');
  assert.equal(ikinci.rezervasyonId, null);
  assert.match(ikinci.sebep, /ölçüm hakkı/);
});

test('ücretli pakette kurulum taraması koşuyor (aşırı düzeltme yok)', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  const karar = await ilkTaramaHakkiniAyir({ tenantId: TENANT, workspaceId: WS });
  assert.equal(karar.calissin, true);
  const rez = await prisma.usageReservation.findUnique({ where: { id: karar.rezervasyonId } });
  assert.notEqual(rez.periodKey, 'lifetime', 'ücretli pakette hak aylık yenilenir');
});

test('workspace\'siz tenant (operatör/pilot) muaf: rezervasyon YOK, tarama koşuyor', async () => {
  const karar = await ilkTaramaHakkiniAyir({ tenantId: 'tnt-pilot', workspaceId: null });
  assert.equal(karar.calissin, true);
  assert.equal(karar.rezervasyonId, null);
  assert.equal(await prisma.usageReservation.count(), 0);
});

test('kurulum işlemcisi rezervasyonu ilk tarama işine GERÇEKTEN geçiriyor', () => {
  /* ⚠️ NEDEN METİN ÜZERİNDEN: `processOnboarding` ilk satırda `onboardFromUrl`
     ile AĞA çıkıyor (site çekimi), takım ise hermetik (test/setup.js). Kararın
     kendisi yukarıda davranışsal olarak ölçüldü; burada kilitlenen tek şey
     kablonun takılı olduğu. Kablo koparsa hak rezerve edilir ama iş onu
     taşımaz, yani rezervasyon 6 saat asılı kalır ve tarama yine bedava koşar. */
  const kaynak = fs.readFileSync(
    path.join(ROOT, 'services/queue/processors/onboardingProcessor.js'), 'utf8',
  ).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  const cagriBasi = kaynak.indexOf('firstScan: true');
  assert.ok(cagriBasi > 0, 'ilk tarama çağrısı bulunamadı (yeniden adlandırıldıysa bu testi güncelle)');
  const blok = kaynak.slice(cagriBasi - 400, cagriBasi + 200);
  assert.match(blok, /ilkTaramaHakkiniAyir/, 'ilk tarama artık hak ayırmadan kuyruğa giriyor');
  assert.match(blok, /usageReservationId:\s*ilkTarama\.rezervasyonId/,
    'rezervasyon işe geçirilmiyor: hak yanar, tüketim hiç yazılmaz');
});

/* ═══════ 4) POST /:id/queries/regenerate · PLAN + KOTA KAPISI ═══════ */

test('rota dizilimi: limitleyici → sahiplik → plan → kota → settle', () => {
  /* ⚠️ NEDEN METİN ÜZERİNDEN: `routes/*.js` import etmek controller → service
     zinciriyle Redis'e bağlanıyor (aynı gerekçe `tenant-route-guard.test.js`te
     yazılı). Kapıların DAVRANIŞI hemen aşağıda ayrıca ölçülüyor; burada
     kilitlenen şey rotanın gerçekten o kapıları takıyor olması ve SIRA. */
  const kaynak = fs.readFileSync(path.join(ROOT, 'routes/tenants.js'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  const baslangic = kaynak.indexOf("'/:id/queries/regenerate'");
  assert.ok(baslangic > 0, 'regenerate rotası bulunamadı');
  const blok = kaynak.slice(baslangic, kaynak.indexOf(');', baslangic));

  const sira = ['writeLimiter', 'requireTenantAccess', 'requirePlanFeature', 'usageGuard', 'settleUsage']
    .map((ad) => ({ ad, yer: blok.indexOf(ad) }));
  for (const { ad, yer } of sira) {
    assert.ok(yer > -1, `${ad} kapısı yok: uç istek başına 3-4 ücretli LLM çağrısı yapıyor`);
  }
  for (let i = 1; i < sira.length; i += 1) {
    assert.ok(sira[i].yer > sira[i - 1].yer,
      `sıra bozuk: ${sira[i - 1].ad} → ${sira[i].ad} beklenirken tersi yazılmış`);
  }
  assert.match(blok, /USAGE_OPERATIONS\.MANUAL_SCAN/, 'kota kovası ölçüm kovası olmalı');
});

/** Rotadaki zinciri gerçek ara katmanlarla kurar; hangi adımda durduğunu döndürür. */
async function kapiZinciriniKostur({ role = 'CLIENT', workspaceId = WS, handler }) {
  const req = mockReq({ params: { id: TENANT }, user: { role, workspaceId }, method: 'POST' });
  req.baseUrl = '/api/tenants';
  req.route = { path: '/:id/queries/regenerate' };
  const res = mockRes();

  const planHatasi = await runMiddleware(requirePlanFeature('aiVisibility'), req, res);
  if (planHatasi) return { hata: planHatasi, req, res, handlerCagrildi: false };

  const kotaHatasi = await runMiddleware(
    usageGuard(USAGE_OPERATIONS.MANUAL_SCAN, {
      tenantId: (r) => r.params.id,
      reason: (r) => `api:queries-regenerate:${r.params.id}`,
    }),
    req,
    res,
  );
  if (kotaHatasi) return { hata: kotaHatasi, req, res, handlerCagrildi: false };

  let handlerCagrildi = false;
  const sarmalanmis = settleUsage(async (rq, rs) => {
    handlerCagrildi = true;
    await handler(rq, rs);
  }, { reason: 'queries-regenerate-failed', bekle: async () => {} });

  try {
    await sarmalanmis(req, res, () => {});
    return { hata: null, req, res, handlerCagrildi };
  } catch (err) {
    return { hata: err, req, res, handlerCagrildi };
  }
}

test('kredisi bitmiş FREE hesapta LLM HİÇ ÇAĞRILMIYOR (402)', async () => {
  /* ⚠️ 2026-10-02: ücretsiz kademeyi sınırlayan şey `manualScans:1` kovası
     değil KREDİ (ömür boyu 15, bir ölçüm 10). Kapatılan delik aynı: kapısız
     uçta 30/dk × 3 LLM = dakikada 90 çağrı. */
  await prisma.workspace.update({ where: { id: WS }, data: { krediBakiyesi: 3 } });

  const { hata, handlerCagrildi } = await kapiZinciriniKostur({
    handler: async () => { throw new Error('buraya gelinmemeliydi'); },
  });

  assert.equal(hata?.statusCode, 402, 'ESKİ KODDA HİÇBİR KAPI YOKTU: 30/dk × 3 LLM = dakikada 90 çağrı');
  assert.equal(handlerCagrildi, false);
});

test('hakkı olan hesapta uç çalışıyor ve kota gerçekten yanıyor', async () => {
  const { hata, handlerCagrildi } = await kapiZinciriniKostur({
    handler: async (_rq, rs) => { rs.status(200).json({ error: false, regenerated: true }); },
  });

  assert.equal(hata, null);
  assert.equal(handlerCagrildi, true);
  const olaylar = await prisma.usageEvent.findMany({ where: { workspaceId: WS } });
  assert.equal(olaylar.length, 1, 'kapı eklendi ama tüketim yazılmıyorsa kota sonsuz kalır');
  assert.equal(olaylar[0].operation, USAGE_OPERATIONS.MANUAL_SCAN);
});

test('üretim patlarsa kota GERİ VERİLİYOR (müşteri boşa ödemiyor)', async () => {
  const { hata, handlerCagrildi } = await kapiZinciriniKostur({
    handler: async () => { const e = new Error('AI şu an yeni sorgu üretemedi'); e.statusCode = 503; throw e; },
  });

  assert.equal(handlerCagrildi, true);
  assert.equal(hata?.statusCode, 503, 'hata yukarı gitmeli; yutulursa panel başarı sanır');
  assert.equal(await prisma.usageEvent.count(), 0);
  const rezervasyonlar = await prisma.usageReservation.findMany({ where: { workspaceId: WS } });
  assert.equal(rezervasyonlar[0].status, 'RELEASED');
});

/* ═════ 5) YENİDEN ÜRETİM: AĞIRLIKLAR ÜRETİM BAŞARILI OLMADAN SİLİNMİYOR ═════ */

function agirlikliTenant() {
  prisma.__seed('tenant', [{
    id: 'tnt-agirlik',
    name: 'Ağırlık Ltd',
    url: 'https://agirlik.test',
    workspaceId: WS,
    isActive: true,
    trackedQueries: ['istanbul çatı ustası', 'çatı yalıtımı fiyat'],
    queryWeights: { 'istanbul çatı ustası': 3 },
    queryVersions: null,
  }]);
}

test('üretim BOŞ dönerse ağırlıklar duruyor ve yanıt "korundu" yalanını söylemiyor', async () => {
  /* ⚠️ ESKİ KOD: `queryWeights: AGIRLIK_YOK` snapshot ile aynı update'te, yani
     üretimden ÖNCE yazılıyordu. Üretim boş dönünce sorgular yerinde kalıyor,
     AĞIRLIKLAR SİLİNMİŞ oluyordu ve yanıt 200 + "mevcut set korundu" diyordu.
     `queryWeights` panelde `weightedScore`u besliyor. */
  agirlikliTenant();

  await assert.rejects(
    () => yenidenUretimAkisi('tnt-agirlik', { yenidenUret: async () => [] }),
    (err) => {
      assert.equal(err.statusCode, 503);
      assert.equal(err.details?.code, 'QUERY_GENERATION_FAILED');
      assert.match(err.message, /korundu/);
      return true;
    },
  );

  const tenant = await prisma.tenant.findUnique({ where: { id: 'tnt-agirlik' } });
  assert.deepEqual(tenant.queryWeights, { 'istanbul çatı ustası': 3 },
    'ESKİ KODDA BURASI null İDİ: kullanıcının önem sıralaması sessizce silinirdi');
  assert.deepEqual(tenant.trackedQueries, ['istanbul çatı ustası', 'çatı yalıtımı fiyat']);
  assert.equal(tenant.queryVersions.length, 1, 'snapshot yine alınmalı: geri yükleme yolu kapanmasın');
  assert.deepEqual(tenant.queryVersions[0].weights, { 'istanbul çatı ustası': 3 });
});

test('üretim BAŞARILIYSA ağırlıklar sıfırlanıyor (eski metinlere anahtarlıydı)', async () => {
  agirlikliTenant();

  const govde = await yenidenUretimAkisi('tnt-agirlik', {
    yenidenUret: async (id) => {
      await prisma.tenant.update({
        where: { id }, data: { trackedQueries: ['ankara çatı ustası önerisi'] },
      });
      return ['ankara çatı ustası önerisi'];
    },
  });

  assert.equal(govde.regenerated, true);
  const tenant = await prisma.tenant.findUnique({ where: { id: 'tnt-agirlik' } });
  assert.equal(tenant.queryWeights, null, 'yeni sette eski ağırlıkların karşılığı yok');
  assert.deepEqual(govde.queries.map((q) => q.text), ['ankara çatı ustası önerisi']);
  assert.equal(govde.queries[0].weight, 1);
});
