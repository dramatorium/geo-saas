/**
 * BullMQ Worker Süreci (ayrı process: `npm run worker`).
 *
 * Dört kuyruğu tüketir. CIRCUIT BREAKER + DLQ ile sertleştirilmiş:
 *   - tenant başına 3 ardışık ETIMEDOUT/5xx -> devre açılır (1s), iş DLQ'ya
 *     park edilir, JobQueueTracker PAUSED olur ve tekrar denenmez.
 *   - Diğer hatalar normal exponential backoff ile yeniden denenir.
 * DİREKTİF: her circuit-break olayı winston'a loglanır; başarısız işler hata
 * izi + tenantId ile loglanır.
 */

import 'dotenv/config';
import cron from 'node-cron';
import { Worker, UnrecoverableError } from 'bullmq';
import connection from './connection.js';
import { QUEUE_NAMES, enqueueDLQ } from './index.js';
import { markTrackerFinished, setTrackerStatus } from './jobTracker.js';
import * as circuit from './circuitBreaker.js';
import { processOnboarding } from './processors/onboardingProcessor.js';
import { processCitationScan } from './processors/citationScannerProcessor.js';
import { processAssetGeneration } from './processors/assetGenerationProcessor.js';
import { processComparison } from './processors/comparisonProcessor.js';
import { processSeoCrawl } from './processors/seoCrawlProcessor.js';
import { processStudioWrite } from './processors/studioWriterProcessor.js';
import { processAgentRun } from './processors/agentRunProcessor.js';
import logger from '../logger.js';
import { izlemIle, isBaglami } from '../observability/izlem.js';
import { ESZAMANLILIK } from '../../config/kuyrukEszamanlilik.js';
import env from '../../config/env.js';
import prisma from '../db/prisma.js';
import { startScheduler, getHosgeldinTask } from '../scheduler/agentHeartbeat.js';
import { startAbonelikYukseltme } from '../payments/abonelikYukseltme.js';
import { releaseUsageReservation } from '../billing/usageService.js';
import { initSentry, captureException } from '../observability/sentry.js';
import { startQueueLagMonitor } from '../observability/queueLagMonitor.js';
import { runFinancialAnomalyScan } from '../observability/anomalyMonitor.js';
import { withLock } from './distributedLock.js';
import { registerProcessGuards } from '../../middleware/errorHandler.js';

// Hata izleme (Sentry) — DSN yoksa no-op.
initSentry('worker');

// Yakalanmamış hata/rejection'lar: logla + Sentry'ye düşür + prod'da temiz çık
// (Docker yeniden başlatır). API (server.js) bunu zaten yapıyordu; uzun ömürlü
// worker süreci de aynı korumayı almalı — yoksa stray rejection sessizce çökertir.
registerProcessGuards();

function isFinalFailure(job, err) {
  if (err instanceof UnrecoverableError) return true;
  const attempts = Number(job?.opts?.attempts || 1);
  return Number(job?.attemptsMade || 0) >= attempts;
}

async function releaseJobReservation(job, reason) {
  const reservationId = job?.data?.usageReservationId;
  if (!reservationId) return;
  await releaseUsageReservation(reservationId, reason);
}

