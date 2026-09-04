/**
 * Dead-letter kuyruğu (DLQ) yönetimi — admin panel görüntüleme + replay.
 *
 * Circuit breaker, altyapı hatasında işi `dead-letter-queue`'ya park eder
 * (tekrar denenmez) ve o işin kullanım rezervasyonunu SERBEST bırakır, tracker'ı
 * PAUSED yapar. Sorun (örn. sağlayıcı kesintisi) düzelince admin işi buradan
 * yeniden çalıştırabilir.
 *
 * Replay semantiği: park edilmiş ham yük (`{ originQueue, data, reason }`)
 * origin kuyruğuna yeniden eklenir. Execution-scoped alanlar temizlenir:
 *   - trackerId           → yeni bir JobQueueTracker üretilsin (eski PAUSED kalır)
 *   - usageReservationId → eski rezervasyon RELEASED; replay yeni rezervasyon alır
 * Zamanlanmış tarama istisnadır: sağlayıcı çağrısından önce TAZE rezervasyon
 * şarttır, bu yüzden replay enqueueScheduledCitationScan'den geçer (yetersiz
 * planda izin yoksa null → DLQ işi SİLİNMEZ, admin planı düzeltip tekrar dener).
 *
 * ─────────── "ATLANDI" SÖZLEŞMESİYLE İLİŞKİSİ (08-14, incelendi + ölçüldü) ───────────
 * ⚠️ PLAN/KOTA YÜZÜNDEN ATLANAN İŞ DLQ'YA DÜŞMEZ. Kapı kapalıyken işlemci
 *    FIRLATMIYOR (bilerek: `attempts:5`), iş BullMQ'da BAŞARIYLA biter; DLQ'ya
 *    park yalnız `worker.js`in devre-kesici dallarından (fırlatma + circuit)
 *    geçiyor. Yani "atlandı" ile "park edildi" ayrı kümeler, karışmıyor
 *    (`test/unit/dlq.test.js` → atlama sonucu fırlatmıyor testi).
 * ⚠️⚠️ ASSET_GEN REPLAY'İ REZERVASYON ALMAZ, ALMAMALI. Boost kotasının tek sahibi
 *    ÜRETEN (`assetGenerationProcessor` → `boostUretimKapisi`). Aşağıdaki
 *    `operation` eşlemesine `BOOST_RUN` eklemek tek koşu için ÇİFT rezervasyon
 *    (biri asla tüketilmez, 6 saat kotayı tutar) demek olurdu; test bunu kilitliyor.
 * ⚠️ AMA PLAN ÖN KONTROLÜ VAR: plan Boost üretimini kapsamıyorsa replay 409 ile
 *    reddedilir ve park edilmiş iş KORUNUR. Yoksa admin "yeniden çalıştır"a
 *    basıyor, iş kuyruğa giriyor, üreten onu sessizce atlıyor (fırlatmadığı için
 *    izlemede COMPLETED+ATLANDI görünüyor) ve DLQ kaydı SİLİNMİŞ oluyordu:
 *    park edilmiş iş, hiç üretilmeden kayboluyordu. Bu ön kontrol PARA KAPISI
 *    DEĞİL (o üretende); "kaydı silmeye değer mi" kararı, ve o karar çağıranın.
 */

import {
  QUEUE_NAMES,
  dlqQueue,
  enqueueOnboarding,
  enqueueCitationScan,
  enqueueAssetGeneration,
  enqueueComparison,
  enqueueSeoCrawl, enqueueStudioWrite,
  enqueueAgentRun,
} from './index.js';
import { enqueueScheduledCitationScan } from '../scheduler/scheduledCitationScan.js';
import {
  reserveUsage,
  releaseUsageReservation,
  USAGE_OPERATIONS,
} from '../billing/usageService.js';
import { boostPlanKapisi } from '../boost/boostQuota.js';
import logger from '../logger.js';

// Worker tüketmediği için park edilen işler 'waiting'te bekler; diğer durumlar
// güvenlik için dahil edildi.
const DLQ_STATES = ['waiting', 'paused', 'delayed', 'prioritized', 'active', 'failed'];

