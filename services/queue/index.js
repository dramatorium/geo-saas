/**
 * BullMQ kuyruk tanımları + enqueue yardımcıları.
 *
 *  - onboarding-queue        : ham URL -> Tenant + asset üretimi
 *  - citation-scanner-queue  : Tenant -> Gemini atıf taraması -> CitationMetric
 *  - asset-generation-queue  : Tenant -> boostEngine -> AssetCache
 *
 * Her enqueue, bir JobQueueTracker (PENDING) kaydı açar ve trackerId'yi iş
 * verisine ekler; worker yaşam döngüsünü (ACTIVE/COMPLETED/FAILED) günceller.
 */

import crypto from 'node:crypto';
import { Queue } from 'bullmq';
import connection from './connection.js';
import prisma from '../db/prisma.js';
import { createTracker, setTrackerStatus } from './jobTracker.js';
import { ATLAMA_KODLARI, atlamaNotu } from './jobSkip.js';
import { attachUsageReservation, releaseUsageReservation } from '../billing/usageService.js';
import logger from '../logger.js';
import { tasinacakBaglam } from '../observability/izlem.js';
import { taramaOnceligi, bekleyenIsSayisi } from './oncelik.js';

export const QUEUE_NAMES = {
  AGENT_RUN: 'agent-run-queue',
  ONBOARDING: 'onboarding-queue',
  CITATION: 'citation-scanner-queue',
  ASSET_GEN: 'asset-generation-queue',
  COMPARISON: 'comparison-queue',
  /* Teknik SEO taraması (kırık link + yönlendirme zinciri + kopya içerik).
     ⚠️⚠️ NEDEN YENİ KUYRUK (08-14, AI ölçümü turu): "SEO Paketi" paketinde
        haftalık nöbet artık ATIF taraması değil TEKNİK SEO taraması koşturuyor.
        `crawlTenantSite` bugüne kadar YALNIZ HTTP ucundan, istek içinde senkron
        çağrılıyordu; nöbetten doğrudan çağırmak tenant başına ≤12 sayfa GET +
        ≤40 HEAD isteğini haftalık turun içine sıraya dizerdi (25 tenant'ta tur
        süresi kilit TTL'sini zorlar). Kuyruk ayrıca tekrar denemeyi, devre
        kesiciyi ve `JobQueueTracker` görünürlüğünü bedava veriyor. */
  SEO_CRAWL: 'seo-crawl-queue',
  /* Okami Studio AI Writer (sayfa seviyesinde içerik üretimi).
     ⚠️ NEDEN AYRI KUYRUK: ASSET_GEN tenant seviyesinde site-geneli GEO varlığı
        üretiyor ve `assetDeduplicationId` tenant başına tekilleştiriyor. Studio
        işleri DOKÜMAN + GÖREV başına tekilleşmek zorunda (aynı sayfaya hem
        başlık hem SSS istenebilir, ikisi ayrı iş). Aynı kuyruğa koymak ya
        tekilleştirmeyi bozardı ya da iki farklı dedupe stratejisini tek kuyruğa
        sıkıştırırdı.
     ⚠️ MALİYET: iş başına 1 LLM çağrısı; kota CONTENT_DRAFT kovasından yanıyor
        (services/studio/writerService.js). */
  STUDIO_WRITE: 'studio-writer-queue',
  DLQ: 'dead-letter-queue',
};

/** 429 / ağ hataları için iş-seviyesi exponential backoff. */
export const DEFAULT_JOB_OPTIONS = {
  attempts: 5,
  backoff: { type: 'exponential', delay: 5000 },
  removeOnComplete: { count: 1000 },
  removeOnFail: { count: 5000 },
};

/**
 * `JobQueueTracker.context` için güvenli DİZE üretir.
 *
 * ⚠️⚠️ ÖLÇÜLMÜŞ BUG (08-14, yeni tur). Kolon `String?`; `enqueueAssetGeneration`
 *    ise çağıranın verdiği `data.context`i OLDUĞU GİBİ geçiriyordu ve iki gerçek
 *    çağıran oraya NESNE veriyor:
 *      - `services/boost/contentMonitor.js` → {reason:'website-content-changed', …}
 *      - `services/analytics/trendEngine.js` → {reason:'content-gap', boostPolicy:{…}}
 *    Yerel Postgres + gerçek istemciyle ölçüldü (ölçüm betiği kalıcı değil):
 *      PrismaClientValidationError · "Argument `context`: Invalid value provided.
 *      Expected String or Null, provided Object."
 *    `createTracker` bu hatayı YUTUYOR ve `null` dönüyor, yani izleme kaydı HİÇ
 *    OLUŞMUYORDU: nöbetin açtığı Boost işleri panelin "Son işlemler" listesinde
 *    hiç görünmedi ve iş plan/kota yüzünden atlandığında `ATLANDI::` damgası da
 *    yazılamadı (damga trackerId'ye yazılıyor, o da null).
 * ⚠️ NEDEN JSON.stringify DEĞİL: kolon indeksli ve eşitlikle sorgulanıyor
 *    (`getOnboardingStatus` → `context:'ONBOARDING'`). Mevcut sözlük kısa
 *    etiketlerden oluşuyor (ONBOARDING/FIRST_SCAN/MANUAL_SCAN…); oraya 400
 *    karakterlik JSON yazmak hem indeksi hem paneli bozardı.
 * ⚠️ SIRA: dize → nesnenin `reason` alanı → `data.source`. `reason` "iş neden
 *    açıldı" sorusunun zaten var olan cevabı; ayrıntı (hedef sorgular, politika)
 *    `BoostRun.context` (Json?) kolonunda duruyor, burada tekrarlanmıyor.
 */