function startWorker({ name, jobType, processor, concurrency }) {
  const worker = new Worker(
    name,
    /* ⚠️⚠️ İZLEM BAĞLAMI İŞ TARAFINDA BURADAN KURULUYOR (08-21). Kimlik iş
       yükünde taşınıyor (`enqueue*` koyuyor), burada geri kuruluyor; böylece
       HTTP isteğinde başlayan zincir kuyruğun öbür ucunda kopmuyor.
       ⚠️ TEK NOKTA: `startWorker` altı kuyruğun hepsini üretiyor, yani bu
          sarmalama altı iş türünü birden kapsıyor. */
    async (job) => izlemIle(
      /* ⚠️ Kurulan bağlam haritaya yazılıyor ki `completed`/`failed`
         dinleyicileri AYNI kimliği kullansın (yukarıdaki nota bak). */
      (() => {
        const b = isBaglami(job.data, { kaynak: 'job', kuyruk: name, jobType, jobId: String(job.id) });
        isBaglamlari.set(String(job.id), b);
        return b;
      })(),
      async () => {
      const tenantId = job.data.tenantId || null;

      // 1) Devre açıksa: işleme, DLQ'ya park et, tekrar deneme.
      if (tenantId && (await circuit.isOpen(tenantId))) {
        await enqueueDLQ(name, job.data, 'circuit-open');
        await releaseJobReservation(job, 'circuit-open');
        await setTrackerStatus(job.data.trackerId, 'PAUSED', {
          errorLog: 'Devre açık; DLQ kuyruğuna park edildi (1 saat).',
        });
        logger.warn(`[${name}] DEVRE AÇIK -> DLQ`, { tenantId, jobId: job.id });
        throw new UnrecoverableError(`Circuit open for tenant ${tenantId}; parked in DLQ.`);
      }

      await setTrackerStatus(job.data.trackerId, 'ACTIVE');
      logger.info(`[${name}] iş ${job.id} başladı`, { jobId: job.id, tenantId });

      try {
        const result = await processor(job);
        if (tenantId) await circuit.recordSuccess(tenantId);
        return result;
      } catch (err) {
        // 2) Altyapı hatası -> ardışık say; eşik aşılırsa devreyi aç + DLQ.
        if (tenantId && circuit.isInfraError(err)) {
          const tripped = await circuit.recordFailure(tenantId);
          if (tripped) {
            await enqueueDLQ(name, job.data, `circuit-tripped: ${err.message}`);
            await releaseJobReservation(job, `circuit-tripped:${err.message}`);
            await setTrackerStatus(job.data.trackerId, 'PAUSED', {
              errorLog: `Devre kesildi (${circuit.THRESHOLD} ardışık altyapı hatası): ${err.message}`,
            });
            logger.error(`[${name}] ⚡ CIRCUIT BREAK -> DLQ (1 saat tekrar yok)`, {
              tenantId,
              jobId: job.id,
              error: err.message,
              code: err.code,
              status: err.response?.status,
            });
            throw new UnrecoverableError(`Circuit tripped for tenant ${tenantId}; parked in DLQ.`);
          }
        }
        throw err; // normal BullMQ retry yolu
      }
      },
    ),
    { connection, concurrency }
  );

  /* ⚠️⚠️ DİNLEYİCİLER BAĞLAMI YENİDEN KURUYOR (2026-08-22 denetim bulgusu).
     `izlemIle` yalnız işlemci GÖVDESİNİ sarıyor; BullMQ `completed`/`failed`
     olaylarını işlemci promise'i ÇÖZÜLDÜKTEN SONRA, kendi async bağlamında
     yayıyor (`bullmq/dist/cjs/classes/worker.js`: `await this.callProcessJob`
     sonrası `handleCompleted` -> `emit`). AsyncLocalStorage kapsamı orada
     bitmiş oluyor. Ölçüldü:
       [processor içi]           izlemId = aaaa…
       [completed dinleyicisi]   izlemId = null
       [failed dinleyicisi]      izlemId = null
     Sonucu şu: zincirin EN ÇOK ARANAN satırı, `iş BAŞARISIZ` + stack, izlem
     kimliği taşımıyordu. Müşteri `X-Request-Id` ile geldiğinde grep "iş başladı"
     satırını buluyor, hata satırını BULAMIYORDU. Bağlam iş yükünden bedelsiz
     yeniden kurulabiliyor, o yüzden çözüm ucuz. */
  /* ⚠️⚠️ BAĞLAM İŞ BAŞINA BİR KEZ KURULUYOR (2026-08-22 ikinci tur denetimi).
     İlk düzeltme dinleyicilerde `isBaglami(job.data, ...)` çağırıyordu; o
     fonksiyon iş yükünde geçerli kimlik BULAMAZSA yenisini ÜRETİYOR (işlemci
     için doğru, dinleyici için değil). Sonuç: bağlamsız bir işte işlemci,
     `completed` ve `failed` ÜÇ FARKLI kimlik üretiyordu.
     Düzeltmeden önce o satırlar kimliksizdi (dürüst boşluk); sonrasında
     GEÇERLİ GÖRÜNEN ama hiçbir şeye çözülmeyen bir kimlik taşıyorlardı.
     Kimliksiz satır "burada bilgi yok" der; UYDURMA kimlik taşıyan satır
     operatörü yanlış grep'e gönderir, yani daha kötü.
     ⚠️ Harita iş bitince temizleniyor; büyüklüğü uçuştaki iş sayısıyla sınırlı
        (eş zamanlılık en fazla 5). */
  const isBaglamlari = new Map();
  const olayBaglami = (job) => {
    const anahtar = String(job?.id ?? '');
    const mevcut = isBaglamlari.get(anahtar);
    if (mevcut) return mevcut;
    /* İşlemci hiç koşmadıysa (örn. stalled iş) bağlam kurulmamış olabilir;
       o durumda iş yükünden kurmak doğru, çünkü kimlik ORADAN geliyor. */
    return isBaglami(job?.data, {
      kaynak: 'job', kuyruk: name, jobType, jobId: anahtar,
    });
  };
  const baglamiBirak = (job) => isBaglamlari.delete(String(job?.id ?? ''));

  worker.on('completed', (job, result) => izlemIle(olayBaglami(job), () => {
    const tenantId = result?.tenantId || job.data.tenantId || null;
    /* ⚠️ ATLANAN İŞ "TAMAMLANDI" DEĞİLDİR. Plan/kota kapısı kapalıyken işlemci
       fırlatmıyor (bilerek: `attempts:5`), yani buraya BAŞARIYLA düşüyor ve eski
       kod izleyiciye düz COMPLETED yazıyordu: izlemede hiç üretilmemiş bir hafta,
       üretilmiş bir haftadan ayırt edilemiyordu. Artık izleyiciye `JobStatus.SKIPPED`
       + `skipCode`/`skipReason` yazılıyor; ayrımın kendisi
       `jobTracker.markTrackerFinished` içinde (bu dosya testte import edilemiyor:
       modül yüklenince Redis'e bağlanıp worker açıyor). */
    markTrackerFinished(job.data.trackerId, { tenantId, result })
      .then((atlama) => {
        if (atlama) {
          logger.info(`[${name}] iş ${job.id} ATLANDI (üretim yok)`, {
            jobId: job.id, tenantId, kod: atlama.kod, sebep: atlama.sebep,
          });
          return;
        }
        logger.info(`[${name}] iş ${job.id} tamamlandı`, { jobId: job.id, tenantId });
      })
      .catch((err) => logger.error(`[${name}] izleyici kapatılamadı`, { jobId: job.id, error: err.message }))
      .finally(() => baglamiBirak(job));
  }));

  worker.on('failed', async (job, err) => {
   /* ⚠️⚠️ TÜM GÖVDE TRY/CATCH İÇİNDE (08-17 hata düzeltmesi). Bu dinleyici
      `async` ve EventEmitter dönen promise'i beklemiyor: içindeki herhangi bir
      şey fırlatırsa YAKALANMAYAN REDDETME olur ve `errorHandler`ın
      `unhandledRejection` kancası üretimde `process.exit(1)` çağırır.
      Gerçek tetikleyici var: `releaseUsageReservation` P2034'ü (serialization
      failure) üç denemeden sonra fırlatıyor ve P2034'ün tipik sebebi veritabanı
      sıkışıklığı, yani tam da işlerin toplu başarısız olduğu an.
      Sonuç: tek bir muhasebe hatası TÜM worker sürecini çökertiyor; o anda
      uçuşta olan işler yarıda kalıyor, rezervasyonları 6 saat asılı duruyor ve
      yeniden başlayınca stalled işler baştan koşuyor.
      ⚠️ `completed` dinleyicisi zaten `.catch()` ile korunuyordu; desen vardı,
         bu dala uygulanmamıştı. */
    try {
      await izlemIle(olayBaglami(job), () => failedDinleyicisi(job, err));
    } catch (dinleyiciHatasi) {
      logger.error(`[${name}] failed dinleyicisi patladı (süreç korundu)`, {
        jobId: job?.id,
        jobType,
        error: dinleyiciHatasi?.message,
      });
      captureException(dinleyiciHatasi, { queue: name, jobType, jobId: job?.id, faz: 'failed-listener' });
    } finally {
      baglamiBirak(job);
    }
  });

  async function failedDinleyicisi(job, err) {
    // Circuit breaker zaten PAUSED + logladı; tekrar FAILED yazma.
    if (err instanceof UnrecoverableError && /[Cc]ircuit/.test(err.message || '')) {
      await releaseJobReservation(job, `unrecoverable:${err.message}`);
      return;
    }
    const tenantId = job?.data?.tenantId || null;
    logger.error(`[${name}] iş ${job?.id} BAŞARISIZ`, {
      jobId: job?.id,
      jobType,
      tenantId,
      attemptsMade: job?.attemptsMade,
      error: err?.message,
      stack: err?.stack,
    });
    if (isFinalFailure(job, err)) {
      await releaseJobReservation(job, `job-failed:${err?.message || 'unknown'}`);
      await setTrackerStatus(job?.data?.trackerId, 'FAILED', {
        errorLog: `${err?.message}\n${err?.stack || ''}`.slice(0, 8000),
      });
      captureException(err, { queue: name, jobType, jobId: job?.id, tenantId, attemptsMade: job?.attemptsMade });
    }
  }

  worker.on('error', (err) => logger.error(`[${name}] worker hata`, { error: err.message }));
  logger.info(`✅ Worker hazır: ${name} (concurrency=${concurrency})`);
  return worker;
}

