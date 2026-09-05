/**
 * AGI veri köprüsü uçları.
 *
 *  GET /api/v1/rag-feed/:tenantId       (KAMUYA AÇIK, salt okunur, rıza kapılı)
 *  GET /api/v1/agi/:tenantId/onizleme   (KİMLİK DOĞRULAMALI, rıza kapısı YOK)
 *
 * ⚠️ Kamuya açıklığın gerekçesi `controllers/agiController.js` başında.
 * ⚠️ Yalnız GET: bu köprü dışarıya OKUTUYOR, dışarıdan YAZDIRMIYOR.
 *
 * ⚠️⚠️ ÖNİZLEME NEDEN RIZA KAPISIZ: rıza kapısının koruduğu soru "bu bilgiyi
 *    HERKESE açalım mı"ydı; müşterinin KENDİ verisini kendi hesabından okuması
 *    o soruyla ilgisiz. Kapıyı oraya da koymak, müşterinin yayınlamadan önce ne
 *    yayınlanacağını görememesi, yani rıza kararını bilgisiz vermesi demekti.
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { edgeLimiter, dashboardLimiter } from '../middleware/rateLimiters.js';
import { authenticate, requireTenantAccess } from '../middleware/auth.js';
import { ragFeedHandler, agiOnizlemeHandler } from '../controllers/agiController.js';

const router = Router();

router.get('/rag-feed/:tenantId', edgeLimiter, asyncHandler(ragFeedHandler));

router.get(
  '/agi/:tenantId/onizleme',
  authenticate,
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(agiOnizlemeHandler)
);

export default router;
