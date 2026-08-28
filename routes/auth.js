/**
 * Routes — /api/auth
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authenticate, authenticateOnboarding, checkRole } from '../middleware/auth.js';
import { authLimiter, googleDonusLimiter } from '../middleware/rateLimiters.js';
import {
  login,
  register,
  verifyEmail,
  resendVerification,
  forgotPassword,
  resetPassword,
  createUser,
  refresh,
  logout,
  logoutAll,
  deleteOwnAccount,
  getMe,
  updateMe,
  updateMyWorkspaceBrand,
  changePassword,
  setup2fa,
  enable2fa,
  disable2fa,
  createWorkspaceInvite,
  acceptWorkspaceInvite,
} from '../controllers/authController.js';
import { inferSiteProfile } from '../controllers/tenantController.js';
import { googleStart, googleCallback, googleExchange, googleIkiAsamali } from '../controllers/googleAuthController.js';

const router = Router();

router.post('/register', authLimiter, asyncHandler(register));
router.post('/verify-email', authLimiter, asyncHandler(verifyEmail));
router.post('/resend-verification', authLimiter, asyncHandler(resendVerification));
router.post('/forgot-password', authLimiter, asyncHandler(forgotPassword));
router.post('/reset-password', authLimiter, asyncHandler(resetPassword));
router.post('/login', authLimiter, asyncHandler(login));

/* ——— GOOGLE İLE KAYDOL/GİRİŞ (08-19) ———
   Üçü de PUBLIC ve hız sınırı altında: giriş açan her yol gibi kaba kuvvete
   ve maliyet suistimaline açık.
   ⚠️⚠️ `/callback` KİMLİK İSTEYEMEZ: Google tarayıcıyı buraya yönlendiriyor ve
      kullanıcının henüz oturumu YOK. Yetkiyi taşıyan şey `state` JWT'si
      (`purpose:'google-login'`); GSC callback'iyle aynı desen.
   ⚠️ `/exchange` POST ve gövdesiz: yetkiyi `HttpOnly` çerezdeki tek kullanımlık
      bilet taşıyor. GET olsaydı tarayıcı ön-yüklemesi ya da bağlantı tarayan
      bir güvenlik yazılımı bileti yakardı (`tesekkurJetonu`nun aynı gerekçeyle
      POST'a bağlanmış olması gibi). */
router.get('/google', authLimiter, asyncHandler(googleStart));
/* ⚠️ DÖNÜŞ AYAKLARI AYRI KOVADA (`googleDonusLimiter`): bir Google girişi üç
   istek harcıyor, parolayla giriş bir. Aynı kovadayken ortak IP'nin (ofis NAT,
   mobil CGNAT) arkasındaki üçüncü kullanıcı, Google'da onayı verdikten SONRA
   429'a çarpıyordu. Gerekçenin tamamı `middleware/rateLimiters.js`te. */
router.get('/google/callback', googleDonusLimiter, asyncHandler(googleCallback));
router.post('/google/exchange', googleDonusLimiter, asyncHandler(googleExchange));
/* ⚠️ İkinci adım `authLimiter`da (10/dk), dönüş kovasında DEĞİL: bu uç kod
   DENEMESİ kabul ediyor, yani kaba kuvvete açık tek Google ucu. Dönüş ayakları
   kod denemiyor, o yüzden onların gevşek kovası buraya uymaz. */
