/**
 * Routes — /api/edge (Cloudflare Worker köprüsü, yüksek limit + x-edge-secret)
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { edgeLimiter } from '../middleware/rateLimiters.js';
import { edgeAssetsHandler, edgeLlmsTxtHandler } from '../controllers/edgeController.js';

const router = Router();

router.get('/assets/:tenantId', edgeLimiter, asyncHandler(edgeAssetsHandler));
router.get('/llms-txt/:tenantId', edgeLimiter, asyncHandler(edgeLlmsTxtHandler));

export default router;
