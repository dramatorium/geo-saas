/**
 * ETKİ ÖLÇÜMÜ — "bu değişiklik işe yaradı mı" sorusunun DÜRÜST cevabı.
 *
 * ⚠️⚠️ BU MODÜLÜN EN ÖNEMLİ İŞİ "ÖLÇEMEDİM" DEMEYİ BİLMEK. Bir dağıtımın
 *    görünürlüğü artırdığını söylemek için üç şey birden gerekir:
 *      1) dağıtım anında alınmış BASELINE,
 *      2) canlıya çıktıktan SONRA tamamlanmış bir takip ölçümü,
 *      3) ikisinin AYNI motor setinde olması.
 *    Üçünden biri eksikse doğru cevap "ölçülmedi"dir. Eksik veriyle üretilen
 *    bir "+%12 artış" cümlesi, ürünün satabileceği en pahalı yalandır.
 *
 * ⚠️⚠️ NEDENSELLİK İDDİA EDİLMİYOR. Ölçülen şey "dağıtımdan önce ve sonra
 *    görünürlük şuydu"dur. Arada rakip bir site düşmüş, motor modelini
 *    güncellemiş ya da mevsim değişmiş olabilir. Çıktı bu yüzden `delta`
 *    taşıyor, "kazanç" değil; `causalityDisclaimer` alanı da bilerek var.
 *
 * ⚠️ MOTOR SETİ TUZAĞI (bu depoda bir kez ölçüldü): motor seti değiştiğinde
 *    skor "düşmüş" görünür ama düşen şey KAPSAMDIR. `compareCommonEngines`
 *    yalnız ORTAK motorlar üzerinden karşılaştırıyor; ortak motor yoksa sonuç
 *    kıyaslanamaz sayılıyor.
 */

import prisma from '../db/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { latestCompleteMetric, completeMetrics } from '../citation/measurement.js';
import { compareCommonEngines } from '../citation/engineCoverage.js';
import { getDeployment, recordImpactVerification } from './deploymentService.js';

/** Takip ölçümü için beklenen en az gün sayısı. */
export const FOLLOW_UP_DAYS = 7;

/**
 * Dağıtım anındaki görünürlük fotoğrafı.
 *
 * ⚠️ TAMAMLANMAMIŞ ÖLÇÜM BASELINE OLAMAZ. Yarım koşmuş bir tarama (kota bitti,
 *    bir motor hata verdi) baseline yapılırsa sonraki karşılaştırma sahte bir
 *    artış üretir. `latestCompleteMetric` tam da bunu süzüyor.
 */
export async function captureBaseline(tenantId) {
  if (!tenantId) throw new AppError('tenantId zorunlu.', 400);

  const metrics = await prisma.citationMetric.findMany({
    where: { tenantId },
    orderBy: { scannedAt: 'desc' },
    take: 50,
  });
  const metric = latestCompleteMetric(metrics);
  if (!metric) return null; // baseline YOK → etki hiç ölçülemeyecek, dürüstçe null

  return {
    metricId: metric.id,
    score: metric.score,
    scannedAt: metric.scannedAt,
    // Motor seti karşılaştırması için ham metrik gövdesinin gereken kısmı.
    byEngine: metric.selfMentions?.byEngine || null,
    capturedAt: new Date().toISOString(),
  };
}

/**
 * Bir dağıtımın etkisini ölçmeye ÇALIŞIR.
 *
 * @returns {Promise<{deployment:object, verdict:object}>}
 */
