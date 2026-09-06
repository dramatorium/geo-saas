/**
 * Kod değişikliği uçları (müşterinin sayfasındaki değişikliklerin defteri).
 *
 *  GET  /api/v1/kod-degisikligi/:tenantId/ozet
 *  GET  /api/v1/kod-degisikligi/:tenantId/gorunum                 (panel çizimi)
 *  GET  /api/v1/kod-degisikligi/:tenantId/sayfa?sayfa=...
 *  POST /api/v1/kod-degisikligi/:tenantId
 *  POST /api/v1/kod-degisikligi/:tenantId/oner/ic-baglanti          (öneri üretir)
 *  POST /api/v1/kod-degisikligi/:tenantId/oner/betik-erteleme       (öneri üretir, kademe 2)
 *  POST /api/v1/kod-degisikligi/:tenantId/dogrula                   (canlı ölçüm)
 *  POST /api/v1/kod-degisikligi/:tenantId/onayla
 *  POST /api/v1/kod-degisikligi/:tenantId/reddet
 *  POST /api/v1/kod-degisikligi/:tenantId/uygula                 (toplu, yalnız kademe 0)
 *  POST /api/v1/kod-degisikligi/:tenantId/:degisiklikId/uygula   (tek, her kademe)
 *  GET  /api/v1/kod-degisikligi/:tenantId/:degisiklikId/geri-alma-plani
 *  POST /api/v1/kod-degisikligi/:tenantId/:degisiklikId/geri-al
 *
 * ⚠️⚠️ SIKI `authenticate`, `authenticateOnboarding` DEĞİL. Buradaki bir onay
 *    müşterinin CANLI sayfasını değiştiren bir işi yetkilendiriyor;
 *    e-postasını henüz doğrulamamış bir hesabın böyle bir yetkisi olamaz.
 *    Aynı politika `routes/agents.js` ve `routes/support.js` için de geçerli.
 *
 * ⚠️⚠️ HER UÇ `requireTenantAccess` ALTINDA. Kapsam servis katmanında da
 *    zorunlu; ikisi birbirinin yedeği değil, ikisi de gerekli.
 *
 * ⚠️ KARAR UÇLARI YAZMA SINIRLAYICISINDA: onay/uygula/geri-al tek tıklamayla
 *    tetikleniyor ve tetiklediği şey müşterinin sayfasına dokunuyor.
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authenticate, requireTenantAccess } from '../middleware/auth.js';
import { apiWriteLimiter as writeLimiter, dashboardLimiter } from '../middleware/rateLimiters.js';
import {
  ozetHandler,
  sayfaHandler,
  yazHandler,
  onaylaHandler,
  reddetHandler,
  uygulaHandler,
  tekUygulaHandler,
  geriAlmaPlaniHandler,
  geriAlHandler,
  icBaglantiOnerHandler,
  betikErtelemeOnerHandler,
  canliDogrulaHandler,
  gorunumHandler,
} from '../controllers/kodDegisikligiController.js';

const router = Router();

router.use(authenticate);
/* ⚠️ Kapsam kapısı dosya seviyesinde: yeni bir uç eklerken kapıyı yazmayı
   unutmak, bu yüzeyde başka bir kiracının sayfasına dokunmak demek olurdu. */
router.use('/:tenantId', requireTenantAccess((req) => req.params.tenantId));

router.get('/:tenantId/ozet', dashboardLimiter, asyncHandler(ozetHandler));
router.get('/:tenantId/gorunum', dashboardLimiter, asyncHandler(gorunumHandler));
router.get('/:tenantId/sayfa', dashboardLimiter, asyncHandler(sayfaHandler));
router.get('/:tenantId/:degisiklikId/geri-alma-plani', dashboardLimiter, asyncHandler(geriAlmaPlaniHandler));

router.post('/:tenantId', writeLimiter, asyncHandler(yazHandler));
/* ⚠️ ÖNERİ ÜRETİMİ: müşterinin sitesinden sayfa çekiyor, o yüzden yazma
   sınırlayıcısında. Yol `/oner/...` altında ve `:degisiklikId` deseninden
   ÖNCE tanımlı olmak zorunda, yoksa "oner" bir değişiklik kimliği sanılır. */
router.post('/:tenantId/oner/ic-baglanti', writeLimiter, asyncHandler(icBaglantiOnerHandler));
router.post('/:tenantId/oner/betik-erteleme', writeLimiter, asyncHandler(betikErtelemeOnerHandler));
/* ⚠️ `/dogrula` da `:degisiklikId` deseninden ÖNCE: yoksa "dogrula" bir
   değişiklik kimliği sanılır. */
router.post('/:tenantId/dogrula', writeLimiter, asyncHandler(canliDogrulaHandler));
router.post('/:tenantId/onayla', writeLimiter, asyncHandler(onaylaHandler));
router.post('/:tenantId/reddet', writeLimiter, asyncHandler(reddetHandler));
router.post('/:tenantId/uygula', writeLimiter, asyncHandler(uygulaHandler));
/* ⚠️ TEK TEK uygulama ayrı adres: toplu uç yalnız kademe 0'ı kabul ediyor ve
   "tek eleman gelirse kuralı yumuşat" davranışı aynı adresi bazen kademe 2'yi
   kabul eder hâle getirirdi. Kapılar ikisinde de aynı. */
router.post('/:tenantId/:degisiklikId/uygula', writeLimiter, asyncHandler(tekUygulaHandler));
router.post('/:tenantId/:degisiklikId/geri-al', writeLimiter, asyncHandler(geriAlHandler));

export default router;
