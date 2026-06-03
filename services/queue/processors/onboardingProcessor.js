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
import {
  attachCreditReservation,
  consumeCreditReservation,
  deductCredits,
  CREDIT_COSTS,
} from '../../billing/creditService.js';
import { refreshTenantSemantics } from '../../analytics/pythonBridge.js';
import { refreshTenantReviews } from '../../reviews/googlePlaces.js';
import { refreshTenantSameAs } from '../../boost/sameAs.js';
import { refreshTenantFaqs } from '../../boost/faqGenerator.js';
import { refreshTenantTrackedQueries } from '../../citation/queryGenerator.js';
import { setTrackerStatus } from '../jobTracker.js';
import logger from '../../logger.js';

/** Prisma BusinessType enum üyeleri (resolveSchemaType çıktısını doğrular). */
const BUSINESS_TYPES = new Set([
  'Florist', 'Restaurant', 'OnlineStore', 'Store', 'LegalService',
  'RealEstateAgent', 'Dentist', 'MedicalBusiness', 'BeautySalon',
  'LodgingBusiness', 'EducationalOrganization', 'AutomotiveBusiness',
  'ProfessionalService', 'SoftwareApplication', 'Organization',
]);

async function createOrUpdateWorkspaceTenant({ workspaceId, profile, businessType }) {
  const where = {
    workspaceId: workspaceId || null,
    url: profile.websiteUrl,
  };
  const data = {
    name: profile.companyName,
    businessType,
    industryKeywords: profile.industryKeywords,
    isActive: true,
  };

  const existingTenant = await prisma.tenant.findFirst({ where });
  if (existingTenant) {
    return prisma.tenant.update({ where: { id: existingTenant.id }, data });
  }

  try {
    return await prisma.tenant.create({
      data: {
        ...data,
        url: profile.websiteUrl,
        workspaceId: workspaceId || null,
      },
    });
  } catch (err) {
    if (err.code !== 'P2002') throw err;
    const concurrentTenant = await prisma.tenant.findFirst({ where });
    if (!concurrentTenant) throw err;
    return prisma.tenant.update({ where: { id: concurrentTenant.id }, data });
  }
}

export async function processOnboarding(job) {
  const { url, workspaceId } = job.data;
  if (!url) throw new Error('onboarding: "url" gerekli.');

  // 1) POC mantığını birebir kullan.
  const profile = await onboardFromUrl(url);
  const businessType = BUSINESS_TYPES.has(profile.schemaType)
    ? profile.schemaType
    : 'Organization';

  // 2) Tenant oluştur/güncelle. URL sahipliği workspace bazlıdır; aynı siteyi
  // farklı workspace'ler ayrı tenant olarak onboard edebilir.
  const tenant = await createOrUpdateWorkspaceTenant({ workspaceId, profile, businessType });

  if (job.data.creditReservationId) {
    await attachCreditReservation(job.data.creditReservationId, { tenantId: tenant.id });
  }

  // İzleyiciyi yeni tenant'a bağla.
  await setTrackerStatus(job.data.trackerId, 'ACTIVE', { tenantId: tenant.id });

  // 2.5) Otorite sinyalleri (asset üretiminden ÖNCE -> JSON-LD'ye işlensin).
  //      Yorum (Google Places) + sameAs (site footer'ı) + grounded SSS (Gemini).
  //      Hepsi graceful: hata/erişimsizlik akışı bozmaz, üretilemezse boş geçer.
  await refreshTenantReviews(tenant.id);
  await refreshTenantSameAs(tenant.id);
  await refreshTenantFaqs(tenant.id);

  // 2.6) Marka-nötr Türkçe atıf sorgularını üret + Tenant'a yaz. Rakip baseline
  //      taramasından ÖNCE (adım 4) çalışır -> tenant ve rakipler AYNI sorgularla
  //      ölçülür (adil kıyas). Graceful: üretilemezse heuristik sorgulara düşülür.
  await refreshTenantTrackedQueries(tenant.id);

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

  if (job.data.creditReservationId) {
    const consumed = await consumeCreditReservation(job.data.creditReservationId, { tenantId: tenant.id });
    if (!consumed.ok) {
      throw new Error(`onboarding kredi rezervasyonu tüketilemedi (${job.data.creditReservationId})`);
    }
  } else if (workspaceId) {
    await deductCredits(workspaceId, CREDIT_COSTS.ONBOARDING, `onboarding:${profile.websiteUrl}`);
  }

  logger.info(`[onboarding] tenant hazır: ${tenant.name} (${businessType})`, { tenantId: tenant.id });
  return { tenantId: tenant.id, businessType, companyName: tenant.name };
}

export default { processOnboarding };
