/**
 * Routes — /api/v1/health
 *
 *  GET /live  → PUBLIC liveness (süreç ayakta mı; iç bilgi sızdırmaz)
 *  GET /deep  → KORUMALI operasyon health (X-Health-Token veya ADMIN JWT)
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { healthAuth } from '../middleware/healthAuth.js';
import { deepHealth, liveness } from '../controllers/healthController.js';

const router = Router();

router.get('/live', liveness);
router.get('/deep', healthAuth, asyncHandler(deepHealth));

export default router;
