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
  reserveUsage,
  USAGE_OPERATIONS,
} from '../../billing/usageService.js';
import { refreshTenantSemantics } from '../../analytics/pythonBridge.js';
import { refreshTenantReviews } from '../../reviews/googlePlaces.js';
import { refreshTenantSameAs } from '../../boost/sameAs.js';
import { refreshTenantFaqs } from '../../boost/faqGenerator.js';
import { refreshTenantTrackedQueries } from '../../citation/queryGenerator.js';
import { setTrackerStatus } from '../jobTracker.js';
import logger from '../../logger.js';
import { getPlanLimits } from '../../../config/plans.js';
/* ⚠️ Rakip tavanı ETKİN limitten okunuyor (kademe + paket övergüsü), `createTenant`
   ile aynı kaynak; gerekçe `rakipTavaniniCoz` üstünde. */
import { getWorkspacePlanAccess } from '../../billing/planLimits.js';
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

/**
 * Kurulumun İLK ATIF TARAMASI için ölçüm hakkı ayırır.
 *
 * ⚠️⚠️ NEDEN VAR (08-19 ölçümü). `firstScan` işi kuyruğa `usageReservationId`
 *    OLMADAN giriyordu, yani hiçbir kovadan düşmüyordu. Tek fren `usageGuard
 *    (ONBOARDING)` idi ve o kova SİTE sayıyor: `usageCount` ONBOARDING dalı
 *    yalnız AKTİF tenant + RESERVED rezervasyon sayıyordu, tüketilmiş
 *    `UsageEvent`i saymıyordu ve `deleteTenant` satırı SERT siliyor. Sonuç
 *    ölçüldü: FREE hesap siteyi silip yeniden ekleyerek slotu sınırsız kez
 *    açabiliyor ve her turda ilk tarama 120 sağlayıcı çağrısı yakıyordu
 *    (5 sorgu × 3 tekrar × 8 motor), üstüne rakip başına 40 daha.
 *    `config/plans.js` FREE'yi "ömür boyu 1 tarama" diye satıyor; bu satır o
 *    vaadi UYGULUYOR, yeni bir kısıt getirmiyor.
 * ⚠️ SLOT TARAFI 08-28'DE KAPANDI (`usageService.onboardingKullanimi`: FREE'de
 *    ömür boyu kurulum sayacı). BU KAPI YİNE DE GEREKLİ ve kaldırılmamalı:
 *      · ömür boyu sayaç YALNIZ FREE'de çalışıyor, ücretli pakette site silip
 *        yeniden eklemek meşru ve orada ölçümü frenleyen tek şey bu kova;
 *      · kurulum slotu ile ÖLÇÜM hakkı ayrı kovalar (biri site, diğeri tarama).
 *    İki kapı üst üste duruyor, biri diğerinin yerine geçmiyor.
 *
 * ⚠️ KOVA `MANUAL_SCAN` (yani `manualScans`): ölçümün kendi kovası. FREE'de
 *    ömür boyu 1, `seo-danismanlik`te ayda 2, Yapay Zeka'da 30.
 * ⚠️ ÜRÜN DAVRANIŞI DEĞİŞTİ: hakkı bitmiş bir hesapta İKİNCİ kurulumun ilk
 *    taraması KOŞMAZ (kurulumun kendisi tamamlanır, varlık üretimi ve rakip
 *    keşfi etkilenmez). Bilinçli: alternatifi, ödenmemiş ölçümü sınırsız
 *    vermek.
 * ⚠️ WORKSPACE'SİZ TENANT (operatör/pilot) MUAF: aynı kural işlemcinin plan
 *    kapısında da yazılı (`aiOlcumKapisi`), destek taraması kapanmamalı.
 * ⚠️ TEKRAR GÜVENLİĞİ: onboarding işi `attempts:5`. İkinci denemede bu satır
 *    yeni bir rezervasyon açabilir; FREE'de açamaz (hak zaten tükendi, `null`
 *    döner), ücretli pakette açarsa `enqueueCitationScan` tekilleştirmesi işi
 *    yutar ve o rezervasyonu HEMEN bırakır (`services/queue/index.js`).
 */
export async function ilkTaramaHakkiniAyir({ tenantId, workspaceId }) {
  if (!workspaceId) return { calissin: true, rezervasyonId: null, sebep: null };
  const rezervasyon = await reserveUsage({
    workspaceId,
    tenantId,
    operation: USAGE_OPERATIONS.MANUAL_SCAN,
    reason: `onboarding-first-scan:${tenantId}`,
  });
  if (!rezervasyon) {
    return { calissin: false, rezervasyonId: null, sebep: 'AI görünürlük ölçüm hakkı kalmadı' };
  }
  return { calissin: true, rezervasyonId: rezervasyon.id, sebep: null };
}