router.post('/google/2fa', authLimiter, asyncHandler(googleIkiAsamali));
// Public: kayıt formunda web sitesinden sektör/işletme çıkarımı (auth'suz, authLimiter'lı, graceful).
router.post('/infer-site', authLimiter, asyncHandler(inferSiteProfile));
// Access token yenileme (refresh token ile; public — JWT istemez, authLimiter'lı).
router.post('/refresh', authLimiter, asyncHandler(refresh));
// Oturum kapatma: bu cihaz (logout) / tüm cihazlar (logout-all). JWT gerekli.
/* ⚠️⚠️ `logout` GEVŞEK KAPIDA (08-28 düzeltmesi). Sıkı `authenticate` altındaydı
   ve e-postasını doğrulamamış kullanıcıda 403 dönüyordu; panel yanıtı hiç
   okumadığı için çıkış SESSİZCE başarısız oluyordu: tarayıcı deposu
   temizleniyor ve ekranda çıkış yapılmış görünüyor, ama sunucudaki refresh
   token (varsayılan 30 gün) iptal EDİLMİYOR ve tek başına yeni access token
   üretebiliyor. Kayıt otomatik giriş yaptırdığı için bu popülasyon küçük değil.
   ⚠️ Gerekçe `middleware/auth.js`teki politikanın KENDİ ölçütü: sıkı kapı
      "hesabın KONTROLÜNÜ DEĞİŞTİREN" işlemler için. Çıkış erişimi AZALTIYOR;
      `DELETE /api/auth/me` 08-18'de tam bu gerekçeyle gevşetilmişti.
   ⚠️ `logout-all` SIKI KALDI: `middleware/auth.js`teki sıkı listede ADIYLA
      yazılı, yani kayıtlı bir karar. Aynı ölçüt onu da gevşetmeyi haklı
      çıkarır gibi duruyor; bilerek dokunulmadı, karar kullanıcının. */
router.post('/logout', authenticateOnboarding, asyncHandler(logout));
router.post('/logout-all', authenticate, asyncHandler(logoutAll));
// Profil: kendi bilgisini getir + parola değiştir (re-auth gövdede). JWT gerekli.
/* ⚠️ GEVŞEK (08-14): panel açılışta kimliği buradan alıyor. Sıkı kalsaydı taze
   kullanıcının topbar'ında ad, plan ve baş harfler hiç görünmezdi. Yanıt zaten
   `emailVerifiedAt` taşıyor, yani arayüz doğrulanmamış durumu görebiliyor.
   ⚠️ ALTTAKİLER SIKI KALIYOR ve öyle kalmalı: parola değiştirme, 2FA, davet,
      tüm oturumları kapatma. Hesabın kontrolünü değiştiren her işlem
      doğrulanmış e-posta ister.
   ⚠️⚠️ HESAP SİLME 08-18'DE BU CÜMLEDEN ÇIKARILDI (kullanıcı kararı). Gerekçe
      aşağıda, `DELETE /me` satırının başında; özeti: kuralın dayanağı
      ("doğrulanmamış adres başkasının olabilir") silmede TERS yönde çalışıyor
      ve o ucu koruyan şey zaten doğrulama değil PAROLA. */
router.get('/me', authenticateOnboarding, asyncHandler(getMe));
router.patch('/me', authenticate, asyncHandler(updateMe));
router.patch('/workspace/brand', authenticate, asyncHandler(updateMyWorkspaceBrand));
/* ⚠️⚠️ PAROLA İSTEYEN KİMLİKLİ UÇLARDA DA HIZ SINIRI (08-17 hata düzeltmesi).
   `authLimiter` yalnız PUBLIC uçlarda vardı (register, login, forgot/reset,
   refresh, accept-invite). Oysa `change-password`, `2fa/disable` ve `DELETE /me`
   gövdede PAROLA alıyor ve ayırt edilebilir 401 dönüyor: erişim jetonu ele
   geçmiş bir hesapta parola sürekli denenebiliyordu ve İKİ savunma katmanının
   İKİSİ DE bunu görmüyordu (ne limitleyici ne denetim kaydı, dolayısıyla
   `AUTH_FAIL_ACTIONS` sayımına da girmiyordu).
   `authController`ın kendi notu hesap kilidini "IP-bazlı authLimiter'a EK
   katman" diye tanımlıyor; bu uçlarda ikisi de yoktu ve tek doğal fren bcrypt
   maliyetiydi (~4 deneme/sn).
   ⚠️ `2fa/setup` ve `2fa/enable` de aynı kovaya alındı: ikisi de 2FA kurulum
      akışının parçası ve kaba kuvvetle denenmelerinin meşru bir sebebi yok. */
