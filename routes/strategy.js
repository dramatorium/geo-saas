/**
 * Strateji hafızası uçları (hepsi kiracı kapsamlı).
 *
 *  GET  /api/v1/strategy/:tenantId/graf
 *  POST /api/v1/strategy/:tenantId/belge
 *  POST /api/v1/strategy/:tenantId/belge/:belgeId/kilit
 *  POST /api/v1/strategy/:tenantId/bag
 *  POST /api/v1/strategy/:tenantId/bag/:bagId/karar
 *
 * ⚠️ SIKI `authenticate`: strateji hafızası markanın kararlarını tutuyor ve
 *    üretim onu okuyacak; doğrulanmamış e-postalı bir hesabın oraya yazması
 *    kabul edilemez. Aynı politika `routes/support.js` ve `routes/gsc.js`te.
 *
 * ⚠️ Yazma uçları `apiWriteLimiter`da. Okuma `dashboardLimiter`da: panel
 *    grafiği ekran açılışında çekiyor.
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authenticate, requireTenantAccess } from '../middleware/auth.js';
import { apiWriteLimiter as writeLimiter, dashboardLimiter } from '../middleware/rateLimiters.js';
import {
  grafHandler, belgeHandler, kilitHandler, bagHandler, bagKararHandler,
} from '../controllers/strategyController.js';

const router = Router();
const tenantAccess = requireTenantAccess((req) => req.params.tenantId);

router.use(authenticate);
router.get('/:tenantId/graf', tenantAccess, dashboardLimiter, asyncHandler(grafHandler));
router.post('/:tenantId/belge', tenantAccess, writeLimiter, asyncHandler(belgeHandler));
router.post('/:tenantId/belge/:belgeId/kilit', tenantAccess, writeLimiter, asyncHandler(kilitHandler));
router.post('/:tenantId/bag', tenantAccess, writeLimiter, asyncHandler(bagHandler));
router.post('/:tenantId/bag/:bagId/karar', tenantAccess, writeLimiter, asyncHandler(bagKararHandler));

export default router;
