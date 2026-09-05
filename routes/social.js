/**
 * Sosyal gönderi taslağı uçları (hepsi kiracı kapsamlı).
 *
 *  GET  /api/v1/social/:tenantId
 *  POST /api/v1/social/:tenantId/taslak
 *  POST /api/v1/social/:tenantId/:gonderiId/denetle
 *  POST /api/v1/social/:tenantId/:gonderiId/durum
 *
 * ⚠️⚠️ YAYIN UCU YOK. Bu ürün hiçbir sosyal gönderiyi kendi yayınlamıyor;
 *    `durum` ucu yalnız taslağın durumunu değiştiriyor ve `ELLE_YAYINLANDI`
 *    kullanıcının beyanını kaydediyor.
 *
 * ⚠️ SIKI `authenticate`: taslaklar markanın sesiyle konuşuyor.
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authenticate, requireTenantAccess, checkRole } from '../middleware/auth.js';
import { apiWriteLimiter as writeLimiter, dashboardLimiter } from '../middleware/rateLimiters.js';
import { ozetHandler, taslakHandler, denetleHandler, durumHandler } from '../controllers/socialController.js';

const router = Router();
const tenantAccess = requireTenantAccess((req) => req.params.tenantId);
const yazabilir = checkRole(['ADMIN', 'CLIENT']);

router.use(authenticate);
router.get('/:tenantId', tenantAccess, dashboardLimiter, asyncHandler(ozetHandler));
router.post('/:tenantId/taslak', tenantAccess, yazabilir, writeLimiter, asyncHandler(taslakHandler));
router.post('/:tenantId/:gonderiId/denetle', tenantAccess, yazabilir, writeLimiter, asyncHandler(denetleHandler));
router.post('/:tenantId/:gonderiId/durum', tenantAccess, yazabilir, writeLimiter, asyncHandler(durumHandler));

export default router;
