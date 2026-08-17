/**
 * Onboarding Processor — onboard-poc.js'in BullMQ'ya taşınmış hali.
 *
 * Ham URL -> (onboarding.js POC mantığı: scraping + Türkçe sınıflandırma)
 *   -> Tenant kaydı (upsert) -> asset üretim işini tetikle.
 */

import prisma from '../../db/prisma.js';
import { onboardFromUrl } from '../../onboarding.js';
import { resolveSchemaType } from '../../boostEngine.js';
import { enqueueAssetGeneration, enqueueCitationScan } from '../index.js';
import { discoverCompetitors, detectLocation } from '../../analytics/discoveryEngine.js';
import {
  attachUsageReservation,
  consumeUsageReservation,
} from '../../billing/usageService.js';
import { refreshTenantSemantics } from '../../analytics/pythonBridge.js';
import { refreshTenantReviews } from '../../reviews/googlePlaces.js';
import { refreshTenantSameAs } from '../../boost/sameAs.js';
import { refreshTenantFaqs } from '../../boost/faqGenerator.js';
import { refreshTenantTrackedQueries } from '../../citation/queryGenerator.js';
import { setTrackerStatus } from '../jobTracker.js';
import logger from '../../logger.js';
import { getPlanLimits } from '../../../config/plans.js';
import { generateUniqueTenantSlug } from '../../tenantSlug.js';

/** Prisma BusinessType enum üyeleri (resolveSchemaType çıktısını doğrular). */
const BUSINESS_TYPES = new Set([
  'Florist', 'Restaurant', 'OnlineStore', 'Store', 'LegalService',
  'RealEstateAgent', 'Dentist', 'MedicalBusiness', 'BeautySalon',
  'LodgingBusiness', 'EducationalOrganization', 'AutomotiveBusiness',
  'ProfessionalService', 'SoftwareApplication', 'Organization',
]);

function cleanText(value, max = 160) {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '';
}

