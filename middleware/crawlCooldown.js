/**
 * Teknik SEO taraması için tenant başına bekleme süresi.
 *
 * ⚠️ NEDEN VAR: "Yeniden tara" 08-14'te CLIENT'e açıldı (öncesinde uç ADMIN-only
 *    olduğu için ödeme yapan her müşteride 403 dönüyordu ve teknik SEO verisini
 *    tazeleyen BAŞKA hiçbir yol yok, haftalık ajan bu taramayı çalıştırmıyor).
 *    Tarama ücretli API kullanmıyor ama müşterinin KENDİ sitesine ≤12 sayfa +
 *    ≤40 link isteği atıyor. Rota limitleyicisi (30/dk) tek başına dakikada
 *    yüzlerce dış isteğe izin verirdi; asıl fren tenant başına bu bekleme.
 * ⚠️ Başarısız tarama satır YAZMAZ (`crawlTenantSite` hata yolunda persist
 *    etmiyor) → hatadan sonra kullanıcı hemen yeniden deneyebilir. Bilinçli.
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
      // competitorId: null → yalnız tenant'ın KENDİ taraması (rakip crawl'ı ayrı uç).
      const last = await db.technicalCrawl.findFirst({
        where: { tenantId, competitorId: null },
        orderBy: { checkedAt: 'desc' },
      });
      const lastAt = last?.checkedAt ? new Date(last.checkedAt).getTime() : 0;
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