const workers = [
  startWorker({ name: QUEUE_NAMES.AGENT_RUN, jobType: 'AGENT_RUN', processor: processAgentRun, concurrency: ESZAMANLILIK.AGENT_RUN }),
  startWorker({ name: QUEUE_NAMES.ONBOARDING, jobType: 'ONBOARDING', processor: processOnboarding, concurrency: ESZAMANLILIK.ONBOARDING }),
  startWorker({ name: QUEUE_NAMES.CITATION, jobType: 'CITATION_SCAN', processor: processCitationScan, concurrency: ESZAMANLILIK.CITATION_SCAN }),
  startWorker({ name: QUEUE_NAMES.ASSET_GEN, jobType: 'ASSET_GEN', processor: processAssetGeneration, concurrency: ESZAMANLILIK.ASSET_GEN }),
  startWorker({ name: QUEUE_NAMES.COMPARISON, jobType: 'COMPARISON', processor: processComparison, concurrency: ESZAMANLILIK.COMPARISON }),
  /* SEO Paketi paketinin haftalık ölçümü. Eşzamanlılık 2: iş ücretli API
     harcamıyor ama MÜŞTERİNİN sitesine ≤52 istek atıyor; 5'e çıkarmak aynı anda
     beş müşteri sitesine yüklenmek demek, kazancı da yok (nöbet haftada bir). */
  startWorker({ name: QUEUE_NAMES.SEO_CRAWL, jobType: 'SEO_CRAWL', processor: processSeoCrawl, concurrency: ESZAMANLILIK.SEO_CRAWL }),
  /* Studio AI Writer. Eşzamanlılık 2: iş başına 1 LLM çağrısı ve sağlayıcı
     tarafında 429 riski var; ASSET_GEN'in 5'i burada uygun değil çünkü o iş
     tenant başına günde bir kez koşuyor, bu iş kullanıcı isteğiyle tetikleniyor
     ve ani yığılma yapabiliyor. */
  startWorker({ name: QUEUE_NAMES.STUDIO_WRITE, jobType: 'STUDIO_AI_WRITE', processor: processStudioWrite, concurrency: ESZAMANLILIK.STUDIO_AI_WRITE }),
];

