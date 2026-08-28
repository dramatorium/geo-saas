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

import { Prisma } from '@prisma/client';

import prisma from '../db/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { latestCompleteMetric, completeMetrics, metricQuerySet } from '../citation/measurement.js';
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
/**
 * Baseline en fazla bu kadar eski olabilir.
 *
 * ⚠️ 14 gün: takip penceresi (`FOLLOW_UP_DAYS`) mertebesinde tutuluyor ki
 *    "önce" ile "sonra" arasındaki mesafe dağıtımın etkisini ölçmeye yakın
 *    kalsın. Daha uzunu, mevsimsel ve rakip kaynaklı sürüklenmeyi dağıtımın
 *    hanesine yazmak demek.
 */
export const MAX_BASELINE_AGE_MS = 14 * 86_400_000;

export async function captureBaseline(tenantId) {
  if (!tenantId) throw new AppError('tenantId zorunlu.', 400);

  const metrics = await prisma.citationMetric.findMany({
    where: { tenantId },
    orderBy: { scannedAt: 'desc' },
    take: 50,
  });
  const metric = latestCompleteMetric(metrics);
  if (!metric) return null; // baseline YOK → etki hiç ölçülemeyecek, dürüstçe null

  /* ⚠️⚠️ BASELINE YAŞI DENETLENİYOR (08-17 hata düzeltmesi). Bu fonksiyonun adı
     "dağıtım anındaki fotoğraf" diyor ama gerçekte "son tamamlanmış tarama, ne
     zaman olursa" demekti. Senaryo: son tam tarama 45 gün önce, bugün teslim,
     7 gün sonra taze tarama → `delta` 52 GÜNLÜK sürüklenmeyi bu dağıtımın etkisi
     diye raporluyordu. `baselineAt` çıktıda vardı ama `computeImpactState` yaşa
     hiç bakmıyordu.
     Bu modülün kendi başlığı "EN ÖNEMLİ İŞİ 'ÖLÇEMEDİM' DEMEYİ BİLMEK" diyor;
     motor ekseni gerçekten korunuyordu, yaş ekseni açıktı.
     ⚠️ Eşiği aşan baseline UYDURULMUYOR, `null` dönüyor: etki durumu dürüstçe
        UNMEASURED oluyor. Yanlış bir sayı vermektense hiç vermemek doğru. */
  const yas = Date.now() - new Date(metric.scannedAt).getTime();
  if (Number.isFinite(yas) && yas > MAX_BASELINE_AGE_MS) return null;

  return {
    metricId: metric.id,
    score: metric.score,
    scannedAt: metric.scannedAt,
    // Motor seti karşılaştırması için ham metrik gövdesinin gereken kısmı.
    byEngine: metric.selfMentions?.byEngine || null,
    /* ⚠️⚠️ SORGU SETİ DE SAKLANIYOR (08-17 hata düzeltmesi). Kıyaslanabilirliğin
       ÜÇ ekseni var: motor seti, baseline yaşı ve SORGU SETİ. Motor ekseni
       `compareCommonEngines` ile korunuyordu, diğer ikisi açıktı.
       Senaryo: baseline 5 takip sorgusuyla alınır, kullanıcı 5 ZOR sorgu daha
       ekler, takip taraması 10 sorguyla koşar. Motor seti aynı olduğu için
       "kıyaslanabilir" deniyor ve tamamen sahte bir düşüş MEASURED olarak
       raporlanıyordu. Skor sorgu setine bağlı; set değişince iki sayı aynı
       şeyi ölçmüyor.
       ⚠️ Sorgular baseline'a YAZILIYOR çünkü ölçüm anındaki set geriye dönük
          üretilemez: metrik satırı silinse ya da sorgular değişse cevap kaybolur. */
    queryKeys: [...metricQuerySet(metric)].sort(),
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

  /* ⚠️⚠️ SORGU SETİ AYNI MI (08-17 hata düzeltmesi). Motor ekseni aşağıda
     korunuyor ama skor SORGU SETİNE de bağlı: baseline 5 sorguyla, takip 10
     sorguyla ölçülmüşse iki sayı aynı şeyi ölçmüyor ve fark dağıtımın etkisi
     DEĞİL. Bu modülün en önemli işi "ölçemedim" demeyi bilmek.
     ⚠️ Eski baseline'larda `queryKeys` yok; o kayıtlar için denetim ATLANIYOR
        (geriye dönük üretilemez) — sessizce yanlış cevap vermektense eski
        davranışı korumak, ama yeni baseline'ların hepsi denetleniyor. */
  const baselineSorgular = Array.isArray(baseline.queryKeys) ? baseline.queryKeys : null;
  if (baselineSorgular) {
    const takipSorgular = [...metricQuerySet(followUp)].sort();
    const ayni = baselineSorgular.length === takipSorgular.length
      && baselineSorgular.every((q, i) => q === takipSorgular[i]);
    if (!ayni) {
      const eklenen = takipSorgular.filter((q) => !baselineSorgular.includes(q));
      const cikan = baselineSorgular.filter((q) => !takipSorgular.includes(q));
      /* ⚠️⚠️ KALICI KAYIT DOĞRU SEBEBİ YAZIYOR (2026-08-22 denetim bulgusu).
         `engineSetMatches: false` bayrağı `computeImpactState`i tetikliyor ve o
         SABİT bir metin üretiyor: "Takip ölçümü baseline ile aynı motor
         setinde değil". Bu metin `DeploymentVerification.note` olarak KALICI
         kayda giriyordu. HTTP cevabı doğru sebebi (`query_set_incomparable`)
         söylüyor ama denetim kaydı YANLIŞ sebebi söylüyordu: aylar sonra "neden
         ölçemedik" sorusunda operatör motor kotasını araştırır, oysa sorun
         kullanıcının SORGU LİSTESİNİ değiştirmesi. "Arıza yanlış katmanda
         aranıyor" bu depoda ayrı bir hata sınıfı. */
      const updated = await recordImpactVerification({
        tenantId, deploymentId, hasFollowUp: true, engineSetMatches: false,
        note: `Sorgu seti değişti (eklenen ${eklenen.length}, çıkan ${cikan.length}); `
          + 'iki ölçüm kıyaslanamaz. Motor seti ile ilgisi YOK.',
      });
      return {
        deployment: updated,
        verdict: {
          measured: false,
          reason: 'query_set_incomparable',
          message: 'Takip sorgu seti dağıtım anındakinden farklı; iki ölçüm kıyaslanamaz.',
          addedQueries: eklenen.length,
          removedQueries: cikan.length,
        },
      };
    }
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
  /* ⚠️⚠️ `Json?` KOLONUNA DÜZ `null` FİLTRESİ YAZILAMAZ (2026-08-28 düzeltmesi).
     Eski hâli `NOT: { impactBaseline: null }` idi. Üretilen sözleşme
     doğrulandı: `JsonNullableFilter.equals/not` yalnız
     `InputJsonValue | JsonFieldRefInput | JsonNullValueFilter` kabul ediyor,
     DÜZ `null` YOK (karşılaştırma: `StringNullableFilter` düz null'u açıkça
     kabul ediyor). Yani bu sorgu üretimde `PrismaClientValidationError` ile
     düşüyordu ve nöbet hiçbir dağıtımı ölçüme alamıyordu.
     ⚠️ `Prisma.DbNull` seçildi (`JsonNull` değil): baseline'ı olmayan satırı
        YAZAN taraf da `Prisma.DbNull` yazıyor
        (`deploymentService.createDeployment`), yani kolon SQL NULL. JSON
        'null' değeri taşıyan teorik bir eski satır bu filtreden geçse bile
        aşağıdaki ikinci savunma onu eliyor.
     ⚠️ NEDEN GÖRÜNMEDİ: sahte istemci `NOT`u sessizce AND gibi yorumluyordu ve
        ifadenin ANLAMINI TERSİNE çeviriyordu (baseline'ı OLMAYAN satırları
        getiriyordu), sonra aşağıdaki filtre onları eleyince fonksiyon HER
        ZAMAN boş dizi dönüyordu. Yani olumlu davranış hiç sınanmamıştı.
        Sahte istemciye gerçek `NOT` desteği eklendi; nöbetçi:
        `test/studio-edge-etki.test.js` -> "nöbet listesi ... GERÇEKTEN dönüyor". */
  const rows = await prisma.contentDeployment.findMany({
    where: { state: 'LIVE', liveAt: { lte: cutoff }, impactBaseline: { not: Prisma.DbNull } },
    orderBy: { liveAt: 'asc' },
    take,
  });
  // İkinci savunma: JSON 'null' yazılmış eski bir satır sorgudan geçerse burada eleniyor.
  return rows.filter((row) => Boolean(row.impactBaseline));
}

export default {
  FOLLOW_UP_DAYS,
  captureBaseline,
  measureDeploymentImpact,
  findDeploymentsReadyForImpact,
};
