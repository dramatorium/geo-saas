/**
 * Subscription plan usage accounting.
 *
 * Expensive jobs reserve one unit before enqueue, consume it on success, and
 * release it on failure. FREE has one lifetime manual scan; paid plans reset
 * their manual scan allowance monthly.
 */

import prisma from '../db/prisma.js';
import logger from '../logger.js';
import { getPlanLimits, TASLAK_URETIM_BASINA_TAVAN } from '../../config/plans.js';
import { getWorkspacePlanAccess } from './planLimits.js';

/* ⚠️ `UsageReservation.operation` / `UsageEvent.operation` şemada String (enum
   DEĞİL) → yeni bir işlem türü eklemek migration GEREKTİRMEZ. Türü buradan
   silersen eski satırlar öksüz kalır; ekleme serbest, silme değil. */
export const USAGE_OPERATIONS = Object.freeze({
  ONBOARDING: 'ONBOARDING',
  MANUAL_SCAN: 'MANUAL_SCAN',
  COMPARISON: 'COMPARISON',
  SCHEDULED_SCAN: 'SCHEDULED_SCAN',
  // İçerik taslağı ÜRETİMİ (LLM parası). Manuel taramayla AYNI kova DEĞİL:
  // müşterinin satın aldığı tarama hakkını taslak üretimi yemesin.
  // ⚠️ Birim ÜRETİM ÇAĞRISI, taslak değil: bir çağrı `TASLAK_URETIM_BASINA_TAVAN`
  //    kadar taslak yaratır ve para da çağrı başına yanar (1 site çıkarımı + 1 LLM).
  CONTENT_DRAFT: 'CONTENT_DRAFT',
  /* Boost/varlık ÜRETİM KOŞUSU (asset-generation-queue işi). Ölçülen maliyet:
     koşu başına 1 LLM çağrısı (llms.txt) + 9 sayfa çekimi, varyasyonlu re-boost'ta
     2 LLM. AYRI KOVA olmasının nedeni taslakla aynı: müşteri "içerik taslağı"
     hakkını haftalık otomatik Boost'a yedirmesin, faturalandırma ekranında iki
     harcama ayrı okunsun. Tarama kovalarıyla da karışmaz; Boost bir ÖLÇÜM değil,
     ÜRETİM. Kotasız kaynak: ONBOARDING (site slotuyla ölçülüyor). */
  BOOST_RUN: 'BOOST_RUN',
});

const MANUAL_OPERATIONS = [USAGE_OPERATIONS.MANUAL_SCAN, USAGE_OPERATIONS.COMPARISON];

// Bir rezervasyon bu kadar saatten uzun RESERVED kaldıysa orphan (sızmış) kabul
// edilir: işler dakikalar sürer, BullMQ retry+DLQ normal hataları kapatır. Süre
// dolan RESERVED, worker job'u consume/release'siz kaybettiğinde kotayı kalıcı
// yememesi için RELEASED'e çekilir.
const STALE_RESERVATION_HOURS = 6;

function monthKey(date = new Date()) {
  return date.toISOString().slice(0, 7);
}

/**
 * Dönem anahtarını LİMİTLERDEN türetir (kademe + paket övergüsü sonrası).
 * ⚠️ Rezervasyon ve sayım AYNI limit nesnesinden türemek zorunda: biri kademeye
 *    diğeri etkin limite bakarsa `lifetime` ile `YYYY-MM` karışır ve kota ya
 *    sonsuz olur ya hiç açılmaz.
 */
function periodKeyFromLimits(limits, operation, date = new Date()) {
  if (operation === USAGE_OPERATIONS.ONBOARDING) return 'sites';
  if (MANUAL_OPERATIONS.includes(operation) && limits.manualScanPeriod === 'LIFETIME') {
    return 'lifetime';
  }
  return monthKey(date);
}

/** Kademe-bazlı dönem anahtarı (dışarıya açık, geriye dönük uyumlu imza). */
export function usagePeriodKey(plan, operation, date = new Date()) {
  return periodKeyFromLimits(getPlanLimits(plan), operation, date);
}

function cleanReason(reason) {
  const value = typeof reason === 'string' ? reason.trim() : '';
  return value.slice(0, 300) || 'usage-reservation';
}

function publicReservation(reservation) {
  if (!reservation) return null;
  return {
    id: reservation.id,
    workspaceId: reservation.workspaceId,
    tenantId: reservation.tenantId,
    jobTrackerId: reservation.jobTrackerId,
    queueJobId: reservation.queueJobId,
    operation: reservation.operation,
    periodKey: reservation.periodKey,
    amount: reservation.amount,
    reason: reservation.reason,
    status: reservation.status,
    createdAt: reservation.createdAt,
    consumedAt: reservation.consumedAt,
    releasedAt: reservation.releasedAt,
    releaseReason: reservation.releaseReason,
  };
}