export function izlemeBaglami(data = {}) {
  const aday = data?.context;
  if (typeof aday === 'string' && aday.trim()) return aday.trim().slice(0, 120);
  if (aday && typeof aday === 'object' && !Array.isArray(aday)
      && typeof aday.reason === 'string' && aday.reason.trim()) {
    return aday.reason.trim().slice(0, 120);
  }
  if (typeof data?.source === 'string' && data.source.trim()) return data.source.trim().slice(0, 120);
  return null;
}

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value instanceof Date) return value.toISOString();
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value).sort().map((key) => [key, stableValue(value[key])])
    );
  }
  return value;
}

export function assetDeduplicationId(data) {
  if (!data?.tenantId) throw new Error('asset queue dedupe: tenantId gerekli.');
  const intent = stableValue({
    tenantId: data.tenantId,
    source: data.source || null,
    variation: Boolean(data.variation),
    context: data.context || null,
  });
  const digest = crypto.createHash('sha256').update(JSON.stringify(intent)).digest('hex').slice(0, 24);
  return `asset-${data.tenantId}-${digest}`;
}

export const onboardingQueue = new Queue(QUEUE_NAMES.ONBOARDING, {
  connection,
  defaultJobOptions: DEFAULT_JOB_OPTIONS,
});
export const citationQueue = new Queue(QUEUE_NAMES.CITATION, {
  connection,
  defaultJobOptions: DEFAULT_JOB_OPTIONS,
});
export const assetQueue = new Queue(QUEUE_NAMES.ASSET_GEN, {
  connection,
  defaultJobOptions: DEFAULT_JOB_OPTIONS,
});
export const comparisonQueue = new Queue(QUEUE_NAMES.COMPARISON, {
  connection,
  defaultJobOptions: DEFAULT_JOB_OPTIONS,
});
/* ⚠️ SEO taraması MÜŞTERİNİN KENDİ sitesine yük bindiriyor (ücretli API değil).
   `attempts` bilerek 2: `crawlTenantSite` asla fırlatmıyor (hatayı
   `{skipped:true,reason:'error'}` olarak döndürüyor), yani 5 denemenin karşılığı
   yok; kalan iki deneme yalnız kuyruk/altyapı hatası için. */
export const seoCrawlQueue = new Queue(QUEUE_NAMES.SEO_CRAWL, {
  connection,
  defaultJobOptions: { ...DEFAULT_JOB_OPTIONS, attempts: 2 },
});
/* ⚠️⚠️ `attempts: 1` — STUDIO YAZARI TEKRAR DENENMEZ, BİLEREK.
   Varsayılan 5 deneme burada felaket olurdu: her deneme YENİ bir LLM çağrısı
   demek, yani tek bir kullanıcı isteği beş kez faturalanır. Daha kötüsü, üretim
   BAŞARILI olup kalıcılaştırma hata verirse tekrar denemeler aynı sayfa için
   birbirinden hafifçe farklı beş taslak yaratır (model deterministik değil) ve
   kullanıcı hangisinin "gerçek" olduğunu bilemez.
   Geçici altyapı hatalarında doğru davranış kullanıcının tekrar istemesi;
   kota rezervasyonu hata yolunda zaten geri bırakılıyor. */
export const studioWriteQueue = new Queue(QUEUE_NAMES.STUDIO_WRITE, {
  connection,
  defaultJobOptions: { ...DEFAULT_JOB_OPTIONS, attempts: 1 },
});
/* ⚠️⚠️ `attempts: 1` — AJAN KOŞUMU TEKRAR DENENMEZ, Studio yazarıyla AYNI
   gerekçe ve bir tane daha: her deneme yeni bir LLM çağrısı, yani tek istek
   birden çok kez faturalanır. Ek olarak ONAY TEK KULLANIMLIK: ilk deneme onayı
   tüketirse ikinci deneme "onay kullanılmış" diye düşer ve kullanıcı sebebini
   anlamayan bir hata görür. Geçici arızada doğru davranış kullanıcının tekrar
   istemesi. */
export const agentRunQueue = new Queue(QUEUE_NAMES.AGENT_RUN, {
  connection,
  defaultJobOptions: { ...DEFAULT_JOB_OPTIONS, attempts: 1 },
});

