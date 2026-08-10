/**
 * Routes — /api/v1/billing
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authenticateOnboarding } from '../middleware/auth.js';
import { dashboardLimiter } from '../middleware/rateLimiters.js';
import {
  getStatus,
  checkout,
  iyzicoCallback,
  subscriptionWebhook,
} from '../controllers/billingController.js';

const router = Router();

// Iyzico webhook public kalır; imza doğrulaması controller/service içinde zorunlu.
router.post('/iyzico/callback', asyncHandler(iyzicoCallback));
router.post('/subscription/webhook', asyncHandler(subscriptionWebhook));

/* ⚠️⚠️ `authenticate` DEĞİL `authenticateOnboarding`: sihirbazda ödeme adımı
   kayıttan HEMEN sonra geliyor, yani kullanıcı daha e-posta bağlantısına
   tıklamamış oluyor. Sıkı kapıyla checkout 403 dönüyordu ve ekranda tek
   gördüğün şey "E-posta adresinizi doğrulamanız gerekiyor." toast'ıydı —
   08-10'da canlıda ölçüldü. Gerekçenin tamamı middleware/auth.js'te. */
router.use(authenticateOnboarding);

router.get('/status', dashboardLimiter, asyncHandler(getStatus));
router.post('/checkout', dashboardLimiter, asyncHandler(checkout));

export default router;