function normalizeUrl(input) {
  let value = cleanText(input, 2048);
  if (!value) return '';
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`;
  try {
    const parsed = new URL(value);
    parsed.hash = '';
    return parsed.toString().replace(/\/$/, '');
  } catch {
    return '';
  }
}

function normalizeCompetitors(value) {
  const raw = Array.isArray(value) ? value : [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const url = normalizeUrl(typeof item === 'string' ? item : item?.url);
    if (!url) continue;
    let domain = '';
    try {
      domain = new URL(url).hostname.replace(/^www\./, '');
    } catch {
      domain = url;
    }
    if (seen.has(domain)) continue;
    seen.add(domain);
    out.push({
      name: cleanText(typeof item === 'string' ? '' : item?.name, 120) || domain,
      url,
    });
    if (out.length >= 5) break;
  }
  return out;
}

function domainOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function uniqueKeywords(values) {
  const seen = new Set();
  const out = [];
  for (const value of values) {
    const text = cleanText(value, 80);
    if (!text) continue;
    const key = text.toLocaleLowerCase('tr');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(text);
  }
  return out.slice(0, 10);
}

function applyWizardOverrides(profile, data) {
  const sector = cleanText(data.sector, 100);
  const city = cleanText(data.city, 80);
  const businessName = cleanText(data.businessName || data.name, 160);
  const installMethod = cleanText(data.installMethod, 40).toLowerCase();
  const industryKeywords = uniqueKeywords([
    sector,
    city,
    ...(profile.industryKeywords || []),
  ]);
  const schemaType = sector
    ? resolveSchemaType([sector, ...industryKeywords, profile.description || '', businessName || profile.companyName].join(' '))
    : profile.schemaType;

  return {
    ...profile,
    companyName: businessName || profile.companyName,
    industryKeywords: industryKeywords.length ? industryKeywords : profile.industryKeywords,
    schemaType,
    sector: sector || null,
    city: city || null,
    installMethod: ['wordpress', 'cloudflare', 'manual'].includes(installMethod) ? installMethod : null,
  };
}

async function createOrUpdateWorkspaceTenant({ workspaceId, profile, businessType, competitorUrls = [] }) {
  const where = {
    workspaceId: workspaceId || null,
    url: profile.websiteUrl,
  };
  const data = {
    name: profile.companyName,
    businessType,
    sector: profile.sector,
    city: profile.city,
    installMethod: profile.installMethod,
    industryKeywords: profile.industryKeywords,
    isActive: true,
  };
  if (Array.isArray(competitorUrls)) {
    data.competitors = competitorUrls;
  }

  const existingTenant = await prisma.tenant.findFirst({ where });
  if (existingTenant) {
    return prisma.tenant.update({ where: { id: existingTenant.id }, data });
  }

  try {
    const slug = await generateUniqueTenantSlug({ name: data.name, url: profile.websiteUrl }, { db: prisma });
    return await prisma.tenant.create({
      data: {
        ...data,
        slug,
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
  const profile = applyWizardOverrides(await onboardFromUrl(url), job.data);
  const businessType = BUSINESS_TYPES.has(profile.schemaType)
    ? profile.schemaType
    : 'Organization';
  const selectedRivals = normalizeCompetitors(job.data.competitors)
    .filter((rival) => domainOf(rival.url) !== domainOf(profile.websiteUrl));

  // 2) Tenant oluştur/güncelle. URL sahipliği workspace bazlıdır; aynı siteyi
  // farklı workspace'ler ayrı tenant olarak onboard edebilir.
  const tenant = await createOrUpdateWorkspaceTenant({
    workspaceId,
    profile,
    businessType,
    competitorUrls: selectedRivals.map((rival) => rival.url),
  });

  if (job.data.usageReservationId) {
    await attachUsageReservation(job.data.usageReservationId, { tenantId: tenant.id });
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
  await enqueueAssetGeneration({ tenantId: tenant.id, workspaceId, source: 'ONBOARDING' });

  // 4) Rakipler — wizard seçimi varsa onu kullan; yoksa otomatik keşfe düş.
  try {
    const workspace = workspaceId
      ? await prisma.workspace.findUnique({ where: { id: workspaceId }, select: { plan: true } })
      : null;
    const competitorLimit = getPlanLimits(workspace?.plan || 'FREE').competitorsPerSite;
    const rivals = (selectedRivals.length || job.data.competitorsReviewed
      ? selectedRivals
      : await discoverCompetitors({
          keywords: tenant.industryKeywords,
          location: profile.city || detectLocation(tenant.industryKeywords),
          clientUrl: tenant.url,
        })).slice(0, competitorLimit);
    await prisma.tenant.update({
      where: { id: tenant.id },
      data: { competitors: rivals.map((rival) => rival.url) },
    });
    for (const rival of rivals) {
      const competitor = await prisma.competitor.upsert({
        where: { tenantId_url: { tenantId: tenant.id, url: rival.url } },
        update: { name: rival.name },
        create: { tenantId: tenant.id, url: rival.url, name: rival.name, status: 'PENDING' },
      });
      // Her rakip için baseline atıf taramasını kuyruğa al.
      await enqueueCitationScan({ tenantId: tenant.id, competitorId: competitor.id, workspaceId });
    }
    logger.info(`[onboarding] ${rivals.length} rakip keşfedildi + baseline tarama kuyruğa alındı`, {
      tenantId: tenant.id,
    });
  } catch (err) {
    logger.warn('[onboarding] rakip keşfi atlandı (degrade)', { tenantId: tenant.id, error: err.message });
  }

  // 5) İlk müşteri atıf taraması onboarding işleminin içinde başlatılır.
  await enqueueCitationScan({
    tenantId: tenant.id,
    workspaceId,
    firstScan: true,
    includedInOnboarding: true,
  });

  // 6) Semantik içerik-boşluğu skorları (Python mikroservis). Rakipleri gerçek
  //    sayfa metniyle karşılaştırır. Servis/scrape kapalıysa fallback ile devam — onboarding bozulmaz.
  await refreshTenantSemantics(tenant.id);

  if (job.data.usageReservationId) {
    const consumed = await consumeUsageReservation(job.data.usageReservationId, { tenantId: tenant.id });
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
        tenantId: tenant.id,
        is: 'onboarding',
      });
    }
  }

  logger.info(`[onboarding] tenant hazır: ${tenant.name} (${businessType})`, { tenantId: tenant.id });
  return { tenantId: tenant.id, businessType, companyName: tenant.name };
}

export default { processOnboarding };
