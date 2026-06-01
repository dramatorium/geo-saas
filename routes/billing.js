/**
 * Routes — /api/v1/billing (JWT korumalı)
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authenticate } from '../middleware/auth.js';
import { dashboardLimiter } from '../middleware/rateLimiters.js';
import { getStatus, addTestCredits } from '../controllers/billingController.js';

const router = Router();

router.use(authenticate);

router.get('/status', dashboardLimiter, asyncHandler(getStatus));
router.post('/add-test-credits', asyncHandler(addTestCredits));

export default router;