logger.info('🚀 Okami BullMQ worker süreci (circuit-breaker + DLQ aktif).');

// Otonom ajan: haftalık cron'u her worker'da başlat; heartbeat'in kendisi
// Redis dağıtık kilidiyle tekilleştirilir (çoklu worker güvenli).
startScheduler();

/* ⚠️ İndirimli dönemden liste planına geçiş. Bu çağrı kalkarsa her abonelik
   üçüncü ayın sonunda EXPIRED olup ödeme almayı SESSİZCE bırakır. */
startAbonelikYukseltme();
// Gözlemlenebilirlik: kuyruk birikmesi izleme + finansal anomali taraması.
startQueueLagMonitor();
if (cron.validate(env.FINANCIAL_ANOMALY_CRON)) {
  cron.schedule(env.FINANCIAL_ANOMALY_CRON, () => {
    // Dağıtık kilit: çoklu worker'da tarama yalnız bir instansta çalışsın.
    withLock('geo:lock:financial-anomaly', { ttlMs: 5 * 60 * 1000 }, runFinancialAnomalyScan)
      .then(({ acquired }) => {
        if (!acquired) logger.info('[anomaly] tarama başka bir worker tarafından yürütülüyor; atlandı');
      })
      .catch((err) => logger.error('[anomaly] cron çalışması hatası', { error: err.message }));
  });
  logger.info('[anomaly] finansal anomali cron kuruldu', { cron: env.FINANCIAL_ANOMALY_CRON });
} else {
  logger.warn('[anomaly] geçersiz FINANCIAL_ANOMALY_CRON; tarama devre dışı', { cron: env.FINANCIAL_ANOMALY_CRON });
}