// DLQ: tekrar denenmez (attempts:1); circuit breaker buraya park eder.
export const dlqQueue = new Queue(QUEUE_NAMES.DLQ, {
  connection,
  defaultJobOptions: { attempts: 1, removeOnComplete: false, removeOnFail: false },
});

/**
 * `queue.add` + izleyici emniyeti, TEK GÖVDEDE.
 *
 * ⚠️⚠️ NEDEN AYRI FONKSİYON (2026-08-28 bulgusu). Kural 2026-08-22'de yalnız
 *    `enqueueCitationScan`a yazılmıştı; kardeş BEŞ fonksiyonda (onboarding,
 *    boost, seo-crawl, studio-write, comparison) YOKTU. İzleyici satırı `add`den
 *    ÖNCE açılıyor, yani Redis düştüğünde `add` fırlatıyor ve satır SONSUZA
 *    KADAR `PENDING` kalıyordu; `services/maintenance/retention.js` yalnız
 *    COMPLETED/FAILED/SKIPPED siliyor, PENDING'i bilerek koruyor.
 *    İki ölçülmüş bedeli var:
 *      1. `bekleyenIsSayisi` o çöp satırları sayıyor: sızmış 50 satır biriken
 *         bir workspace'in TÜM manuel taramaları kalıcı olarak `200 + 100 = 300`e,
 *         yani rakip taraması sınıfının tabanına düşüyor. Gürültülü komşu cezası
 *         gerçek kuyruk derinliğini değil ÇÖPÜ cezalandırmaya başlıyor.
 *      2. `dailyScanHeartbeat` "son 20 saatte tarama işi açılmış" diye o
 *         tenant'ın GERÇEK günlük taramasını atlıyor.
 * ⚠️ AMAÇ, DESENİ ATLAMAYI İMKÂNSIZ KILMAK: yeni bir kuyruk eklendiğinde
 *    `queue.add`i doğrudan çağırmak yerine bu gövdeden geçmek zorunda. Kural altı
 *    yere kopyalansaydı yedincisi yine unutulurdu (bu depoda tam olarak böyle oldu).
 * ⚠️ ÇÖZÜM KAYNAKTA, SÜPÜRMEDE DEĞİL. `takiliIsleriCoz` 6 saatlik eşikle PENDING
 *    süpürüyor ama cron'a BAĞLANMADI ve bağlanmamalı: ölçülen kapasiteye göre
 *    (1000 tenant = 2,8-11,8 gün birikme) meşru bekleyen işler 6 saati kolayca
 *    aşıyor ve süpürme onları FAILED yazıp yeniden kuyruğa da KOYMUYOR. Naif
 *    bağlama, sızıntıyı kapatırken gerçek işleri öldürürdü.
 * ⚠️ İzleyici kapatma HATASI YUTULUYOR (`.catch(() => {})`) ama `add` hatası
 *    FIRLATILIYOR: çağıran işin açıldığını sanmamalı. Ters sırada, DB de düşmüşse
 *    asıl arıza (Redis) ikincil bir hatanın altında kaybolurdu.
 */
async function izleyiciliEkle(queue, isAdi, isVerisi, {
  trackerId = null,
  secenekler = undefined,
  setTrackerStatusFn = setTrackerStatus,
} = {}) {
  try {
    return await queue.add(isAdi, isVerisi, secenekler);
  } catch (err) {
    if (trackerId) {
      await setTrackerStatusFn(trackerId, 'FAILED', {
        errorLog: `Kuyruğa eklenemedi: ${err?.message || err}`,
      }).catch(() => {});
    }
    throw err;
  }
}

/* ⚠️⚠️ HER İŞ YÜKÜ İZLEM KİMLİĞİ TAŞIYOR (08-21). `tasinacakBaglam()` o an
   çalışan HTTP isteğinin bağlamını okuyor; worker `isBaglami` ile geri kuruyor.
   Bu iki satır olmadan zincir tam kuyrukta kopuyor ve "isteği gönderdim, iş
   çalıştı mı" sorusu logdan cevaplanamıyor.
   ⚠️ Bağlam yoksa (cron/açılış) `{}` dönüyor ve worker kendi kimliğini
      üretiyor; yani zincir yine var, yalnız HTTP ucu yok. */
export async function enqueueOnboarding(data, {
  queue = onboardingQueue,
  createTrackerFn = createTracker,
  setTrackerStatusFn = setTrackerStatus,
  attachFn = attachUsageReservation,
} = {}) {
  const trackerId = await createTrackerFn('ONBOARDING', data.tenantId || null, {
    workspaceId: data.workspaceId || null,
    context: 'ONBOARDING',
  });
  // ⚠️ `add` patlarsa izleyici FAILED kapanıyor (gerekçe: `izleyiciliEkle`).
  const job = await izleyiciliEkle(queue, 'onboard', { ...data, trackerId, izlem: tasinacakBaglam() }, {
    trackerId, setTrackerStatusFn,
  });
  if (data.usageReservationId) {
    await attachFn(data.usageReservationId, { jobTrackerId: trackerId, queueJobId: job.id });
  }
  return job;
}

