/**
 * Routes — /api/v1/health
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { deepHealth } from '../controllers/healthController.js';

const router = Router();

router.get('/deep', asyncHandler(deepHealth));

export default router;