/* ⚠️⚠️ SERT ZAMAN AŞIMI ŞART (2026-08-28 bulgusu). Eskiden yalnız
   `await Promise.allSettled(workers.map((w) => w.close()))` vardı ve BullMQ
   `close()` aktif işin BİTMESİNİ bekliyor. Bir `CITATION_SCAN` işi başına
   120'ye varan sağlayıcı çağrısı düşüyor (5 sorgu x 3 tekrar x 8 motor), yani
   dakikalar sürüyor. Docker'ın varsayılan penceresi 10 saniye: her deploy'da
   uçuştaki iş SIGKILL yiyor, BullMQ onu `stalled` sayıp BAŞTAN çalıştırıyor ve
   120'ye varan ücretli çağrı ile yan etkiler (metrik satırları, alt işler)
   tekrarlanıyor. Belirtisi tamamen sessiz.
   ⚠️ İKİ TARAF DA GEREKLİ: burada sert tavan, `docker-compose.yml`de
      `stop_grace_period`. Yalnız biri konursa ya süreç asılı kalır ya yine
      SIGKILL yer; gerekçe compose tarafında da yazılı.
   ⚠️ `server.js` bu deseni zaten uyguluyordu ve JSDoc'u "Worker tarafı zaten
      benzer biçimde kapanıyor" diyordu; o cümle YANLIŞTI, burada öyle bir
      sarmal yoktu. Belge ile kodun ayrışması başlı başına bir kusurdu.
   ⚠️ `unref()`: bu zamanlayıcı tek başına süreci ayakta TUTMAMALI. Kapanış
      erken biterse `process.exit(0)` zaten çalışır. */
const KAPANIS_TAVANI_MS = Number(env.WORKER_SHUTDOWN_TIMEOUT_MS) || 25000;

let kapaniyor = false;
async function shutdown(signal) {
  /* ⚠️ İkinci sinyal kapanışı YENİDEN başlatmasın: `docker stop` SIGTERM'den
     sonra SIGKILL yolluyor ama arada operatör Ctrl+C de basabiliyor. */
  if (kapaniyor) return;
  kapaniyor = true;
  logger.info(`[${signal}] worker'lar kapatılıyor...`, { tavanMs: KAPANIS_TAVANI_MS });

  /* ⚠️ Hoş geldin mektubu nöbeti kapanışta YENİ tur başlatmasın (09-16 doğrulama
     bulgusu). Süren turu beklemek gerekmiyor: kira 15 dk sonra düşüyor ve yarım
     kalan mektup yeniden deneniyor (services/email/hosgeldin.js). */
  try {
    getHosgeldinTask()?.stop();
  } catch (err) {
    logger.warn('[shutdown] hoş geldin nöbeti durdurulamadı', { error: err?.message });
  }

  let zamanAsti = false;
  const tavan = new Promise((cozumle) => {
    const t = setTimeout(() => { zamanAsti = true; cozumle(); }, KAPANIS_TAVANI_MS);
    if (typeof t.unref === 'function') t.unref();
  });

  await Promise.race([
    Promise.allSettled(workers.map((w) => w.close())),
    tavan,
  ]);
  if (zamanAsti) {
    /* ⚠️ Bu satır sessiz kalmamalı: iş yarıda kesildi ve BullMQ onu yeniden
       çalıştıracak. Tekrarlanan ücretli çağrının kaydı burada. */
    logger.warn('[shutdown] worker kapanışı zaman aşımına uğradı; uçuştaki iş yarıda kesiliyor', {
      signal, tavanMs: KAPANIS_TAVANI_MS,
    });
  }
  await Promise.allSettled([prisma.$disconnect()]);
  process.exit(0);
}
['SIGINT', 'SIGTERM'].forEach((s) => process.on(s, () => shutdown(s)));