/**
 * Tekilleştirmeye takılan taramanın rezervasyonunu HEMEN bırakır.
 *
 * ⚠️⚠️ NEDEN HEMEN (08-19 hata düzeltmesi): tekilleştirme kararı verildiğinde
 *    REZ-2 (ikinci isteğin rezervasyonu) ne tüketiliyor ne bırakılıyordu. Onu
 *    açan iş hiç koşmayacağı için `consumeUsageReservation` da hiç
 *    çağrılmıyor; kotayı `sweepStaleReservations`ın 6 SAATLİK penceresi
 *    çözene kadar tutuyordu. `seo-danismanlik` paketinde aylık AI ölçüm hakkı
 *    2, yani kazara çift tıklama ayın hakkının yarısını yarım gün kilitliyordu.
 *    Aynı gerekçe `citationScannerProcessor`ın plan-atlama dalında da yazılı;
 *    orada bırakılıyordu, burada bırakılmıyordu.
 * ⚠️ Bırakma patlarsa iş yine tekilleştirilmiş sayılır (uyarı loglanır):
 *    çağırana hata fırlatmak, zaten kuyrukta olan taramayı da iptal ettirirdi.
 */
async function tekrarRezervasyonunuBirak(data, mevcutIsId, releaseFn) {
  if (!data?.usageReservationId) return;
  await releaseFn(data.usageReservationId, `dedupe:citation:${mevcutIsId}`)
    .catch((err) => logger.warn('[citation] tekilleştirilen taramanın rezervasyonu bırakılamadı', {
      tenantId: data.tenantId || null,
      reservationId: data.usageReservationId,
      error: err.message,
    }));
}

