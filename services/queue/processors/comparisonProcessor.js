/**
 * Comparison Processor — rakip karşılaştırmayı asenkron çalıştırır.
 * Tenant -> competitorEngine -> ComparisonMetric.
 */

import prisma from '../../db/prisma.js';
import { runComparison } from '../../analytics/competitorEngine.js';
import {
  consumeUsageReservation,
} from '../../billing/usageService.js';
import logger from '../../logger.js';

export async function processComparison(job) {
  const { tenantId } = job.data;
  if (!tenantId) throw new Error('comparison: "tenantId" gerekli.');

  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
  if (!tenant) throw new Error(`comparison: tenant bulunamadı (${tenantId})`);

  const competitors =
    (Array.isArray(job.data.competitors) && job.data.competitors.length
      ? job.data.competitors
      : tenant.competitors) || [];

  const result = await runComparison({ clientUrl: tenant.url, competitors });

  await prisma.comparisonMetric.create({
    data: {
      tenantId,
      clientScore: result.clientScore,
      competitorAverage: result.competitorAverage,
      visibilityGap: result.visibilityGap,
      competitors: result.competitors,
    },
  });

  if (job.data.usageReservationId) {
    const consumed = await consumeUsageReservation(job.data.usageReservationId, { tenantId });
    if (!consumed.ok) {
      /* ⚠️⚠️ FIRLATMIYORUZ, ÜRÜN ZATEN TESLİM EDİLDİ (08-17 hata düzeltmesi).
         Eskiden burada `throw` vardı ve kuyruk `attempts: 5`: muhasebe satırı
         yazılamadığı için tüm iş 4 kez daha koşuyordu. Ölçüldü: tek istek
         5 CitationMetric satırı, 5 BenchmarkingResult satırı ve 5 kat sağlayıcı
         faturası üretiyor (gerçek rakamlarla 120 çağrı yerine 600). Yani
         "kullanımı yazamadık" hatası, kullanımı BEŞ KATINA çıkararak
         cezalandırıyordu; hem bize maliyet hem müşterinin skor grafiğine tek
         taramadan beş sahte nokta.
         ⚠️ `ok:false` yolu İSTİSNA DEĞİL (`released` / `missing`): rezervasyon
            artık RESERVED olmadığı için `damgalaTuketimHatasi` da yazamıyor,
            yani `settlePendingConsumptions` bu satırı hiç görmeyecek. Elimizdeki
            tek dürüst kanal LOG; gelir kaybı sessiz kalmasın diye `error`
            seviyesinde ve tek arama terimiyle yazılıyor.
         ⚠️ Yeniden denemek bu durumu DÜZELTMİYOR: rezervasyon geri gelmiyor,
            yalnız üretim tekrarlanıyor. */
      logger.error('[usage] üretim yapıldı, kullanım YAZILAMADI (yeniden denenmeyecek)', {
        reservationId: job.data.usageReservationId,
        sebep: consumed.released ? 'released' : (consumed.missing ? 'missing' : 'bilinmiyor'),
        tenantId,
        is: 'comparison',
      });
    }
  }

  logger.info(
    `[comparison] gap=${result.visibilityGap} (client ${result.clientScore} vs rakip ort. ${result.competitorAverage})`,
    { tenantId }
  );
  return { tenantId, visibilityGap: result.visibilityGap };
}

export default { processComparison };
