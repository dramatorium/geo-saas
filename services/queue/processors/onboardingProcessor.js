/**
 * Onboarding Processor — onboard-poc.js'in BullMQ'ya taşınmış hali.
 *
 * Ham URL -> (onboarding.js POC mantığı: scraping + Türkçe sınıflandırma)
 *   -> Tenant kaydı (upsert) -> asset üretim işini tetikle.
 */

import prisma from '../../db/prisma.js';
import { onboardFromUrl } from '../../onboarding.js';
import { enqueueAssetGeneration, enqueueCitationScan } from '../index.js';
import { discoverCompetitors, detectLocation } from '../../analytics/discoveryEngine.js';
import { deductCredits, CREDIT_COSTS } from '../../billing/creditService.js';
import { refreshTenantSemantics } from '../../analytics/pythonBridge.js';
import { refreshTenantReviews } from '../../reviews/googlePlaces.js';
import { refreshTenantSameAs } from '../../boost/sameAs.js';
import { refreshTenantFaqs } from '../../boost/faqGenerator.js';
import { setTrackerStatus } from '../jobTracker.js';
import logger from '../../logger.js';

/** Prisma BusinessType enum üyeleri (resolveSchemaType çıktısını doğrular). */
const BUSINESS_TYPES = new Set([
  'Florist', 'Restaurant', 'OnlineStore', 'Store', 'LegalService',
  'RealEstateAgent', 'Dentist', 'MedicalBusiness', 'BeautySalon',
  'LodgingBusiness', 'EducationalOrganization', 'AutomotiveBusiness',
  'ProfessionalService', 'SoftwareApplication', 'Organization',
]);

export async function processOnboarding(job) {
  const { url, workspaceId } = job.data;
  if (!url) throw new Error('onboarding: "url" gerekli.');

  // 1) POC mantığını birebir kullan.
  const profile = await onboardFromUrl(url);
  const businessType = BUSINESS_TYPES.has(profile.schemaType)
    ? profile.schemaType
    : 'Organization';

  // 2) Tenant oluştur/güncelle (url benzersiz anahtar).
  const tenant = await prisma.tenant.upsert({
    where: { url: profile.websiteUrl },
    update: {
      name: profile.companyName,
      businessType,
      industryKeywords: profile.industryKeywords,
      isActive: true,
    },
    create: {
      name: profile.companyName,
      url: profile.websiteUrl,
      businessType,
      industryKeywords: profile.industryKeywords,
      workspaceId: workspaceId || null,
    },
  });

  // Başarılı onboarding -> kredi düş (atomic transaction; çift-harcama önlenir).
  if (workspaceId) {
    await deductCredits(workspaceId, CREDIT_COSTS.ONBOARDING, `onboarding:${profile.websiteUrl}`);
  }

  // İzleyiciyi yeni tenant'a bağla.
  await setTrackerStatus(job.data.trackerId, 'ACTIVE', { tenantId: tenant.id });

  // 2.5) Otorite sinyalleri (asset üretiminden ÖNCE -> JSON-LD'ye işlensin).
  //      Yorum (Google Places) + sameAs (site footer'ı) + grounded SSS (Gemini).
  //      Hepsi graceful: hata/erişimsizlik akışı bozmaz, üretilemezse boş geçer.
  await refreshTenantReviews(tenant.id);
  await refreshTenantSameAs(tenant.id);
  await refreshTenantFaqs(tenant.id);

  // 3) Asset üretimini hemen tetikle.
  await enqueueAssetGeneration({ tenantId: tenant.id });

  // 4) Rakip keşfi — hata onboarding'i ASLA bozmaz (graceful degrade).
  try {
    const rivals = await discoverCompetitors({
      keywords: tenant.industryKeywords,
      location: detectLocation(tenant.industryKeywords),
      clientUrl: tenant.url,
    });
    for (const rival of rivals) {
      const competitor = await prisma.competitor.upsert({
        where: { tenantId_url: { tenantId: tenant.id, url: rival.url } },
        update: { name: rival.name },
        create: { tenantId: tenant.id, url: rival.url, name: rival.name, status: 'PENDING' },
      });
      // Her rakip için baseline atıf taramasını kuyruğa al.
      await enqueueCitationScan({ tenantId: tenant.id, competitorId: competitor.id });
    }
    logger.info(`[onboarding] ${rivals.length} rakip keşfedildi + baseline tarama kuyruğa alındı`, {
      tenantId: tenant.id,
    });
  } catch (err) {
    logger.warn('[onboarding] rakip keşfi atlandı (degrade)', { tenantId: tenant.id, error: err.message });
  }

  // 5) Semantik içerik-boşluğu skorları (Python mikroservis). Rakipleri gerçek
  //    sayfa metniyle karşılaştırır. Servis/scrape kapalıysa fallback ile devam — onboarding bozulmaz.
  await refreshTenantSemantics(tenant.id);

  logger.info(`[onboarding] tenant hazır: ${tenant.name} (${businessType})`, { tenantId: tenant.id });
  return { tenantId: tenant.id, businessType, companyName: tenant.name };
}

export default { processOnboarding };