export async function enqueueCitationScan(data, {
  queue = citationQueue,
  db = prisma,
  createTrackerFn = createTracker,
  setTrackerStatusFn = setTrackerStatus,
  releaseFn = releaseUsageReservation,
  attachFn = attachUsageReservation,
} = {}) {
  /* ⚠️⚠️ TEKİLLEŞTİRME (08-17 hata düzeltmesi). En pahalı iş bu (5 sorgu × 3
     tekrar × 8 motor = 120 sağlayıcı çağrısı) ve tek freni yoktu: panelde
     taramayı tetikleyen İKİ ayrı giriş var ve ilk çağrı portföy isteğini
     bitirmişse iki POST birden gidiyor.
     Kardeş kuyrukların ÜÇÜNDE de bu kural yazılı: `enqueueSeoCrawl` gün bazlı
     anahtar + 20 saatlik tazelik, `enqueueStudioWrite` doküman+görev anahtarı
     ("çift tıklama = çift LLM çağrısı"), `dailyScanHeartbeat` 20 saatlik çift
     taraflı dedupe. Kural üç yerde var, en pahalı ve KOTADAN DÜŞEN dördüncü
     yerde yoktu.
     ⚠️ Anahtar `scheduled`/`competitorId`/`firstScan` ayrımını taşıyor: farklı
        amaçlı taramaların birbirini yutmaması için. Aynı tenant için aynı
        türden ikinci bir iş, birincisi kuyrukta ya da aktifken açılmıyor.
     ⚠️ `seo-danismanlik` paketinde aylık AI ölçüm hakkı 2; kazara iki tetikleme
        ayın hakkının yarısını yakıyordu. */
  const tekillikAnahtari = [
    'citation',
    data.tenantId || 'yok',
    data.competitorId || 'self',
    data.scheduled ? 'sch' : (data.firstScan ? 'first' : 'manual'),
  ].join('-');

  /* ⚠️⚠️ KONTROL 1, İZLEYİCİDEN ÖNCE (08-19; kardeşlerinde vardı, burada yoktu).
     İş HÂLÂ duruyorsa `JobQueueTracker` satırı hiç açılmadan mevcut iş dönüyor.
     Açılsaydı o satırı hiçbir worker tüketmez ve KALICI `PENDING` kalırdı;
     `services/maintenance/retention.js` PENDING'i bilerek korumuyor, yani
     kendiliğinden de temizlenmezdi. İkinci ve daha pahalı sonucu:
     `dailyScanHeartbeat` "son 20 saatte tarama İŞİ açılmış" diye o tenant'ın
     GERÇEK günlük taramasını atlıyordu (`jobQueueTracker.findFirst`, durum
     süzgeci yok). Yani sahte bir bekleyen iş, ödenmiş bir ölçümü düşürüyordu. */
  const mevcutIsId = await queue.getDeduplicationJobId(tekillikAnahtari);
  if (mevcutIsId) {
    const mevcutIs = await queue.getJob(mevcutIsId);
    if (mevcutIs) {
      await tekrarRezervasyonunuBirak(data, mevcutIsId, releaseFn);
      return mevcutIs;
    }
  }

  /* ⚠️⚠️ SAYIM İZLEYİCİDEN ÖNCE (2026-08-22 denetim bulgusu). `bekleyenIsSayisi`
     `status: 'PENDING'` sayıyor ve izleyici satırı PENDING olarak açılıyor;
     sayım sonraya kalınca iş KENDİNİ sayıyordu. Ölçüldü: ilk manuel tarama
     `priority = 202` alıyordu (`SINIF.MANUEL = 200` beklenir), bomboş bir
     workspace'in ilk taraması `102` (`SINIF.ILK_TARAMA = 100` beklenir).
     Kayma tekdüze (+2) olduğu için sınıflar arası sıralamayı bozmuyordu, ama
     ceza tabanını sistematik olarak yanlış yerden başlatıyordu. */
  const bekleyen = await bekleyenIsSayisi(db, data.workspaceId);

  const trackerId = await createTrackerFn('CITATION_SCAN', data.tenantId || null, {
    workspaceId: data.workspaceId || null,
    context: data.firstScan
      ? 'FIRST_SCAN'
      : (data.scheduled
          ? (data.competitorId ? 'SCHEDULED_COMPETITOR_SCAN' : 'SCHEDULED_SCAN')
          : (data.competitorId ? 'COMPETITOR_BASELINE' : 'MANUAL_SCAN')),
  });
  /* ⚠️⚠️ ÖNCELİK (08-21). Kuyruk bugüne kadar TAMAMEN FIFO'ydu ve haftalık
     nöbet tüm tenant'ları tek turda ekliyor; müşteri "şimdi tara" dediğinde
     işi o partinin TAMAMININ arkasına giriyordu. Ölçülen kapasite günde
     355-85 tarama, yani bekleme saatlere çıkıyordu.
     ⚠️ Kiracı cezası da burada: `AGENCY` ayda 300 manuel tarama veriyor, düz
        bir öncelik kuralında tek ajans günlük kapasitenin %85'ini yiyip
        herkesi aç bırakırdı. Gerekçenin tamamı `oncelik.js` başında. */
  const oncelik = taramaOnceligi({
    scheduled: data.scheduled,
    firstScan: data.firstScan,
    competitorId: data.competitorId,
    bekleyenIs: bekleyen,
  });
  /* ⚠️⚠️ `add` PATLARSA İZLEYİCİ KAPATILIYOR (2026-08-22 denetim bulgusu).
     Gövde 2026-08-28'de `izleyiciliEkle`ye taşındı; kural o turda YALNIZ burada
     yazılıydı ve kardeş beş kuyrukta yoktu. Gerekçenin tamamı orada. */
  const addedJob = await izleyiciliEkle(
    queue,
    'scan',
    { ...data, trackerId, izlem: tasinacakBaglam() },
    {
      trackerId,
      setTrackerStatusFn,
      secenekler: { deduplication: { id: tekillikAnahtari }, priority: oncelik },
    },
  );
  const persistedJob = await queue.getJob(addedJob.id);
  /* ⚠️⚠️ KONTROL 2, `add`DEN SONRA (kardeşlerinin ikinci kontrolü). Dedupe
     ANAHTARI Redis'te duruyor ama iş silinmişse (DLQ replay, elle
     `job.remove()`, removeOnComplete penceresi) 1. adım "iş yok" der, biz
     izleyiciyi açarız, `add` ise BullMQ tarafında MEVCUT işi döndürür.
     ⚠️ ATLAMA, HATA DEĞİL: `ATLAMA_KODLARI.TEKRAR` damgası panelin kırmızı hata
        satırı basmasını engelliyor (kardeşlerinde de böyle). */
  if (trackerId && persistedJob?.data?.trackerId !== trackerId) {
    await setTrackerStatusFn(trackerId, 'COMPLETED', {
      errorLog: atlamaNotu(
        `Aynı atıf taraması zaten kuyrukta (${addedJob.id}); tekrar işlenmedi.`,
        ATLAMA_KODLARI.TEKRAR,
      ),
    });
    await tekrarRezervasyonunuBirak(data, addedJob.id, releaseFn);
    return persistedJob || addedJob;
  }
  if (data.usageReservationId) {
    await attachFn(data.usageReservationId, {
      jobTrackerId: trackerId,
      queueJobId: addedJob.id,
      tenantId: data.tenantId,
    });
  }
  return persistedJob || addedJob;
}