const DEFAULT_DEPS = {
  queue: dlqQueue,
  enqueuers: {
    [QUEUE_NAMES.ONBOARDING]: enqueueOnboarding,
    [QUEUE_NAMES.CITATION]: enqueueCitationScan,
    [QUEUE_NAMES.ASSET_GEN]: enqueueAssetGeneration,
    [QUEUE_NAMES.COMPARISON]: enqueueComparison,
    /* ⚠️ Kuyruk eklenip BURASI unutulursa park edilmiş iş `DLQ_UNKNOWN_ORIGIN`
       (422) ile replay edilemez ve DLQ'da sonsuza kadar kalır. SEO taramasının
       rezervasyonu yok, o yüzden aşağıdaki `operation` merdivenine girmiyor. */
    [QUEUE_NAMES.SEO_CRAWL]: enqueueSeoCrawl,
    /* ⚠️⚠️ 08-17'de EKLENDİ. Yukarıdaki uyarı yazılmış ama `STUDIO_WRITE`
       eklendiğinde bu satır atlanmıştı: devre kesici bir Studio AI üretimini
       park ederse `DLQ_UNKNOWN_ORIGIN` (422) veriyor ve iş BİR DAHA
       çalıştırılamıyordu. Bu kuyruk bilerek `attempts: 1`, yani işin tek şansı
       vardı; park edilen iş 30 gün sonra retention ile siliniyor ve kullanıcının
       ödediği içerik üretimi hiç yapılmadan kayboluyordu.
       ⚠️ Kota tarafına DOKUNULMADI: rezervasyonun sahibi `writerService`,
          `operation` merdivenine eklemek `ASSET_GEN`de kapatılan çift-rezervasyon
          hatasını geri getirirdi. */
    [QUEUE_NAMES.STUDIO_WRITE]: enqueueStudioWrite,
    /* ⚠️⚠️ AJAN KOŞUMU (09-05). Üstteki iki uyarının aynısı burada da geçerli
       ve bir tanesi daha var: bu kuyruk da bilerek `attempts: 1`, yani park
       edilen bir ajan koşumunun tek şansı vardı.
       ⚠️ ONAY TÜKETİLMİŞ OLABİLİR: koşum onayı tükettikten SONRA park
          edildiyse, replay "onay kullanılmış" ile düşer. Bu bir kusur değil,
          tasarım: onay tek kullanımlık. Operatör replay yerine kullanıcıdan
          YENİ onay istemeli; DLQ ekranındaki hata sebebi bunu söylüyor. */
    [QUEUE_NAMES.AGENT_RUN]: enqueueAgentRun,
  },
  enqueueScheduledScan: enqueueScheduledCitationScan,
  reserveUsage,
  releaseUsageReservation,
  planKapisiFn: boostPlanKapisi,
};

function dlqError(message, code, statusCode) {
  const err = new Error(message);
  err.code = code;
  err.statusCode = statusCode;
  return err;
}

/** Park edilmiş BullMQ işini panele uygun, serileştirilebilir görünüme çevirir. */
export function dlqJobView(job) {
  const parked = job?.data || {};
  const origin = parked.data || {};
  return {
    id: String(job?.id ?? ''),
    originQueue: parked.originQueue || null,
    reason: parked.reason || null,
    failedAt: parked.failedAt || null,
    parkedAt: job?.timestamp ? new Date(job.timestamp).toISOString() : null,
    tenantId: origin.tenantId || null,
    competitorId: origin.competitorId || null,
    workspaceId: origin.workspaceId || null,
    scheduled: Boolean(origin.scheduled),
    url: origin.url || null,
    payload: origin,
  };
}

/** Stale/execution-scoped alanları çıkarır (yeni tracker + taze rezervasyon üretilecek). */
export function cleanReplayPayload(origin) {
  // creditReservationId: kredi→abonelik geçişi (2026-06) ÖNCESİ park edilmiş eski
  // job'larda kalmış olabilir → savunma amaçlı soyulur (replay payload'ına sızmasın).
  // Ölü kod değil; eski parked job kalmadığından emin olununca kaldırılabilir.
  const { trackerId, usageReservationId, creditReservationId, ...rest } = origin || {};
  return rest;
}

/** Park edilmiş işleri (en yeni üstte) listeler. */
export async function listDLQJobs({ limit = 100, queue = DEFAULT_DEPS.queue } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 500);
  const jobs = await queue.getJobs(DLQ_STATES, 0, safeLimit - 1, false);
  return jobs
    .filter(Boolean)
    .map(dlqJobView)
    .sort((a, b) => String(b.parkedAt || '').localeCompare(String(a.parkedAt || '')));
}

/**
 * Park edilmiş işi origin kuyruğuna yeniden ekler ve başarılıysa DLQ'dan siler.
 * @returns {Promise<{originQueue:string, dlqJobId:string, newJobId:string|null, scheduled:boolean}>}
 */
