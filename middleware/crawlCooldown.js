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
 * ⚠️ Yarış penceresi kapanmadı, DARALDI: damga yazılana kadar (birkaç ms)
 *    aynı anda gelen istekler hâlâ geçebilir. Tam tekilleştirme taramayı kuyruğa
 *    almayı gerektirir (uç şu an istek içinde senkron koşuyor); yapılmadı.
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
      const elapsedMs = Date.now() - lastAt;
      const windowMs = minutes * 60 * 1000;
      if (lastAt && elapsedMs < windowMs) {
        const kalanDk = Math.max(1, Math.ceil((windowMs - elapsedMs) / 60000));
        res.setHeader('Retry-After', String(Math.ceil((windowMs - elapsedMs) / 1000)));
        return next(new AppError(
          `Teknik tarama en fazla ${minutes} dakikada bir çalıştırılabilir. ${kalanDk} dakika sonra tekrar deneyin.`,
          429,
          { code: 'CRAWL_COOLDOWN', retryAfterMinutes: kalanDk },
        ));
      }
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

export default { requireCrawlCooldown, CRAWL_COOLDOWN_MINUTES };