export async function enqueueAssetGeneration(data, {
  queue = assetQueue,
  createTrackerFn = createTracker,
  setTrackerStatusFn = setTrackerStatus,
} = {}) {
  const deduplicationId = assetDeduplicationId(data);
  const existingJobId = await queue.getDeduplicationJobId(deduplicationId);
  if (existingJobId) {
    const existingJob = await queue.getJob(existingJobId);
    if (existingJob) return existingJob;
  }

  const trackerId = await createTrackerFn('ASSET_GEN', data.tenantId || null, {
    workspaceId: data.workspaceId || null,
    context: izlemeBaglami(data),
  });
  // ⚠️ `add` patlarsa izleyici FAILED kapanıyor (gerekçe: `izleyiciliEkle`).
  const addedJob = await izleyiciliEkle(
    queue,
    'generate',
    { ...data, trackerId, izlem: tasinacakBaglam() },
    { trackerId, setTrackerStatusFn, secenekler: { deduplication: { id: deduplicationId } } },
  );
  const persistedJob = await queue.getJob(addedJob.id);
  if (trackerId && persistedJob?.data?.trackerId !== trackerId) {
    /* Tekilleştirme kararı da HATA DEĞİL, atlamadır: not damgalı yazılıyor ki
       panel bunu kırmızı hata satırı olarak basmasın (eski hâli düz metindi ve
       `hasError` alanını true'ya çeviriyordu). */
    await setTrackerStatusFn(trackerId, 'COMPLETED', {
      errorLog: atlamaNotu(
        `Aynı Boost işi zaten kuyrukta (${addedJob.id}); tekrar işlenmedi.`,
        ATLAMA_KODLARI.TEKRAR,
      ),
    });
  }
  return persistedJob || addedJob;
}

/**
 * Teknik SEO taraması işi (tekilleştirilmiş).
 *
 * ⚠️ TEKİLLEŞTİRME GÜN BAZINDA: aynı tenant için aynı gün ikinci bir iş açılmaz.
 *    Nöbet haftada bir koşuyor ama cron iki worker'da tetiklenebiliyor (dağıtık
 *    kilit bunu zaten kesiyor) ve operatör elle de tetikleyebilir; müşterinin
 *    sitesine aynı gün iki kez ≤52 istek atmak gereksiz.
 * ⚠️ KOTA/REZERVASYON YOK, BİLEREK: tarama ücretli API harcamıyor, müşterinin
 *    KENDİ sitesine sınırlı HTTP atıyor. Aynı gerekçe HTTP ucunda da yazılı
 *    (`routes/insights.js` → technical-crawl/run). Fren: bu tekilleştirme +
 *    işlemcinin tazelik kontrolü.
 *
 * ⚠️⚠️ İKİ AYRI TEKİLLEŞTİRME KONTROLÜ VAR VE İKİSİ DE GEREKLİ (08-15 denetimi):
 *    1. Baştaki `getDeduplicationJobId` + `getJob`: iş HÂLÂ duruyorsa izleyici
 *       hiç açılmadan mevcut iş dönüyor (ucuz yol).
 *    2. `add`den SONRAKİ karşılaştırma: dedupe ANAHTARI Redis'te duruyor ama iş
 *       silinmişse (DLQ replay, elle `job.remove()`, removeOnComplete penceresi)
 *       1. adım "iş yok" der, biz izleyiciyi açarız, `add` ise BullMQ tarafında
 *       mevcut işi geri döndürür. O hâlde açtığımız `JobQueueTracker` satırını
 *       hiçbir worker tüketmez: panelin "Son işlemler" listesinde SONSUZA DEK
 *       PENDING duran sahte bir bekleyen iş kalır. Kardeşi
 *       `enqueueAssetGeneration` bu kontrolü yapıyordu, burada eksikti.
 *    ⚠️ ATLAMA, HATA DEĞİL: `ATLAMA_KODLARI.TEKRAR` damgasıyla yazılıyor ki panel
 *       kırmızı hata satırı basmasın (aynı gerekçe Boost tarafında yazılı).
 */
/**
 * Ajan koşumunu kuyruğa alır.
 *
 * ⚠️⚠️ TEKİLLEŞTİRME ANAHTARINDA `onayId` VAR ve olmak zorunda. Anahtar yalnız
 *    `ajan+tenant+gün` olsaydı, aynı gün ikinci kez onay veren kullanıcının
 *    işi SESSİZCE ATLANIRDI ("zaten kuyrukta") ve verdiği onay hiç
 *    kullanılmadan süresi dolardı. Onaysız işlerde (`onayGerekir:false`) gün
 *    bazlı tekilleştirme doğru: aynı gün iki kez tetiklemek aynı işi iki kez
 *    faturalar.
 */