/* Kota SAYI olmak zorunda; sayı değilse 0 (fail-closed).
   ⚠️ NEDEN (08-14 kapanış denetimi): eski `limits.boostRuns || 0` boolean'ı AYNEN
      geçiriyordu. `PLAN_LIMITS`te tek harflik bir yazım hatası (`boostRuns: true`)
      `used + 1 > true` karşılaştırmasını üretir; JS'te `1 > true` false, `2 > true`
      true, yani aylık kota SESSİZCE 1'e düşer ve bunu ancak müşteri "Boost neden
      bir kez çalıştı" diye sorunca fark ederiz. Paket övergüsü tarafı artık
      açılışta fırlatıyor (`config/plans.js` → `kisitlayiciBirlesim`); bu, kademe
      tablosunun kendisinde aynı hata olursa diye ikinci kapı. Yönü fail-closed
      seçtim: 402 "kotanız dolu" gürültülü ve hemen bildirilir, sessizce 1'e düşen
      kota günlerce görünmez. */
function sayisalKota(deger) {
  return typeof deger === 'number' && Number.isFinite(deger) && deger > 0 ? deger : 0;
}

function operationQuota(limits, operation) {
  if (operation === USAGE_OPERATIONS.ONBOARDING) return sayisalKota(limits.sites);
  if (MANUAL_OPERATIONS.includes(operation)) return sayisalKota(limits.manualScans);
  if (operation === USAGE_OPERATIONS.SCHEDULED_SCAN) {
    return limits.scheduledScans === true ? Number.MAX_SAFE_INTEGER : 0;
  }
  // FREE'de 0 → plan kapısı zaten 403 verir, buraya düşerse 402 ile kapanır.
  if (operation === USAGE_OPERATIONS.CONTENT_DRAFT) return sayisalKota(limits.contentDrafts);
  /* Kademede tanımlı DEĞİLSE 0: yeni bir hakkı yalnız `PLAN_LIMITS`e yazarak
     açabilirsin (config/plans.js'teki tek yönlü birleşim kuralının ikizi). */
  if (operation === USAGE_OPERATIONS.BOOST_RUN) return sayisalKota(limits.boostRuns);
  return 0;
}

async function usageCount(tx, { workspaceId, operation, periodKey }) {
  if (operation === USAGE_OPERATIONS.ONBOARDING) {
    const [sites, reserved] = await Promise.all([
      tx.tenant.count({ where: { workspaceId, isActive: true } }),
      tx.usageReservation.count({
        where: { workspaceId, operation, periodKey, status: 'RESERVED' },
      }),
    ]);
    return sites + reserved;
  }

  const operations = MANUAL_OPERATIONS.includes(operation) ? MANUAL_OPERATIONS : [operation];
  const [consumed, reserved] = await Promise.all([
    tx.usageEvent.count({ where: { workspaceId, operation: { in: operations }, periodKey } }),
    tx.usageReservation.count({
      where: { workspaceId, operation: { in: operations }, periodKey, status: 'RESERVED' },
    }),
  ]);
  return consumed + reserved;
}

async function serializable(fn) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await prisma.$transaction(fn, { isolationLevel: 'Serializable' });
    } catch (err) {
      if (err?.code !== 'P2034' || attempt === 2) throw err;
    }
  }
  return null;
}

export async function reserveUsage({
  workspaceId,
  operation,
  reason,
  tenantId = null,
  amount = 1,
} = {}) {
  if (!workspaceId || !Object.values(USAGE_OPERATIONS).includes(operation) || amount !== 1) return null;

  // Lazy self-heal: bu workspace'in sızmış (orphan) RESERVED rezervasyonlarını önce
  // bırak → kota yanlış "dolu" görünmesin. Best-effort; rezervasyonu bloklamaz.
  await sweepStaleReservations({ workspaceId }).catch((err) =>
    logger.warn('[usage] stale rezervasyon süpürme atlandı', { workspaceId, error: err.message }));

  return serializable(async (tx) => {
    // ETKİN limitler (kademe + satın alınan paketin övergüsü) ve okuma İŞLEMİN
    // İÇİNDE: plan/paket istek sırasında değişirse kota eski değerle açılmasın.
    const access = await getWorkspacePlanAccess(workspaceId, { db: tx });
    if (!access) return null;

    const limits = access.limits;
    const quota = operationQuota(limits, operation);
    const periodKey = periodKeyFromLimits(limits, operation);
    const used = await usageCount(tx, { workspaceId, operation, periodKey });
    if (used + amount > quota) {
      logger.warn('[usage] plan limiti dolu', {
        workspaceId, plan: access.plan, packageId: access.packageId, operation, used, quota,
      });
      return null;
    }

    const reservation = await tx.usageReservation.create({
      data: {
        workspaceId,
        tenantId,
        operation,
        periodKey,
        amount,
        reason: cleanReason(reason),
      },
    });
    return publicReservation(reservation);
  });
}

