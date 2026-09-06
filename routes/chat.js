/**
 * Sohbet uçları.
 *
 *  GET  /api/v1/chat/konular   (authed) — neyi ölçtüğümüzün kapalı listesi
 *  POST /api/v1/chat/soru      (authed) — soruyu ölçülmüş veriye bağlar
 *
 * ⚠️⚠️ SIKI `authenticate`, `authenticateOnboarding` DEĞİL. Cevaplar hesabın
 *    bekleyen onaylarını, harcamasını ve bağlantı durumunu taşıyor; bunlar
 *    e-postasını henüz doğrulamamış bir oturuma verilmez. Aynı politika
 *    `routes/agents.js` ve `routes/gsc.js` için de geçerli.
 *
 * ⚠️⚠️ SORU UCU YAZMA SINIRLAYICISINDA, OKUMA SINIRLAYICISINDA DEĞİL. Uç
 *    veritabanına yazmıyor ama tek soru altıdan fazla okuma tetikliyor ve
 *    ileride bir model eşleyici takılırsa her soru PARA harcayacak. Sınırı
 *    sonradan sıkmak, sıkı başlayıp gevşetmekten zordur: gevşek bir uç canlıda
 *    alışkanlık hâline gelir.
 *
 * ⚠️ KONU LİSTESİ okuma sınırlayıcısında: ekran her açılışta bir kez çağırıyor
 *    ve içeriği sabit bir sözlük, hesaba özel değil.
 *
 * ⚠️ ROL KAPISI YOK, bilerek: kullanıcı yalnız KENDİ hesabının ölçümlerini
 *    okuyor (kapsam `req.user.workspaceId`) ve hiçbir şey başlatmıyor.
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authenticate } from '../middleware/auth.js';
import { apiWriteLimiter as writeLimiter, dashboardLimiter } from '../middleware/rateLimiters.js';
import { soruHandler, konularHandler } from '../controllers/chatController.js';

const router = Router();

router.use(authenticate);
router.get('/konular', dashboardLimiter, asyncHandler(konularHandler));
router.post('/soru', writeLimiter, asyncHandler(soruHandler));

export default router;
