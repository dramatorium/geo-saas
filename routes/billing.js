/**
 * Routes — /api/v1/billing
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authenticate } from '../middleware/auth.js';
import { dashboardLimiter } from '../middleware/rateLimiters.js';
import { getStatus, checkout, webhook, addTestCredits } from '../controllers/billingController.js';

const router = Router();

// Iyzico webhook public kalır; imza doğrulaması controller/service içinde zorunlu.
router.post('/webhook', asyncHandler(webhook));

router.use(authenticate);

router.get('/status', dashboardLimiter, asyncHandler(getStatus));
router.post('/checkout', dashboardLimiter, asyncHandler(checkout));
router.post('/add-test-credits', asyncHandler(addTestCredits));

export default router;