export async function enqueueAgentRun(data, {
  queue = agentRunQueue,
  createTrackerFn = createTracker,
  setTrackerStatusFn = setTrackerStatus,
  now = () => new Date(),
} = {}) {
  if (!data?.ajanAdi) throw new Error('agent run: ajanAdi gerekli.');
  const gun = now().toISOString().slice(0, 10);
  /* ⚠️⚠️ ANAHTAR GİRDİNİN AYIRT EDİCİ ALANINI DA TAŞIYOR (09-06 düzeltmesi).
     Eskiden onaysız işlerde anahtar `agent-run-<ajan>-<tenant>-<gün>` idi ve
     girdiyi hiç içermiyordu. Ölçülen sonuç: kullanıcı revizyon A için
     inceleme başlatıyor (iş kuyrukta ya da koşuyor), aynı pencerede revizyon
     B için de başlatıyor; `enqueueAgentRun` MEVCUT işi döndürüyor, izleyici
     satırı bile açılmıyor ve uç `202 { jobId: <A'nın işi> }` yazıyor. B'ye
     hiç `munazaraRaporu` yazılmıyor, `approveRevision` `munazara === null`
     gördüğü için beyan kapısı da devreye girmiyor ve B BEYANSIZ
     ONAYLANABİLİYOR. Kardeş kuyruk bunu zaten doğru yapıyordu
     (`studio-write-${tenantId}-${documentId}-${task}`).

     ⚠️ Pencere sonsuz değil: BullMQ TTL'siz tekilleştirme anahtarını iş
        `completed`/`failed` olunca siliyor. Ama iş 180 saniyeye kadar
        koşabiliyor ve kuyruk eşzamanlılığı 2, yani pencere dakikalarca sürer.

     ⚠️ AYIRT EDİCİ ALAN GİRDİDEN OKUNUYOR, "hepsini karma" YAPILMIYOR: girdinin
        tamamını anahtara katmak, aynı işi tetikleyen iki isteğin (alanların
        sırası ya da ek bir alan yüzünden) farklı anahtar alması ve
        tekilleştirmenin tamamen ölmesi demekti. */
  const ayirtEdici = data.girdi?.revisionId || data.girdi?.documentId || data.girdi?.draftId || null;
  const deduplicationId = data.onayId
    ? `agent-run-${data.ajanAdi}-${data.onayId}`
    : `agent-run-${data.ajanAdi}-${data.tenantId || 'yok'}-${ayirtEdici || gun}`;
  const existingJobId = await queue.getDeduplicationJobId(deduplicationId);
  if (existingJobId) {
    const existingJob = await queue.getJob(existingJobId);
    /* ⚠️⚠️ ÇAĞIRAN "YENİ İŞ AÇILMADI" BİLGİSİNİ ALIYOR. Eskiden mevcut iş
       sessizce döndürülüyordu ve uç 202 yazıp kullanıcıya "başlattık" diyordu;
       oysa hiçbir şey başlamamıştı. */
    if (existingJob) {
      existingJob.zatenSirada = true;
      return existingJob;
    }
  }
  const trackerId = await createTrackerFn('AGENT_RUN', data.tenantId || null, {
    workspaceId: data.workspaceId || null,
    context: izlemeBaglami(data) || 'AGENT_RUN',
  });
  // ⚠️ `add` patlarsa izleyici FAILED kapanıyor (gerekçe: `izleyiciliEkle`).
  const addedJob = await izleyiciliEkle(
    queue,
    'agent-run',
    { ...data, trackerId, izlem: tasinacakBaglam() },
    { trackerId, setTrackerStatusFn, secenekler: { deduplication: { id: deduplicationId } } },
  );
  const persistedJob = await queue.getJob(addedJob.id);
  /* Kardeş kuyruklarla aynı ikinci kontrol: dedupe anahtarı Redis'te dururken
     iş silinmişse açtığımız izleyici satırı kimse tüketmez ve panelde sonsuza
     dek PENDING kalır. */
  if (trackerId && persistedJob?.data?.trackerId !== trackerId) {
    await setTrackerStatusFn(trackerId, 'COMPLETED', {
      errorLog: atlamaNotu(
        `Aynı otomatik iş zaten kuyrukta (${addedJob.id}); tekrar işlenmedi.`,
        ATLAMA_KODLARI.TEKRAR,
      ),
    });
  }
  return persistedJob || addedJob;
}

export async function enqueueSeoCrawl(data, {
  queue = seoCrawlQueue,
  createTrackerFn = createTracker,
  setTrackerStatusFn = setTrackerStatus,
  now = () => new Date(),
} = {}) {
  if (!data?.tenantId) throw new Error('seo crawl: tenantId gerekli.');
  const gun = now().toISOString().slice(0, 10);
  const deduplicationId = `seo-crawl-${data.tenantId}-${gun}`;
  const existingJobId = await queue.getDeduplicationJobId(deduplicationId);
  if (existingJobId) {
    const existingJob = await queue.getJob(existingJobId);
    if (existingJob) return existingJob;
  }
  const trackerId = await createTrackerFn('SEO_CRAWL', data.tenantId, {
    workspaceId: data.workspaceId || null,
    context: izlemeBaglami(data) || 'SEO_CRAWL',
  });
  // ⚠️ `add` patlarsa izleyici FAILED kapanıyor (gerekçe: `izleyiciliEkle`).
  const addedJob = await izleyiciliEkle(
    queue,
    'crawl',
    { ...data, trackerId, izlem: tasinacakBaglam() },
    { trackerId, setTrackerStatusFn, secenekler: { deduplication: { id: deduplicationId } } },
  );
  const persistedJob = await queue.getJob(addedJob.id);
  if (trackerId && persistedJob?.data?.trackerId !== trackerId) {
    await setTrackerStatusFn(trackerId, 'COMPLETED', {
      errorLog: atlamaNotu(
        `Aynı teknik SEO taraması zaten kuyrukta (${addedJob.id}); tekrar işlenmedi.`,
        ATLAMA_KODLARI.TEKRAR,
      ),
    });
  }
  return persistedJob || addedJob;
}

