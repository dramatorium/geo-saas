/**
 * Routes Layer — API route definitions
 *
 * Maps Express routes to controller methods and injects the rate-limiting
 * middleware. Async handlers are wrapped with asyncHandler so rejected promises
 * propagate to the global error handler.
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authenticate, checkRole } from '../middleware/auth.js';
import {
  apiWriteLimiter as writeLimiter,
  apiReadLimiter as readLimiter,
} from '../middleware/rateLimiters.js';
import {
  auditHandler,
  boostHandler,
  deploymentsHandler,
} from '../controllers/geoController.js';
import { contactHandler } from '../controllers/contactController.js';

const router = Router();

router.get('/health', (req, res) => {
  res.status(200).json({ error: false, status: 'ok', service: 'geo-saas' });
});

router.post('/audit', writeLimiter, asyncHandler(auditHandler));
router.post('/boost', writeLimiter, asyncHandler(boostHandler));
/* ⚠️⚠️ ADMIN KAPISI EKLENDİ (08-18 güvenlik denetimi, veri sızıntısı).
   Bu uç KİMLİKSİZDİ ve `boostEngine.listDeployments()` → `activeDeployments`
   dizisinin TAMAMINI döndürüyordu: bugüne kadar public boost/tarama formuna
   girilmiş HER `companyName`, `websiteUrl`, `clientId` ve zaman damgası.
   Yani aday müşteri listemiz herkese açıktı. Süzgeç de yoktu, workspace
   kapsamı da; liste global.
   ⚠️ Kapı neden ADMIN, neden `authenticate` değil: uç zaten workspace'e göre
      süzmüyor, yani sıradan bir müşteriye vermek de BAŞKALARININ verisini
      vermek olurdu. Yüzey global olduğu sürece kapısı da global olmalı.
   ⚠️ Panelde ve testlerde tüketicisi YOK (arandı); panelin kullandığı
      `/api/v1/studio/:tenantId/deployments/...` bambaşka bir uç. */
router.get('/deployments', readLimiter, authenticate, checkRole(['ADMIN']), asyncHandler(deploymentsHandler));
// Landing #iletisim formu — oturumsuz, writeLimiter altında (IP başına 20).
router.post('/contact', writeLimiter, asyncHandler(contactHandler));

export default router;