export async function attachUsageReservation(reservationId, data = {}) {
  if (!reservationId) return null;
  const update = {};
  if (typeof data.jobTrackerId === 'string' && data.jobTrackerId) update.jobTrackerId = data.jobTrackerId;
  if (data.queueJobId !== undefined && data.queueJobId !== null) update.queueJobId = String(data.queueJobId);
  if (typeof data.tenantId === 'string' && data.tenantId) update.tenantId = data.tenantId;
  if (!Object.keys(update).length) return null;
  try {
    return publicReservation(await prisma.usageReservation.update({ where: { id: reservationId }, data: update }));
  } catch (err) {
    logger.warn('[usage] rezervasyon job ile ilişkilendirilemedi', { reservationId, error: err.message });
    return null;
  }
}

export async function consumeUsageReservation(reservationId, details = {}) {
  if (!reservationId) return { ok: true, skipped: true };
  return serializable(async (tx) => {
    const reservation = await tx.usageReservation.findUnique({ where: { id: reservationId } });
    if (!reservation) return { ok: false, missing: true };
    if (reservation.status === 'CONSUMED') {
      return { ok: true, reservation: publicReservation(reservation), idempotentReplay: true };
    }
    if (reservation.status === 'RELEASED') {
      return { ok: false, reservation: publicReservation(reservation), released: true };
    }

    const tenantId = typeof details.tenantId === 'string' && details.tenantId
      ? details.tenantId
      : reservation.tenantId;
    const changed = await tx.usageReservation.updateMany({
      where: { id: reservationId, status: 'RESERVED' },
      data: { status: 'CONSUMED', consumedAt: new Date(), ...(tenantId ? { tenantId } : {}) },
    });
    if (changed.count !== 1) return { ok: false };
    await tx.usageEvent.create({
      data: {
        workspaceId: reservation.workspaceId,
        tenantId: tenantId || null,
        reservationId,
        operation: reservation.operation,
        periodKey: reservation.periodKey,
        amount: reservation.amount,
        reason: reservation.reason,
      },
    });
    return {
      ok: true,
      reservation: publicReservation(await tx.usageReservation.findUnique({ where: { id: reservationId } })),
      idempotentReplay: false,
    };
  });
}

export async function releaseUsageReservation(reservationId, releaseReason = 'job-failed') {
  if (!reservationId) return { ok: true, skipped: true };
  return serializable(async (tx) => {
    const reservation = await tx.usageReservation.findUnique({ where: { id: reservationId } });
    if (!reservation) return { ok: false, missing: true };
    if (reservation.status === 'RELEASED') {
      return { ok: true, reservation: publicReservation(reservation), idempotentReplay: true };
    }
    if (reservation.status === 'CONSUMED') {
      return { ok: true, reservation: publicReservation(reservation), alreadyConsumed: true };
    }
    const updated = await tx.usageReservation.update({
      where: { id: reservationId },
      data: {
        status: 'RELEASED',
        releasedAt: new Date(),
        releaseReason: cleanReason(releaseReason),
      },
    });
    return { ok: true, reservation: publicReservation(updated), idempotentReplay: false };
  });
}

/**
 * Sızan (orphan) RESERVED rezervasyonları RELEASED'e çeker. `workspaceId` verilirse
 * yalnız o workspace (lazy self-heal); verilmezse GLOBAL (haftalık backstop).
 * Yalnız `olderThanHours`'tan eski RESERVED'leri etkiler (canlı job'a dokunmaz).
 * `olderThanHours`/`now` test için enjekte edilebilir. @returns {Promise<number>} released
 */
export async function sweepStaleReservations({ olderThanHours = STALE_RESERVATION_HOURS, now = Date.now(), workspaceId = null, db = prisma } = {}) {
  const parsed = Number(olderThanHours);
  const hours = Number.isFinite(parsed) && parsed > 0 ? parsed : STALE_RESERVATION_HOURS;
  const cutoff = new Date(now - hours * 60 * 60 * 1000);
  const where = { status: 'RESERVED', createdAt: { lt: cutoff } };
  if (workspaceId) where.workspaceId = workspaceId;
  const res = await db.usageReservation.updateMany({
    where,
    data: { status: 'RELEASED', releasedAt: new Date(now), releaseReason: 'stale-sweep' },
  });
  return res.count;
}

