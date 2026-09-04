/**
 * Komuta merkezi uçları.
 *
 *  GET  /api/v1/agents/ozet                       (authed) — panel tek çağrıda okur
 *  POST /api/v1/agents/onaylar/:onayId/onayla     (authed) — insan kararı
 *  POST /api/v1/agents/onaylar/:onayId/reddet     (authed) — insan kararı
 *
 * ⚠️⚠️ SIKI `authenticate`, `authenticateOnboarding` DEĞİL. Onay kararı, dış
 *    dünyaya çıkan bir işi YETKİLENDİRİYOR; e-postasını henüz doğrulamamış bir
 *    hesabın müşterinin sitesine yayın yetkisi vermesi kabul edilemez. Aynı
 *    politika `routes/support.js` ve `routes/gsc.js` için de geçerli.
 *
 * ⚠️ KARAR UÇLARI YAZMA SINIRLAYICISINDA. Onay/ret bir tıklamayla tetikleniyor
 *    ve tetiklediği iş PARA harcıyor; okuma sınırlayıcısı burada yetersizdi.
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authenticate } from '../middleware/auth.js';
import { apiWriteLimiter as writeLimiter, dashboardLimiter } from '../middleware/rateLimiters.js';
import { ozetHandler, onaylaHandler, reddetHandler } from '../controllers/agentsController.js';

const router = Router();

router.use(authenticate);
router.get('/ozet', dashboardLimiter, asyncHandler(ozetHandler));
router.post('/onaylar/:onayId/onayla', writeLimiter, asyncHandler(onaylaHandler));
router.post('/onaylar/:onayId/reddet', writeLimiter, asyncHandler(reddetHandler));

export default router;
