/**
 * SEO Crawl Processor: teknik SEO taramasının KUYRUK yolu.
 *
 * ⚠️⚠️ NEDEN VAR (08-14, AI ölçümü turu): "SEO Danışmanlığı" paketi haftalık
 *    otomatik tarama satıyor ama AI ölçümü satmıyor; o pakette haftalık nöbet
 *    artık atıf taraması yerine BU işi kuyruğa alıyor. `crawlTenantSite` bugüne
 *    kadar yalnız HTTP ucundan, istek içinde senkron koşuyordu.
 *
 * MALİYET: ücretli API YOK. Müşterinin KENDİ sitesine ≤12 sayfa GET + ≤40 HEAD
 * (tavanlar `services/seo/technicalCrawl.js`). Bu yüzden kota/rezervasyon yok;
 * fren üç katmanlı: kuyruk tekilleştirmesi (gün bazında), aşağıdaki tazelik
 * kontrolü ve nöbetin haftalık ritmi.
 *
 * ⚠️ PLAN KAPISI BURADA (çağıranda değil): yeni bir çağıran (ikinci cron, DLQ
 *    tekrarı, elle kuyruğa basma) atlayamasın. Kapı `scheduledScans`e bakıyor,
 *    `aiVisibility`ye DEĞİL: teknik tarama SEO paketinin SATIN ALDIĞI ölçüm,
 *    AI paketinin de hakkı. Kapanan tek hâl, otonom döngüsü olmayan plan (FREE).
 * ⚠️ FIRLATMIYOR: plan kararı hata değil ve iş tekrar denenmemeli
 *    (`services/queue/jobSkip.js` sözleşmesi: `{skipped, skipKod}`).
 */

import prisma from '../../db/prisma.js';
import { crawlTenantSite } from '../../seo/technicalCrawl.js';
import { getWorkspacePlanAccess } from '../../billing/planLimits.js';
import { ATLAMA_KODLARI } from '../jobSkip.js';
import logger from '../../logger.js';

/* Bu kadar saat içinde yazılmış bir tarama varsa iş ATLANIR. 20 saat: haftalık
   nöbet 7 günde bir koşuyor, pencere yalnız "az önce zaten tarandı" hâlini
   (müşterinin elle tetiklediği tarama, cron'un aynı gün ikinci tetiklemesi)
   yakalamak için var. Müşterinin sitesine aynı gün ikinci kez yüklenmeyelim. */
export const TAZELIK_SAAT = 20;

/** Plan kapısı (REZERVASYON YOK): otonom döngüsü olmayan planda tarama koşmaz. */
export async function seoTaramaKapisi(tenantId, { db = prisma } = {}) {
  const tenant = await db.tenant.findUnique({
    where: { id: tenantId },
    select: { id: true, workspaceId: true },
  });
  if (!tenant) return { izinli: false, sebep: 'tenant bulunamadı', kod: ATLAMA_KODLARI.BILINMEYEN };
  // Workspace'siz tenant = operatör/pilot (ADMIN-onboard): plan da kota da yok.
  if (!tenant.workspaceId) return { izinli: true, sebep: null, kod: null };

  const access = await getWorkspacePlanAccess(tenant.workspaceId, { db });
  if (!access) return { izinli: false, sebep: 'workspace bulunamadı', kod: ATLAMA_KODLARI.PLAN };
  if (access.limits?.scheduledScans !== true) {
    return { izinli: false, sebep: 'plan otomatik teknik SEO taramasını kapsamıyor', kod: ATLAMA_KODLARI.PLAN };
  }
  return { izinli: true, sebep: null, kod: null };
}

/**
 * @param {object} job BullMQ işi ({ tenantId, workspaceId, source }).
 * @param {{crawlFn?:Function, db?:object, now?:Function, tazelikSaat?:number}} [deps]
 *        `crawlFn` test seam'i; plan kapısı BİLEREK enjekte edilemiyor.
 */
export async function processSeoCrawl(job, {
  crawlFn = crawlTenantSite,
  db = prisma,
  now = () => Date.now(),
  tazelikSaat = TAZELIK_SAAT,
} = {}) {
  const { tenantId } = job?.data || {};
  if (!tenantId) throw new Error('seo-crawl: "tenantId" gerekli.');

  const kapi = await seoTaramaKapisi(tenantId, { db });
  if (!kapi.izinli) {
    logger.info('[seo-crawl] tarama atlandı (plan)', { tenantId, sebep: kapi.sebep });
    return { tenantId, skipped: kapi.sebep, skipKod: kapi.kod || ATLAMA_KODLARI.PLAN };
  }

  /* Tazelik: bu iş tekrar denenirse (attempts:2) ya da müşteri az önce elle
     taradıysa siteye ikinci kez yüklenme. `crawlTenantSite` idempotent DEĞİL
     (her koşu yeni bir TechnicalCrawl satırı yazıyor), bu kontrol onu güvenli
     hâle getiren şey. */
  const cutoff = new Date(now() - tazelikSaat * 60 * 60 * 1000);
  const taze = await db.technicalCrawl.findFirst({
    where: { tenantId, competitorId: null, checkedAt: { gte: cutoff } },
    orderBy: { checkedAt: 'desc' },
  });
  if (taze) {
    logger.info('[seo-crawl] taze tarama var, atlandı', { tenantId, checkedAt: taze.checkedAt });
    return { tenantId, skipped: `son ${tazelikSaat} saatte tarama zaten yapıldı`, skipKod: ATLAMA_KODLARI.TEKRAR };
  }

  /* ⚠️ `damgaYaz:false`: `Tenant.technicalCrawlAttemptAt` damgası MÜŞTERİ
     kaynaklı yükün freni (`middleware/crawlCooldown.js`). Otonom tarama onu
     tüketirse müşteri hiçbir şey yapmadan "10 dakika sonra tekrar deneyin"
     yer. Aynı ayrım ADMIN taraması için de yapılmıştı. */
  const sonuc = await crawlFn(tenantId, { damgaYaz: false });
  if (sonuc?.skipped) {
    /* `no_url` / `no_tenant` / `error`: HATA DEĞİL, iş tekrar denenmemeli.
       `crawlTenantSite` bu hâllerde satır YAZMIYOR, yani panelde "0 kırık link"
       yalanı da oluşmuyor. */
    logger.warn('[seo-crawl] tarama sonuç üretmedi', { tenantId, reason: sonuc.reason, error: sonuc.error || null });
    return { tenantId, skipped: `teknik tarama sonuç üretmedi (${sonuc.reason})`, skipKod: ATLAMA_KODLARI.BILINMEYEN };
  }

  logger.info('[seo-crawl] teknik tarama tamamlandı', {
    tenantId,
    checkId: sonuc.checkId,
    broken: sonuc.brokenLinks?.length ?? null,
    redirects: sonuc.redirectChains?.length ?? null,
    duplicates: sonuc.duplicates?.length ?? null,
    pages: sonuc.pagesCrawled ?? null,
  });
  return {
    tenantId,
    checkId: sonuc.checkId,
    brokenCount: sonuc.brokenLinks?.length ?? 0,
    redirectCount: sonuc.redirectChains?.length ?? 0,
    duplicateCount: sonuc.duplicates?.length ?? 0,
    pagesCrawled: sonuc.pagesCrawled ?? 0,
  };
}

export default { processSeoCrawl, seoTaramaKapisi, TAZELIK_SAAT };