export async function getWorkspaceUsage(workspaceId) {
  const access = await getWorkspacePlanAccess(workspaceId);
  if (!access) return null;
  const limits = access.limits;
  const manualPeriodKey = periodKeyFromLimits(limits, USAGE_OPERATIONS.MANUAL_SCAN);
  const draftPeriodKey = periodKeyFromLimits(limits, USAGE_OPERATIONS.CONTENT_DRAFT);
  const boostPeriodKey = periodKeyFromLimits(limits, USAGE_OPERATIONS.BOOST_RUN);
  const [
    sitesUsed, sitesReserved, manualUsed, manualReserved, draftUsed, draftReserved, boostUsed, boostReserved,
  ] = await Promise.all([
    prisma.tenant.count({ where: { workspaceId, isActive: true } }),
    prisma.usageReservation.count({
      where: { workspaceId, operation: USAGE_OPERATIONS.ONBOARDING, periodKey: 'sites', status: 'RESERVED' },
    }),
    prisma.usageEvent.count({
      where: { workspaceId, operation: { in: MANUAL_OPERATIONS }, periodKey: manualPeriodKey },
    }),
    prisma.usageReservation.count({
      where: { workspaceId, operation: { in: MANUAL_OPERATIONS }, periodKey: manualPeriodKey, status: 'RESERVED' },
    }),
    prisma.usageEvent.count({
      where: { workspaceId, operation: USAGE_OPERATIONS.CONTENT_DRAFT, periodKey: draftPeriodKey },
    }),
    prisma.usageReservation.count({
      where: { workspaceId, operation: USAGE_OPERATIONS.CONTENT_DRAFT, periodKey: draftPeriodKey, status: 'RESERVED' },
    }),
    prisma.usageEvent.count({
      where: { workspaceId, operation: USAGE_OPERATIONS.BOOST_RUN, periodKey: boostPeriodKey },
    }),
    prisma.usageReservation.count({
      where: { workspaceId, operation: USAGE_OPERATIONS.BOOST_RUN, periodKey: boostPeriodKey, status: 'RESERVED' },
    }),
  ]);
  // Kapıyla AYNI süzgeç: panel de rezervasyonla aynı sayıyı görsün (boolean sızarsa 0).
  const draftLimit = sayisalKota(limits.contentDrafts);
  const boostLimit = sayisalKota(limits.boostRuns);
  return {
    plan: access.plan,
    packageId: access.packageId,
    limits,
    sites: {
      used: sitesUsed,
      reserved: sitesReserved,
      limit: limits.sites,
      remaining: Math.max(0, limits.sites - sitesUsed - sitesReserved),
    },
    manualScans: {
      used: manualUsed,
      reserved: manualReserved,
      limit: limits.manualScans,
      remaining: Math.max(0, limits.manualScans - manualUsed - manualReserved),
      periodKey: manualPeriodKey,
      period: limits.manualScanPeriod,
    },
    /* İçerik taslağı üretimi ayrı kova (LLM parası). 402 gövdesinde görünür ki
       kullanıcı "neden durdu" sorusunun cevabını panelden okusun.
       ⚠️ BİRİM "ÜRETİM", "TASLAK" DEĞİL (08-14 ikinci tur denetim bulgusu):
          sayaç istek başına 1 artıyor, bir istek ise `draftsPerRun` kadar taslak
          yaratıyor. Panel "10 / 30 taslak" yazıyordu, gerçekte 30 üretim = en
          fazla 90 taslak. Etiketi kodda sabitlemek yerine yanıta koyduk;
          `unitLabel`/`draftsPerRun` sözleşmenin parçası, panel oradan yazsın. */
    contentDrafts: {
      used: draftUsed,
      reserved: draftReserved,
      limit: draftLimit,
      remaining: Math.max(0, draftLimit - draftUsed - draftReserved),
      periodKey: draftPeriodKey,
      period: 'MONTHLY',
      unitLabel: 'üretim',
      draftsPerRun: TASLAK_URETIM_BASINA_TAVAN,
    },
    /* Boost/varlık üretim koşusu (JSON-LD + llms.txt + meta yeniden üretimi).
       ⚠️ Birim KOŞU: bir koşu üç varlığı birlikte yazar, para koşu başına yanar.
          Panel "3 varlık" diye çarpmasın; etiket yine yanıttan gelsin.
       ⚠️ Kurulumda (ONBOARDING) üretilen ilk varlık seti bu sayaca GİRMEZ, site
          slotuyla ölçülüyor; yani yeni kullanıcı "1/0 kullandım" görmez. */
    boostRuns: {
      used: boostUsed,
      reserved: boostReserved,
      limit: boostLimit,
      remaining: Math.max(0, boostLimit - boostUsed - boostReserved),
      periodKey: boostPeriodKey,
      period: 'MONTHLY',
      unitLabel: 'üretim koşusu',
    },
  };
}

export default {
  USAGE_OPERATIONS,
  usagePeriodKey,
  reserveUsage,
  attachUsageReservation,
  consumeUsageReservation,
  releaseUsageReservation,
  sweepStaleReservations,
  getWorkspaceUsage,
};
