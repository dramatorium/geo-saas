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
import { authenticate, checkRole } from '../middleware/auth.js';
import { apiWriteLimiter as writeLimiter, dashboardLimiter } from '../middleware/rateLimiters.js';
import {
  ozetHandler, onaylaHandler, reddetHandler, cuzdanOzetiHandler, cuzdanAyarHandler,
  ozOnarimHandler,
  performansHandler,
} from '../controllers/agentsController.js';

const router = Router();

router.use(authenticate);
router.get('/ozet', dashboardLimiter, asyncHandler(ozetHandler));

/* ⚠️⚠️ DURDURMAYI AÇMAK ROL İSTEMİYOR, KALDIRMAK İSTİYOR. Kaçak bir döngüyü
   gören ilk kişinin rol beklemesi anlamsız; para o sırada yanıyor. Ama
   durdurmayı kaldırmak harcamayı yeniden serbest bırakan bir karar, o yüzden
   `checkRole(['ADMIN'])` yalnız o dalda uygulanıyor (controller değil, burada
   ayrıştırmak mümkün olmadığı için kapı handler'ın önünde koşullu duruyor). */
router.get('/cuzdan', dashboardLimiter, asyncHandler(cuzdanOzetiHandler));
router.get('/performans', dashboardLimiter, asyncHandler(performansHandler));
router.put('/cuzdan', writeLimiter, (req, res, next) => {
  const g = req.body && typeof req.body === 'object' ? req.body : {};
  const serbestBirakiyor = g.durduruldu === false
    || g.gunlukTavanMikroUsd !== undefined
    || g.aylikTavanMikroUsd !== undefined
    || g.bilinmeyenMaliyet !== undefined;
  if (!serbestBirakiyor) return next();
  return checkRole(['ADMIN'])(req, res, next);
}, asyncHandler(cuzdanAyarHandler));

/* ⚠️ ADMIN: tarama onay kuyruğuna satır yazıyor ve kuyruk ortak. */
router.post('/oz-onarim/tara', writeLimiter, checkRole(['ADMIN']), asyncHandler(ozOnarimHandler));

router.post('/onaylar/:onayId/onayla', writeLimiter, asyncHandler(onaylaHandler));
router.post('/onaylar/:onayId/reddet', writeLimiter, asyncHandler(reddetHandler));

export default router;
