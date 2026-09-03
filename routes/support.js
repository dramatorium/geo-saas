/**
 * Panel içi destek/iletişim formu.
 *
 *  GET  /api/v1/support/konular  (authed) — konu listesi (tek kaynak sunucuda)
 *  POST /api/v1/support          (authed) — destek mesajı gönder
 *
 * ⚠️⚠️ LANDING FORMUNDAN (`POST /api/contact`) AYRI, ve ayrılığın sebebi
 *    hukuki: orada anonim ziyaretçinin verisi AÇIK RIZA ile işleniyor ve uç
 *    `consent` alanını zorunlu tutuyor; burada ad/e-posta zaten hesapta ve
 *    SÖZLEŞMENİN İFASI sebebine dayanıyor. Gerekçenin tamamı
 *    `controllers/supportController.js` başında.
 *
 * ⚠️ SIKI `authenticate`, `authenticateOnboarding` DEĞİL. Bu bir yazma ucu ve
 *    dışarıya e-posta gönderiyor; doğrulanmamış e-postayla açılmamalı. Aynı
 *    politika `routes/gsc.js` içindeki connect/sync/delete için de geçerli.
 *    ⚠️ Bedeli bilinçli: e-postasını henüz doğrulamamış kullanıcı panel
 *       formunu kullanamıyor. O kullanıcı zaten `info@okamihub.com` adresine
 *       yazabilir ve form altındaki not bunu söylüyor.
 *
 * ⚠️ `tenantWriteLimiter` DEĞİL `dashboardLimiter` DEĞİL: bu uç posta
 *    gönderiyor, yani kötüye kullanımı bize para ve itibar maliyeti olan bir
 *    kaynağı tüketiyor. Landing ucuyla aynı yazma sınırlayıcısı kullanılıyor.
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authenticate } from '../middleware/auth.js';
import { apiWriteLimiter as writeLimiter } from '../middleware/rateLimiters.js';
import { supportGonder, supportKonulari } from '../controllers/supportController.js';

const router = Router();

router.use(authenticate);
router.get('/konular', asyncHandler(supportKonulari));
router.post('/', writeLimiter, asyncHandler(supportGonder));

export default router;