router.post('/change-password', authenticate, authLimiter, asyncHandler(changePassword));
// 2FA / TOTP (#4): kurulum (QR) → etkinleştir (kod doğrula + yedek kodlar) → devre dışı (parola).
router.post('/2fa/setup', authenticate, authLimiter, asyncHandler(setup2fa));
router.post('/2fa/enable', authenticate, authLimiter, asyncHandler(enable2fa));
router.post('/2fa/disable', authenticate, authLimiter, asyncHandler(disable2fa));
// Workspace daveti: oluştur (JWT, kendi workspace'i) + kabul et (public, kayıt akışı).
/* ⚠️ `authLimiter` (08-28): bu uç POSTA GÖNDERİYOR ve tek kullanımlık jeton
   üretiyor, yani kısıtsız bırakılırsa hem posta bombardımanı hem jeton çöplüğü
   üretir. 08-17'de "parola isteyen kimlikli uçlara da limitleyici" turunda
   atlanmıştı; o turun ölçütü ("kimlikli olması tek başına yetmiyor") buraya da
   uyuyor. */
router.post('/invite', authenticate, authLimiter, asyncHandler(createWorkspaceInvite));
router.post('/accept-invite', authLimiter, asyncHandler(acceptWorkspaceInvite));
// Kendi hesabını sil (self-servis, KVKK). Parola re-auth gövdede.
/* ⚠️⚠️ HESAP SİLME E-POSTA DOĞRULAMASI İSTEMİYOR (08-18, kullanıcı kararı).
   Bu uç sıkı `authenticate` altındaydı, yani e-postasını doğrulamamış bir
   kullanıcı KENDİ hesabını silemiyordu: hesabı açmış ama doğrulama
   bağlantısına tıklamamış herkes kendi verisiyle kilitli kalıyordu.

   ⚠️ POLİTİKANIN GEREKÇESİ BURADA GEÇERSİZ. Sıkı taraf kuralı "doğrulanmamış
      adres BAŞKASININ adresi olabilir" (bkz. middleware/auth.js). Silmede o
      risk ters yönde çalışıyor: doğrulanmamış hesap kendi kendine kaydolmuş
      bir hesaptır ve İÇİNDE YALNIZ KENDİ verisi vardır. Üstelik başkasının
      adresiyle açılmış doğrulanmamış bir hesabın silinebilmesi, o adresin
      GERÇEK SAHİBİNİ serbest bırakıyor (adres dolu olduğu için kayıt olamıyordu).

   ⚠️⚠️ ASIL KAPI PAROLA, DOĞRULAMA DEĞİL. `deleteOwnAccount` gövdede mevcut
      parolayı `bcrypt.compare` ile doğruluyor ve yanlışsa 401 veriyor. Yani
      silebilen tek kişi parolayı bilen kişi. Ayrıca son ADMIN silinemiyor ve
      paylaşılan workspace'te yalnız kullanıcı satırı gidiyor, başkasının
      verisi durmaya devam ediyor.

   ⚠️ KVKK tarafı da bunu destekliyor: silme hakkını alakasız bir adıma
      bağlamak doğru değil.

   ⚠️ `authLimiter` AYNEN DURUYOR: uç gövdede parola alıyor ve ayırt edilebilir
      401 dönüyor, yani kaba kuvvete açık bir yüzey (gerekçesi yukarıdaki
      blokta). Kapıyı gevşetmek sınırı gevşetmek DEĞİL. */
router.delete('/me', authenticateOnboarding, authLimiter, asyncHandler(deleteOwnAccount));
// Yeni kullanıcı oluşturma yalnız ADMIN.
router.post('/users', authenticate, checkRole(['ADMIN']), asyncHandler(createUser));

export default router;
