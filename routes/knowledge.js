/**
 * Vektörel bilgi katmanı uçları (hepsi kiracı kapsamlı).
 *
 *  GET  /api/v1/knowledge/:tenantId/ara?q=
 *  POST /api/v1/knowledge/:tenantId/tazele
 *  POST /api/v1/knowledge/:tenantId/bag-onerileri
 *
 * ⚠️ SIKI `authenticate`: katman markanın iç bilgisini (strateji dahil)
 *    taşıyor. `routes/strategy.js` ile aynı politika.
 *
 * ⚠️⚠️ TAZELEME VE ÖNERİ `checkRole(['ADMIN'])` ARKASINDA: ikisi de gömme
 *    servisini çalıştırıyor (CPU + gecikme) ve öneri üretimi kullanıcının
 *    onay kuyruğuna satır yazıyor. Salt okunur arama herkese açık kalıyor.
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authenticate, requireTenantAccess, checkRole } from '../middleware/auth.js';
import { apiWriteLimiter as writeLimiter, dashboardLimiter } from '../middleware/rateLimiters.js';
import { tazeleHandler, araHandler, bagOnerisiHandler } from '../controllers/knowledgeController.js';

const router = Router();
const tenantAccess = requireTenantAccess((req) => req.params.tenantId);
const yonetici = checkRole(['ADMIN']);

router.use(authenticate);
router.get('/:tenantId/ara', tenantAccess, dashboardLimiter, asyncHandler(araHandler));
router.post('/:tenantId/tazele', tenantAccess, yonetici, writeLimiter, asyncHandler(tazeleHandler));
router.post('/:tenantId/bag-onerileri', tenantAccess, yonetici, writeLimiter, asyncHandler(bagOnerisiHandler));

export default router;