/**
 * Kurulumda uygulanacak RAKİP TAVANI.
 *
 * ⚠️⚠️ WORKSPACE'SİZ TENANT = ADMIN/PİLOT = AGENCY (08-28 denetim bulgusu).
 *    Eski satır `getPlanLimits(workspace?.plan || 'FREE')` idi, yani workspace'i
 *    olmayan tenant FREE'ye düşüyor ve tavan 1 oluyordu. Oysa `createTenant` aynı
 *    istekte ADMIN için AGENCY tavanını uygulayıp 3 rakibi KABUL etmiş oluyordu:
 *    operatör 3 rakip giriyor, uç 3'ünü de alıyor, worker 2'sini sessizce
 *    düşürüyordu. Depo genelinde workspace'siz tenant ADMIN/pilot sayılıyor ve
 *    AGENCY tavanı alıyor (`services/billing/planLimits.js` → `getTenantPlanAccess`,
 *    `middleware/planAccess.js` → `assertTenantInjectorAccess`); burası o kuralın
 *    dışında kalmış tek yerdi.
 *
 * ⚠️ ETKİN LİMİT (kademe + satın alınan paketin övergüsü), yalnız kademe DEĞİL:
 *    `createTenant` da `getWorkspacePlanAccess` kullanıyor. Kademeye bakan bir
 *    tavan, paketin 3'e kıstığı yerde 25 kabul ederdi ve rakip başına bir baseline
 *    atıf taraması kuyruğa giriyor (rakip başına ~40 sağlayıcı çağrısı), yani
 *    sapması doğrudan para. Bugün fark üretmiyor (keşif motorunun kendi tavanı 3)
 *    ama iki kapı aynı sayıyı okumazsa fark er geç üretir.
 *
 * ⚠️ Workspace kaydı bulunamazsa FREE (fail-closed): `getTenantPlanAccess` ile
 *    aynı duruş, silinmiş workspace'e AGENCY vermek yetkiyi genişletirdi.
 *
 * @returns {Promise<{limit:number, kaynak:string}>} `kaynak` yalnız log/teşhis için.
 */
export async function rakipTavaniniCoz(workspaceId, { db = prisma } = {}) {
  if (!workspaceId) {
    return { limit: getPlanLimits('AGENCY').competitorsPerSite, kaynak: 'ADMIN' };
  }
  const access = await getWorkspacePlanAccess(workspaceId, { db });
  if (!access) return { limit: getPlanLimits('FREE').competitorsPerSite, kaynak: 'FREE(workspace yok)' };
  return {
    limit: access.limits.competitorsPerSite,
    kaynak: access.packageId ? `${access.plan}/${access.packageId}` : access.plan,
  };
}

/**
 * Rakip listesini tavana kısar ve KAÇ TANESİNİN düştüğünü de söyler.
 *
 * ⚠️ Saf fonksiyon: `processOnboarding` ilk satırda ağa çıktığı için (site
 *    çekimi) hermetik koşulamıyor, karar mantığı bu yüzden dışarı alındı
 *    (aynı gerekçe `ilkTaramaHakkiniAyir` üstünde de yazılı).
 * ⚠️ Tavan sayı değilse ya da negatifse 0: `sayisalKota` ile aynı fail-closed
 *    duruş, `slice(0, undefined)` LİSTENİN TAMAMINI geçiriyordu.
 */
