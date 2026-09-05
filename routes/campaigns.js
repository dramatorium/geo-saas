/**
 * UGC ve influencer kampanya uçları (hepsi kiracı kapsamlı).
 *
 * ⚠️⚠️ HİÇBİR UÇ DIŞ DÜNYAYA GÖNDERİM YAPMIYOR: ücretli video sağlayıcısı
 *    seçilmedi, influencer erişimi/sözleşmesi/ödemesi kullanıcının kendi
 *    kanallarından yürüyor.
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authenticate, requireTenantAccess, checkRole } from '../middleware/auth.js';
import { apiWriteLimiter as writeLimiter, dashboardLimiter } from '../middleware/rateLimiters.js';
import {
  ugcOzetHandler, ugcAcHandler, ugcDurumHandler, ugcUretHandler,
  kampanyaOzetHandler, kampanyaAcHandler, creatorEkleHandler, kampanyaDurumHandler,
} from '../controllers/campaignController.js';

const router = Router();
const tenantAccess = requireTenantAccess((req) => req.params.tenantId);
const yazabilir = checkRole(['ADMIN', 'CLIENT']);

router.use(authenticate);

router.get('/:tenantId/ugc', tenantAccess, dashboardLimiter, asyncHandler(ugcOzetHandler));
router.post('/:tenantId/ugc', tenantAccess, yazabilir, writeLimiter, asyncHandler(ugcAcHandler));
router.post('/:tenantId/ugc/:istekId/durum', tenantAccess, yazabilir, writeLimiter, asyncHandler(ugcDurumHandler));
/* ⚠️ Üretim yalnız ONAYLI istekte; kapı servis katmanında. */
router.post('/:tenantId/ugc/:istekId/uret', tenantAccess, yazabilir, writeLimiter, asyncHandler(ugcUretHandler));

router.get('/:tenantId/influencer', tenantAccess, dashboardLimiter, asyncHandler(kampanyaOzetHandler));
router.post('/:tenantId/influencer', tenantAccess, yazabilir, writeLimiter, asyncHandler(kampanyaAcHandler));
router.post('/:tenantId/influencer/:kampanyaId/creator', tenantAccess, yazabilir, writeLimiter, asyncHandler(creatorEkleHandler));
router.post('/:tenantId/influencer/:kampanyaId/durum', tenantAccess, yazabilir, writeLimiter, asyncHandler(kampanyaDurumHandler));

export default router;
