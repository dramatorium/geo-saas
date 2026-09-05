/**
 * Skill kütüphanesi uçları.
 *
 *  GET  /api/v1/skills                 (arama + katalog özeti)
 *  GET  /api/v1/skills/:ad             (sözleşme + örnekler)
 *  POST /api/v1/skills/:ad/calistir    (PARA harcayabilir)
 *
 * ⚠️⚠️ ÇALIŞTIRMA `checkRole(['ADMIN'])` ARKASINDA: bazı skill'ler LLM çağrısı
 *    ve ücretli SERP kotası harcıyor, bazıları veritabanına yazıyor.
 *
 * ⚠️ Liste ve detay salt okunur; kimlik doğrulaması yine de var, çünkü
 *    hangi yeteneklerin hazır olduğu ticari bilgi.
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authenticate, checkRole } from '../middleware/auth.js';
import { apiWriteLimiter as writeLimiter, dashboardLimiter } from '../middleware/rateLimiters.js';
import { listeHandler, detayHandler, calistirHandler } from '../controllers/skillsController.js';

const router = Router();

router.use(authenticate);
router.get('/', dashboardLimiter, asyncHandler(listeHandler));
router.get('/:ad', dashboardLimiter, asyncHandler(detayHandler));
router.post('/:ad/calistir', checkRole(['ADMIN']), writeLimiter, asyncHandler(calistirHandler));

export default router;