export function rakipleriTavanaKis(rakipler, tavan) {
  const liste = Array.isArray(rakipler) ? rakipler : [];
  const sinir = Number.isFinite(tavan) && tavan > 0 ? Math.floor(tavan) : 0;
  const kalan = liste.slice(0, sinir);
  return { rakipler: kalan, dusen: liste.length - kalan.length, tavan: sinir };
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
    const tavan = await rakipTavaniniCoz(workspaceId);
    const adaylar = selectedRivals.length || job.data.competitorsReviewed
      ? selectedRivals
      : await discoverCompetitors({
          keywords: tenant.industryKeywords,
          location: profile.city || detectLocation(tenant.industryKeywords),
          clientUrl: tenant.url,
        });
    const { rakipler: rivals, dusen } = rakipleriTavanaKis(adaylar, tavan.limit);
    if (dusen > 0) {
      /* ⚠️⚠️ SESSİZ KESME YOK (08-28 denetim bulgusu). Kesme daha önce yalnız bir
         `slice` idi: kullanıcı sihirbazda 3 rakip seçiyor, kurulum "tamamlandı"
         diyor, panelde 1 rakip görünüyordu ve hiçbir yerde sebebi yazmıyordu.
         Controller kendi kesmesini yanıtla bildiriyor (`competitorLimit`); bu
         ikinci kesme worker'da olduğu için tek dürüst kanal log. */
      logger.warn('[onboarding] rakip tavanı uygulandı, fazla rakipler DÜŞTÜ', {
        tenantId: tenant.id,
        workspaceId: workspaceId || null,
        tavan: tavan.limit,
        kaynak: tavan.kaynak,
        gelen: adaylar.length,
        alinan: rivals.length,
        dusen,
        dusenAlanlar: adaylar.slice(rivals.length).map((r) => domainOf(r.url)).filter(Boolean),
      });
    }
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

  /* 5) İlk müşteri atıf taraması onboarding işleminin içinde başlatılır.
        Kota gerekçesi `ilkTaramaHakkiniAyir` üstünde. */
  const ilkTarama = await ilkTaramaHakkiniAyir({ tenantId: tenant.id, workspaceId });
  if (ilkTarama.calissin) {
    await enqueueCitationScan({
      tenantId: tenant.id,
      workspaceId,
      firstScan: true,
      includedInOnboarding: true,
      usageReservationId: ilkTarama.rezervasyonId,
    });
  } else {
    /* ⚠️ FIRLATMIYOR: kurulum başarılı sayılır. Ölçüm hakkının bitmiş olması
       bir arıza değil, plan kararı; `attempts:5` ile beş kez tekrarlamanın
       anlamı yok ve kurulumun geri kalanı (varlık üretimi, sorgu seti, rakip
       satırları) müşteriye zaten teslim edildi. */
    logger.warn('[onboarding] ilk atıf taraması atlandı (ölçüm hakkı yok)', {
      tenantId: tenant.id, workspaceId, sebep: ilkTarama.sebep,
    });
    /* ⚠️⚠️ KULLANICIYA SÖYLENİYOR, YALNIZ LOG'A YAZILMIYOR. İlk sürümde tek
       kayıt `logger.warn` idi ve müşteri şunu görüyordu: site eklendi, kurulum
       "tamamlandı" dedi, ama görünürlük ekranı sonsuza kadar boş. Sebebi
       hiçbir yüzeyde yoktu. Bu, deponun defalarca kapattığı "sessiz eksik"
       sınıfının aynısı: arıza yok, yalnız açıklanmayan bir yokluk var.
       `AnomalyLog` panelin zili ve tenant uyarı bandı tarafından okunuyor,
       yani kullanıcı hem sebebi hem çözümü (hak yenilenmesi ya da yükseltme)
       görüyor.
       ⚠️ BEST-EFFORT: anomali yazılamazsa kurulum yine başarılı sayılır;
          kaydın kendisi teslim edilmiş bir ürünü geri alamaz. */
    try {
      await prisma.anomalyLog.create({
        data: {
          tenantId: tenant.id,
          severity: 'WARNING',
          description: `Site eklendi ama ilk AI görünürlük ölçümü çalıştırılamadı: ${ilkTarama.sebep}. `
            + 'Ölçüm hakkınız yenilendiğinde ya da paketinizi yükselttiğinizde "Yeni Tarama" ile başlatabilirsiniz.',
        },
      });
    } catch { /* anomali kaydı best-effort; kurulumu bozma */ }
  }

  // 6) Semantik içerik-boşluğu skorları (Python mikroservis). Rakipleri gerçek
  //    sayfa metniyle karşılaştırır. Servis/scrape kapalıysa fallback ile devam — onboarding bozulmaz.
  await refreshTenantSemantics(tenant.id);

  if (job.data.usageReservationId) {
    /* ⚠️⚠️ `try` 08-19'DA EKLENDİ. `consumeUsageReservation` KENDİSİ de
       fırlatabiliyor (`serializable()` P2034'ü üç kez deneyip pes ediyor) ve o
       yol yakalanmıyordu: aşağıdaki `ok:false` sözleşmesi yalnız dönüş
       değerini kapsıyor. Fırlatan yolda `attempts:5` devreye giriyor ve TÜM
       kurulum (site çekimi, SSS/sameAs/yorum LLM'leri, sorgu üretimi, rakip
       keşfi, ilk tarama) 4 kez daha koşuyordu; tam olarak 08-17'de kapatılan
       sınıfın yakalanmamış ikizi. Borç zaten `damgalaTuketimHatasi` ile
       damgalanıyor, yani `settlePendingConsumptions` satırı sonradan
       CONSUMED'a çekecek: kaybedilen muhasebe değil, yalnız zaman. */
    let consumed = { ok: false, sebep: 'istisna' };
    try {
      consumed = await consumeUsageReservation(job.data.usageReservationId, { tenantId: tenant.id });
    } catch (err) {
      logger.error('[usage] üretim yapıldı, kullanım YAZILAMADI (istisna, yeniden denenmeyecek)', {
        reservationId: job.data.usageReservationId,
        tenantId: tenant.id,
        is: 'onboarding',
        // Sağlayıcı/DB hatasını yutma: kodu ve mesajı olduğu gibi taşı.
        hataKodu: err?.code || null,
        hata: err?.message || null,
        sonrasi: 'tüketim borcu damgalandı; borç taraması (settlePendingConsumptions) kapatacak',
      });
    }
    if (!consumed.ok && consumed.sebep !== 'istisna') {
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