export async function replayDLQJob(jobId, deps = {}) {
  const {
    queue,
    enqueuers,
    enqueueScheduledScan,
    reserveUsage: reserveUsageFn,
    releaseUsageReservation: releaseUsageReservationFn,
    planKapisiFn,
  } = { ...DEFAULT_DEPS, ...deps };

  const job = await queue.getJob(jobId);
  if (!job) throw dlqError(`DLQ işi bulunamadı (${jobId})`, 'DLQ_JOB_NOT_FOUND', 404);

  const originQueue = job.data?.originQueue;
  const payload = cleanReplayPayload(job.data?.data);

  let result;
  if (originQueue === QUEUE_NAMES.CITATION && payload.scheduled) {
    // Zamanlanmış tarama: TAZE rezervasyon zorunlu — reserve+enqueue+iade yolu.
    result = await enqueueScheduledScan({
      tenantId: payload.tenantId,
      workspaceId: payload.workspaceId,
      competitorId: payload.competitorId ?? null,
      enqueueScan: enqueuers[QUEUE_NAMES.CITATION],
    });
  } else {
    const enqueuer = enqueuers[originQueue];
    if (!enqueuer) {
      throw dlqError(`Bilinmeyen origin kuyruğu, replay yapılamadı (${originQueue || '—'})`, 'DLQ_UNKNOWN_ORIGIN', 422);
    }
    /* Boost işi: plan ön kontrolü (rezervasyonsuz). Kapalıysa kuyruğa HİÇ
       basmıyoruz, çünkü üreten onu sessizce atlar ve aşağıdaki `job.remove()`
       park edilmiş işi yok ederdi (yukarıdaki nota bak). Kota DOLU hâli burada
       ölçülmüyor: rezervasyonun sahibi üreten, iki yerde ölçmek çift rezervasyon
       riski demek. Kotası dolu tenant'ta iş kuyruğa girer ve "ATLANDI::KOTA"
       damgasıyla izlemede görünür. */
    if (originQueue === QUEUE_NAMES.ASSET_GEN && typeof planKapisiFn === 'function') {
      const kapi = await planKapisiFn(payload.tenantId, { source: payload.source || null });
      if (!kapi.izinli) {
        throw dlqError(`Replay atlandı: ${kapi.sebep || 'plan Boost üretimini kapsamıyor'}.`, 'DLQ_REPLAY_SKIPPED', 409);
      }
    }
    const operation = originQueue === QUEUE_NAMES.ONBOARDING
      ? USAGE_OPERATIONS.ONBOARDING
      : originQueue === QUEUE_NAMES.COMPARISON
        ? USAGE_OPERATIONS.COMPARISON
        : originQueue === QUEUE_NAMES.CITATION
          && !payload.firstScan
          && !payload.includedInOnboarding
          && !payload.competitorId
          ? USAGE_OPERATIONS.MANUAL_SCAN
          : null;
    let reservation = null;
    if (operation) {
      reservation = await reserveUsageFn({
        workspaceId: payload.workspaceId,
        tenantId: payload.tenantId || null,
        operation,
        reason: `dlq-replay:${originQueue}`,
      });
      if (!reservation) {
        throw dlqError('Replay atlandı: plan kullanım limiti dolu.', 'DLQ_REPLAY_SKIPPED', 409);
      }
    }
    try {
      result = await enqueuer({
        ...payload,
        ...(reservation ? { usageReservationId: reservation.id } : {}),
      });
    } catch (err) {
      if (reservation) await releaseUsageReservationFn(reservation.id, 'dlq-replay-enqueue-failed');
      throw err;
    }
  }

  // Scheduled replay plan izin vermiyorsa null döner → DLQ işini KORU.
  if (result == null) {
    throw dlqError('Replay atlandı: plan limiti veya enqueue koşulu sağlanmadı.', 'DLQ_REPLAY_SKIPPED', 409);
  }

  await job.remove();
  const out = { originQueue, dlqJobId: String(jobId), newJobId: result?.id != null ? String(result.id) : null, scheduled: Boolean(payload.scheduled) };
  logger.info('[dlq] iş yeniden kuyruğa alındı', { ...out, tenantId: payload?.tenantId || null });
  return out;
}

/** Park edilmiş işi replay yapmadan atar (kalıcı silme). */
export async function discardDLQJob(jobId, { queue = DEFAULT_DEPS.queue } = {}) {
  const job = await queue.getJob(jobId);
  if (!job) throw dlqError(`DLQ işi bulunamadı (${jobId})`, 'DLQ_JOB_NOT_FOUND', 404);
  await job.remove();
  logger.info('[dlq] iş atıldı (discard)', { dlqJobId: String(jobId), originQueue: job.data?.originQueue || null });
  return { dlqJobId: String(jobId) };
}

export default { listDLQJobs, replayDLQJob, discardDLQJob, dlqJobView, cleanReplayPayload };
