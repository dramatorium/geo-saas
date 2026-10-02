/**
 * Routes — /api/v1/billing
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authenticateOnboarding } from '../middleware/auth.js';
import { dashboardLimiter, makbuzLimiter, odemeBaslatmaLimiter } from '../middleware/rateLimiters.js';
import {
  getStatus,
  checkout,
  iyzicoCallback,
  tesekkurDogrula,
  subscriptionWebhook,
  oneTimeCheckout,
  krediOtomatikAyar,
  cancelSubscription,
} from '../controllers/billingController.js';

const router = Router();

// Iyzico webhook public kalır; imza doğrulaması controller/service içinde zorunlu.
router.post('/iyzico/callback', asyncHandler(iyzicoCallback));
router.post('/subscription/webhook', asyncHandler(subscriptionWebhook));

/* ⚠️⚠️ TEŞEKKÜR MAKBUZU DA PUBLIC VE BU SATIRIN YERİ KRİTİK: aşağıdaki
   `router.use(authenticateOnboarding)`den ÖNCE olmak ZORUNDA. Kullanıcı
   iyzico'dan dönüyor ve o sekmede panel oturumu (localStorage'daki JWT)
   olmayabiliyor; kapının arkasına düşerse uç 401 döner, sayfa makbuzu alamaz
   ve dönüşüm sessizce kaybolur. Sessiz kaybın belirtisi yok, o yüzden sırayı
   `test/tesekkur-jetonu.test.js` HTTP seviyesinde kilitliyor.
   ⚠️ Kimlik yerine kapı JETON: tek kullanımlık, 15 dk, sunucu üretimi.
   ⚠️ Çağıran `public/tesekkur.js`; adres orada sabit yazılı, değiştirirsen
      ikisini birlikte değiştir (nöbetçi test iki dosyayı karşılaştırıyor). */
router.post('/tesekkur/dogrula', makbuzLimiter, asyncHandler(tesekkurDogrula));

/* ⚠️⚠️ `authenticate` DEĞİL `authenticateOnboarding`: sihirbazda ödeme adımı
   kayıttan HEMEN sonra geliyor, yani kullanıcı daha e-posta bağlantısına
   tıklamamış oluyor. Sıkı kapıyla checkout 403 dönüyordu ve ekranda tek
   gördüğün şey "E-posta adresinizi doğrulamanız gerekiyor." toast'ıydı —
   08-10'da canlıda ölçüldü. Gerekçenin tamamı middleware/auth.js'te. */
router.use(authenticateOnboarding);

router.get('/status', dashboardLimiter, asyncHandler(getStatus));
/* ⚠️⚠️ KENDİ KOVASI VAR (`odemeBaslatmaLimiter`, 10/dk): bu uç her çağrıda
   iyzico'ya gerçek bir istek atıyor ve KALICI bir `Payment` satırı yazıyor.
   Panelin okuma kovasında (300/dk) durması, tek hesabın dakikada 300 iyzico
   isteği ve 300 satır üretmesine izin veriyordu. Gerekçenin tamamı
   `middleware/rateLimiters.js`te. */
router.post('/checkout', odemeBaslatmaLimiter, asyncHandler(checkout));
/* ⚠️ TEK ÇEKİM AYRI UÇ (banka kartı yolu). Aynı uçta bayrakla ayırmak, iki
   farklı iyzico ürününü tek gövdede karıştırmak olurdu; paket kataloğu,
   tutarın nereden geldiği ve aktif abonelik kontrolü hepsi farklı.
   ⚠️ Callback AYRI DEĞİL: iki ürün de `/iyzico/callback`e dönüyor ve orada
      `Payment.billingType`e göre dallanıyor (bkz. billingController). */
router.post('/one-time/checkout', odemeBaslatmaLimiter, asyncHandler(oneTimeCheckout));
/* ⚠️⚠️ İPTAL, KİMLİK KAPISININ ALTINDA VE JWT ANAHTARLI SINIRLA. Workspace
   jetondan çözülüyor (gövdeden değil): başkasının aboneliğini iptal etmek
   geri alınamaz bir zarar olurdu.
   ⚠️ `dashboardLimiter` JWT anahtarlı, yani bir müşterinin ısrarlı denemesi
      başka müşterileri etkilemiyor. */
router.post('/subscription/cancel', dashboardLimiter, asyncHandler(cancelSubscription));
/* ⚠️⚠️ OTOMATİK EK KREDİ AYARI (2026-10-02). Varsayılan KAPALI; bu uç yalnız
   müşterinin açtığını kaydediyor. Yazma sınırlayıcısında: ayar kalıcı ve
   PARA harcanmasına izin veren bir karar, okuma kovasında durmamalı.
   ⚠️ Rol kapısı YOK, bilerek: izni veren kişi parayı ödeyen kişi ve çalışma
      alanındaki herkes zaten ödeme başlatabiliyor (`/checkout`). Kapıyı buraya
      koymak, ödeme yapabilen ama izin veremeyen bir rol üretirdi. */
router.put('/kredi/otomatik', odemeBaslatmaLimiter, asyncHandler(krediOtomatikAyar));

export default router;
