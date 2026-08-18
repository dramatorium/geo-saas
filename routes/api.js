/**
 * Routes Layer — API route definitions
 *
 * Maps Express routes to controller methods and injects the rate-limiting
 * middleware. Async handlers are wrapped with asyncHandler so rejected promises
 * propagate to the global error handler.
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
/* ⚠️ `apiReadLimiter` artık İÇE AKTARILMIYOR: tek kullanıcısı kaldırılan
   `/api/deployments` ucuydu. Sınırlayıcının kendisi duruyor, başka rotalar
   kullanıyor. */
import { apiWriteLimiter as writeLimiter } from '../middleware/rateLimiters.js';
import { auditHandler } from '../controllers/geoController.js';
import { contactHandler } from '../controllers/contactController.js';

const router = Router();

router.get('/health', (req, res) => {
  res.status(200).json({ error: false, status: 'ok', service: 'geo-saas' });
});

router.post('/audit', writeLimiter, asyncHandler(auditHandler));
/* ⚠️⚠️ `/api/boost` ve `/api/deployments` KALDIRILDI (08-18). İkisi de eski
   demo yüzeyiydi ve hiçbir tüketicisi yoktu; `/api/boost` kimliksizdi, her
   istekte `config/mockStore.json`'a senkron ve sınırsız yazıyordu, üstelik
   yanıtında bugüne kadarki tüm `companyName`/`websiteUrl` listesini
   döndürüyordu. Gerekçenin tamamı `controllers/geoController.js` içinde.
   ⚠️ Geri koymak istersen: kimlik kapısı ve kalıcı depolama olmadan koyma. */
// Landing #iletisim formu — oturumsuz, writeLimiter altında (IP başına 20).
router.post('/contact', writeLimiter, asyncHandler(contactHandler));

export default router;