export async function measureDeploymentImpact({ tenantId, deploymentId, now = Date.now(), followUpDays = FOLLOW_UP_DAYS } = {}) {
  const deployment = await getDeployment(tenantId, deploymentId);

  if (deployment.state !== 'LIVE') {
    // Etki yalnız CANLI dağıtımlar için sorulur: teslim edilmiş ama canlıda
    // görünmemiş bir içeriğin görünürlüğü etkilemesi beklenemez.
    return {
      deployment,
      verdict: { measured: false, reason: 'not_live', message: 'Dağıtım henüz canlı doğrulanmadı.' },
    };
  }

  const baseline = deployment.impactBaseline;
  if (!baseline) {
    const updated = await recordImpactVerification({ tenantId, deploymentId, hasFollowUp: false });
    return {
      deployment: updated,
      verdict: {
        measured: false,
        reason: 'no_baseline',
        message: 'Dağıtım anında görünürlük ölçümü alınmamış; etki geriye dönük hesaplanamaz.',
      },
    };
  }

  const liveAt = deployment.liveAt ? new Date(deployment.liveAt).getTime() : null;
  if (!liveAt) {
    return { deployment, verdict: { measured: false, reason: 'no_live_timestamp', message: 'Canlı damgası yok.' } };
  }

  const elapsedDays = (now - liveAt) / 86_400_000;
  if (elapsedDays < followUpDays) {
    const updated = await recordImpactVerification({ tenantId, deploymentId, hasFollowUp: false });
    return {
      deployment: updated,
      verdict: {
        measured: false,
        reason: 'too_early',
        message: `Takip ölçümü için en az ${followUpDays} gün geçmeli (şu an ${Math.floor(elapsedDays)} gün).`,
        daysRemaining: Math.ceil(followUpDays - elapsedDays),
      },
    };
  }

  // Canlıya çıktıktan SONRA tamamlanmış ölçümler.
  const metrics = await prisma.citationMetric.findMany({
    where: { tenantId, scannedAt: { gte: new Date(liveAt) } },
    orderBy: { scannedAt: 'desc' },
    take: 50,
  });
  const followUp = latestCompleteMetric(completeMetrics(metrics));

  if (!followUp) {
    const updated = await recordImpactVerification({ tenantId, deploymentId, hasFollowUp: false });
    return {
      deployment: updated,
      verdict: {
        measured: false,
        reason: 'no_follow_up',
        message: 'Canlıya çıktıktan sonra tamamlanmış bir görünürlük taraması yok.',
      },
    };
  }

  // ⚠️ Karşılaştırma YALNIZ ORTAK motorlar üzerinden.
  const comparison = compareCommonEngines(
    { selfMentions: { byEngine: baseline.byEngine } },
    followUp
  );

  if (!comparison.comparable) {
    const updated = await recordImpactVerification({
      tenantId, deploymentId, hasFollowUp: true, engineSetMatches: false,
    });
    return {
      deployment: updated,
      verdict: {
        measured: false,
        reason: 'engine_set_incomparable',
        message: 'Baseline ile takip ölçümünde ortak motor yok; iki ölçüm kıyaslanamaz.',
        dropped: comparison.dropped,
        added: comparison.added,
      },
    };
  }

  const impact = {
    baselineScore: comparison.baselineScore,
    followUpScore: comparison.currentScore,
    delta: comparison.deltaScore,
    comparedEngines: comparison.common,
    engineSetChanged: comparison.engineSetChanged,
    baselineAt: baseline.scannedAt || null,
    followUpAt: followUp.scannedAt,
    // ⚠️ NEDENSELLİK İDDİASI YOK ve bu metin çıktının PARÇASI.
    causalityDisclaimer:
      'Bu ölçüm dağıtım öncesi ve sonrası görünürlüğü karşılaştırır. '
      + 'Aradaki farkın tek nedeninin bu dağıtım olduğu iddia edilmez.',
  };

  const updated = await recordImpactVerification({
    tenantId,
    deploymentId,
    hasFollowUp: true,
    engineSetMatches: true,
    impact,
  });

  return {
    deployment: updated,
    verdict: {
      measured: true,
      reason: null,
      direction: comparison.deltaScore > 0 ? 'up' : comparison.deltaScore < 0 ? 'down' : 'flat',
      ...impact,
    },
  };
}

/**
 * Ölçüme hazır dağıtımları bulur (nöbet işi için).
 * ⚠️ Yalnız LIVE + baseline"ı OLAN + süresi dolmuş kayıtlar.
 */
export async function findDeploymentsReadyForImpact({ now = Date.now(), followUpDays = FOLLOW_UP_DAYS, take = 100 } = {}) {
  const cutoff = new Date(now - followUpDays * 86_400_000);
  /* ⚠️⚠️ FİLTRE SORGUDA, `take`ten SONRA DEĞİL (08-17 hata düzeltmesi).
     Eskiden `take: 100` uygulanıp SONRA `impactBaseline` filtresi JS'te
     koşuyordu. En eski 100 LIVE dağıtımın baseline'ı yoksa fonksiyon boş dizi
     dönüyor; o satırlar da hiçbir zaman LIVE'dan çıkmıyor (yalnız MEASURED
     olunca VERIFIED'a taşınıyorlar). Yani kuyruğun başında KALICI tıkanma:
     nöbet her gün `examined: 0` yazıyor, ölçülebilir olan 101. dağıtımın etkisi
     HİÇ ölçülmüyordu. Belirti tam olarak sessiz: nöbet çalışıyor, log yazıyor,
     hata vermiyor, sonuç sıfır.
     ⚠️ Sınır her zaman filtreden SONRA uygulanmalı; tersi bir pencereyi
        ölçülemez satırlarla doldurmaya izin verir. */
  const rows = await prisma.contentDeployment.findMany({
    where: { state: 'LIVE', liveAt: { lte: cutoff }, NOT: { impactBaseline: null } },
    orderBy: { liveAt: 'asc' },
    take,
  });
  // Sahte istemci `NOT` desteklemeyebilir; ikinci savunma olarak yine süzüyoruz.
  return rows.filter((row) => Boolean(row.impactBaseline));
}

export default {
  FOLLOW_UP_DAYS,
  captureBaseline,
  measureDeploymentImpact,
  findDeploymentsReadyForImpact,
};