/**
 * Studio AI Writer işi (tekilleştirilmiş).
 *
 * ⚠️ TEKİLLEŞTİRME (doküman + görev) ÇİFTİNDE: aynı sayfaya aynı görevi iki kez
 *    istemek ikinci bir LLM faturası yazmamalı. Farklı görevler (başlık vs SSS)
 *    ayrı işlerdir, bu yüzden anahtar göreve de bağlı.
 * ⚠️ İKİ AYRI KONTROL, kardeş kuyruklardaki ile aynı gerekçe: dedupe anahtarı
 *    Redis'te dururken iş silinmişse (DLQ replay, elle remove) ilk kontrol "iş
 *    yok" der, izleyici açılır, `add` ise mevcut işi döndürür ve açtığımız
 *    JobQueueTracker satırını kimse tüketmez. O satır panelde SONSUZA DEK
 *    PENDING durur.
 */
export async function enqueueStudioWrite(data, {
  queue = studioWriteQueue,
  createTrackerFn = createTracker,
  setTrackerStatusFn = setTrackerStatus,
} = {}) {
  if (!data?.tenantId) throw new Error('studio-write: tenantId gerekli.');
  if (!data?.documentId) throw new Error('studio-write: documentId gerekli.');
  if (!data?.task) throw new Error('studio-write: task gerekli.');

  const deduplicationId = `studio-write-${data.tenantId}-${data.documentId}-${data.task}`;
  const existingJobId = await queue.getDeduplicationJobId(deduplicationId);
  if (existingJobId) {
    const existingJob = await queue.getJob(existingJobId);
    if (existingJob) return existingJob;
  }

  const trackerId = await createTrackerFn('STUDIO_AI_WRITE', data.tenantId, {
    workspaceId: data.workspaceId || null,
    context: izlemeBaglami(data) || `STUDIO_AI_WRITE:${data.task}`,
  });
  // ⚠️ `add` patlarsa izleyici FAILED kapanıyor (gerekçe: `izleyiciliEkle`).
  const addedJob = await izleyiciliEkle(
    queue,
    'write',
    { ...data, trackerId, izlem: tasinacakBaglam() },
    { trackerId, setTrackerStatusFn, secenekler: { deduplication: { id: deduplicationId } } },
  );
  const persistedJob = await queue.getJob(addedJob.id);
  if (trackerId && persistedJob?.data?.trackerId !== trackerId) {
    await setTrackerStatusFn(trackerId, 'COMPLETED', {
      errorLog: atlamaNotu(
        `Aynı içerik üretim işi zaten kuyrukta (${addedJob.id}); tekrar işlenmedi.`,
        ATLAMA_KODLARI.TEKRAR,
      ),
    });
  }
  return persistedJob || addedJob;
}

export async function enqueueComparison(data, {
  queue = comparisonQueue,
  createTrackerFn = createTracker,
  setTrackerStatusFn = setTrackerStatus,
  attachFn = attachUsageReservation,
} = {}) {
  // Aynı tuzak (bkz. `izlemeBaglami`): bugünkü tek çağıran `context` vermiyor ama
  // yarın veren biri olursa izleme kaydı sessizce kaybolurdu.
  const trackerId = await createTrackerFn('COMPARISON', data.tenantId || null, {
    workspaceId: data.workspaceId || null,
    context: izlemeBaglami(data),
  });
  // ⚠️ `add` patlarsa izleyici FAILED kapanıyor (gerekçe: `izleyiciliEkle`).
  const job = await izleyiciliEkle(queue, 'compare', { ...data, trackerId, izlem: tasinacakBaglam() }, {
    trackerId, setTrackerStatusFn,
  });
  if (data.usageReservationId) {
    await attachFn(data.usageReservationId, {
      jobTrackerId: trackerId,
      queueJobId: job.id,
      tenantId: data.tenantId,
    });
  }
  return job;
}

/**
 * Circuit breaker'ın park ettiği işleri DLQ'ya taşır (tekrar denenmez).
 *
 * ⚠️ `izleyiciliEkle`DEN GEÇMİYOR VE GEÇMEMELİ: bu yol YENİ bir izleyici satırı
 *    açmıyor. Orijinal işin `JobQueueTracker` satırı zaten var ve worker onu
 *    FAILED yazıyor; buraya bir kapatma daha koymak aynı satırı iki kez yazardı.
 */
export async function enqueueDLQ(originQueue, jobData, reason) {
  return dlqQueue.add('parked', {
    originQueue,
    /* ⚠️ DLQ'ya park edilen iş de izlemini taşıyor: "bu iş neden park edildi"
       sorusu ancak orijinal zincire bağlanabilirse cevaplanıyor. */
    izlem: tasinacakBaglam(),
    data: jobData,
    reason,
    failedAt: new Date().toISOString(),
  });
}
