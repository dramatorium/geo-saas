/**
 * Teknik SEO taraması için tenant başına bekleme süresi.
 *
 * ⚠️ NEDEN VAR: "Yeniden tara" 08-14'te CLIENT'e açıldı (öncesinde uç ADMIN-only
 *    olduğu için ödeme yapan her müşteride 403 dönüyordu ve teknik SEO verisini
 *    tazeleyen BAŞKA hiçbir yol yok, haftalık ajan bu taramayı çalıştırmıyor).
 *    Tarama ücretli API kullanmıyor ama müşterinin KENDİ sitesine ≤12 sayfa +
 *    ≤40 link isteği atıyor. Rota limitleyicisi (30/dk) tek başına dakikada
 *    yüzlerce dış isteğe izin verirdi; asıl fren tenant başına bu bekleme.
 *
 * ⚠️⚠️ BEKLEME ARTIK TARAMANIN SONUCUNDAN BAĞIMSIZ (08-14 ikinci tur bulgusu).
 *    Eskiden yalnız `TechnicalCrawl` satırına bakıyordu ve o satır tarama
 *    BİTİNCE yazılıyor:
 *      (a) hata yolunda satır hiç yazılmadığı için bekleme HİÇ kurulmuyordu,
 *      (b) ilk tarama sürerken (saniyeler) gelen istekler de kapıdan geçiyordu,
 *          yani 30/dk limitleyicisiyle dakikada ~1500 dış istek mümkündü.
 *    `crawlTenantSite` artık taramaya BAŞLARKEN `Tenant.technicalCrawlAttemptAt`
 *    damgasını yazıyor; kapı iki kaynağın DAHA YENİSİNE bakıyor (damga + son
 *    yazılmış tarama), böylece damgadan önceki eski taramalar da sayılıyor.
 * ⚠️⚠️ YARIŞ PENCERESİ KAPANDI (08-14 üçüncü tur): kapı artık "oku, karar ver"
 *    değil "ATOMİK TALEP ET". Damgayı `updateMany` ile koşullu yazıyoruz ve
 *    yalnız `count === 1` dönen istek geçiyor; aynı milisaniyede gelen ikinci
 *    istek 0 alıp 429'a düşüyor (rezervasyon geçişlerindeki `count === 1`
 *    kalıbının aynısı). Öncesinde iki istek de damga yazılmadan okuduğu için
 *    ikisi de tarıyordu.
 * ⚠️ Talep, tarama BAŞLAMADAN yazılıyor; bu kapı zincirin SON halkası
 *    (`routes/insights.js` → tenantWriteLimiter → requireCrawlCooldown →
 *    handler), yani talebi alıp sonra başka bir kapıya takılıp beklemeyi boşa
 *    harcama durumu yok. Yeni bir middleware eklersen ONDAN SONRA gelmeli.
 * ⚠️ Kuyruğa alma HÂLÂ YAPILMADI: uç taramayı istek içinde senkron koşuyor
 *    (≤12 sayfa, saniyeler). Kuyruğa taşımak yanıtı 202 + iş kimliğine çevirir,
 *    yani panel sözleşmesini değiştirir; ayrı iş olarak duruyor.
 * ⚠️ ADMIN muaf: destek sırasında operatörün arka arkaya tarama koşturması gerekir.
 */

import prisma from '../services/db/prisma.js';
import { AppError } from './errorHandler.js';

export const CRAWL_COOLDOWN_MINUTES = 10;

export function requireCrawlCooldown({ minutes = CRAWL_COOLDOWN_MINUTES, db = prisma } = {}) {
  return async function crawlCooldown(req, res, next) {
    try {
      if (req.user?.role === 'ADMIN') return next();
      const tenantId = req.params?.tenantId;
      if (!tenantId) return next();
      const [tenant, last] = await Promise.all([
        db.tenant.findUnique({
          where: { id: tenantId },
          select: { id: true, technicalCrawlAttemptAt: true },
        }),
        // competitorId: null → yalnız tenant'ın KENDİ taraması (rakip crawl'ı ayrı uç).
        db.technicalCrawl.findFirst({
          where: { tenantId, competitorId: null },
          orderBy: { checkedAt: 'desc' },
        }),
      ]);
      const zamanlar = [tenant?.technicalCrawlAttemptAt, last?.checkedAt]
        .map((value) => (value ? new Date(value).getTime() : 0))
        .filter((value) => Number.isFinite(value) && value > 0);
      const lastAt = zamanlar.length ? Math.max(...zamanlar) : 0;
      const windowMs = minutes * 60 * 1000;
      const simdi = Date.now();
      const reddet = (kalanMs) => {
        const kalanDk = Math.max(1, Math.ceil(kalanMs / 60000));
        res.setHeader('Retry-After', String(Math.max(1, Math.ceil(kalanMs / 1000))));
        return next(new AppError(
          `Teknik tarama en fazla ${minutes} dakikada bir çalıştırılabilir. ${kalanDk} dakika sonra tekrar deneyin.`,
          429,
          { code: 'CRAWL_COOLDOWN', retryAfterMinutes: kalanDk },
        ));
      };
      if (lastAt && simdi - lastAt < windowMs) return reddet(windowMs - (simdi - lastAt));
      // Tenant kaydı yoksa karar bu kapının işi değil; handler 404 versin.
      if (!tenant) return next();

      /* ATOMİK TALEP: damgayı koşullu yaz. İki dal ayrı çünkü `null` (hiç
         taranmamış) ile "eski damga" tek `where` ile ifade edilemiyor (OR'suz
         kalması bilinçli: sahte Prisma'da OR yok ve bu kapı testte koşuyor).
         Aynı anda gelen ikinci istek her iki dalda da 0 alır. */
      const cutoff = new Date(simdi - windowMs);
      const damga = new Date(simdi);
      let talep = await db.tenant.updateMany({
        where: { id: tenantId, technicalCrawlAttemptAt: { lt: cutoff } },
        data: { technicalCrawlAttemptAt: damga },
      });
      if (!talep?.count) {
        talep = await db.tenant.updateMany({
          where: { id: tenantId, technicalCrawlAttemptAt: null },
          data: { technicalCrawlAttemptAt: damga },
        });
      }
      if (!talep?.count) {
        // Talebi başkası aldı (aynı milisaniye) ya da damga arada tazelendi.
        const guncel = await db.tenant.findUnique({
          where: { id: tenantId },
          select: { technicalCrawlAttemptAt: true },
        });
        const damgaMs = guncel?.technicalCrawlAttemptAt
          ? new Date(guncel.technicalCrawlAttemptAt).getTime()
          : simdi;
        return reddet(Math.max(1000, windowMs - (Date.now() - damgaMs)));
      }
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

export default { requireCrawlCooldown, CRAWL_COOLDOWN_MINUTES };
