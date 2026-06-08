/**
 * Routes — /api/v1/billing
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authenticate } from '../middleware/auth.js';
import { dashboardLimiter } from '../middleware/rateLimiters.js';
import {
  getStatus,
  checkout,
  iyzicoCallback,
  subscriptionWebhook,
  webhook,
  addTestCredits,
} from '../controllers/billingController.js';

const router = Router();

// Iyzico webhook public kalır; imza doğrulaması controller/service içinde zorunlu.
router.post('/iyzico/callback', asyncHandler(iyzicoCallback));
router.post('/webhook', asyncHandler(webhook));
router.post('/subscription/webhook', asyncHandler(subscriptionWebhook));

router.use(authenticate);

router.get('/status', dashboardLimiter, asyncHandler(getStatus));
router.post('/checkout', dashboardLimiter, asyncHandler(checkout));
router.post('/add-test-credits', asyncHandler(addTestCredits));

export default router;
