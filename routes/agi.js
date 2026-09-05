/**
 * AGI veri köprüsü uçları.
 *
 *  GET /api/v1/rag-feed/:tenantId  (KAMUYA AÇIK, salt okunur)
 *
 * ⚠️ Kamuya açıklığın gerekçesi `controllers/agiController.js` başında.
 * ⚠️ Yalnız GET: bu köprü dışarıya OKUTUYOR, dışarıdan YAZDIRMIYOR.
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { edgeLimiter } from '../middleware/rateLimiters.js';
import { ragFeedHandler } from '../controllers/agiController.js';

const router = Router();
router.get('/rag-feed/:tenantId', edgeLimiter, asyncHandler(ragFeedHandler));
export default router;
