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
 *
 * ⚠️⚠️ HEPSİ PAKET KAPISINDA (2026-10-02). Gerekçe aşağıda `komutaKapisi`
 *    tanımında; özeti: ekranın panelden kaldırılmış olması bir yetki sınırı
 *    değildi.
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authenticate, checkRole } from '../middleware/auth.js';
import { requirePlanFeature } from '../middleware/planAccess.js';
import { apiWriteLimiter as writeLimiter, dashboardLimiter } from '../middleware/rateLimiters.js';
import {
  ozetHandler, onaylaHandler, reddetHandler, cuzdanOzetiHandler, cuzdanAyarHandler,
  ozOnarimHandler,
  performansHandler,
} from '../controllers/agentsController.js';

const router = Router();

router.use(authenticate);

/* ——— PAKET KAPISI (2026-10-02) ———
 * ⚠️⚠️ BU UÇLAR 2026-10-02'YE KADAR PAKETSİZDİ. Komuta ekranı panelden
 *    kaldırıldı ama uçlar `authenticate` dışında hiçbir kapı taşımıyordu:
 *    yani park KOZMETİKTİ, giriş yapan HER hesap (ücretsiz dahil) otomatik
 *    iş özetini okuyabiliyor, onay/ret verebiliyor ve harcama tavanını
 *    değiştirebiliyordu. Ekranın görünmemesi bir yetki sınırı değildir.
 * ⚠️ KAPI `scheduledScans`: bu ekranın yönettiği şey OTOMATİK işler ve onların
 *    harcaması. Ücretsiz kademede `scheduledScans:false` (`config/plans.js`),
 *    yani orada yönetilecek otomatik iş zaten yok; kapı o gerçeği uyguluyor.
 *    `boostRuns` da düşünüldü ve ELENDİ: onay kuyruğunda yalnız üretim koşusu
 *    yok, tarama ve yayın işleri de var.
 * ⚠️ ADMIN MUAF: `requirePlanFeature` ADMIN'i kademe üstünden geçiriyor
 *    (operatör kendi hesabından kaçak döngü durdurabilmeli).
 * ⚠️ Ekran geri açılırsa bu kapı KALIR; o zaman panel tarafında da düğme
 *    pakete göre gizlenmeli, yoksa kullanıcı 403 alan bir düğme görür. */
const komutaKapisi = requirePlanFeature('scheduledScans');

router.get('/ozet', dashboardLimiter, komutaKapisi, asyncHandler(ozetHandler));

/* ⚠️⚠️ DURDURMAYI AÇMAK ROL İSTEMİYOR, KALDIRMAK İSTİYOR. Kaçak bir döngüyü
   gören ilk kişinin rol beklemesi anlamsız; para o sırada yanıyor. Ama
   durdurmayı kaldırmak harcamayı yeniden serbest bırakan bir karar, o yüzden
   `checkRole(['ADMIN'])` yalnız o dalda uygulanıyor (controller değil, burada
   ayrıştırmak mümkün olmadığı için kapı handler'ın önünde koşullu duruyor). */
router.get('/cuzdan', dashboardLimiter, komutaKapisi, asyncHandler(cuzdanOzetiHandler));
router.get('/performans', dashboardLimiter, komutaKapisi, asyncHandler(performansHandler));
router.put('/cuzdan', writeLimiter, komutaKapisi, (req, res, next) => {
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

router.post('/onaylar/:onayId/onayla', writeLimiter, komutaKapisi, asyncHandler(onaylaHandler));
router.post('/onaylar/:onayId/reddet', writeLimiter, komutaKapisi, asyncHandler(reddetHandler));

export default router;
