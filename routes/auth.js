/**
 * Routes — /api/auth
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authenticate, authenticateOnboarding, checkRole } from '../middleware/auth.js';
import { authLimiter } from '../middleware/rateLimiters.js';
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

const router = Router();

router.post('/register', authLimiter, asyncHandler(register));
router.post('/verify-email', authLimiter, asyncHandler(verifyEmail));
router.post('/resend-verification', authLimiter, asyncHandler(resendVerification));
router.post('/forgot-password', authLimiter, asyncHandler(forgotPassword));
router.post('/reset-password', authLimiter, asyncHandler(resetPassword));
router.post('/login', authLimiter, asyncHandler(login));
// Public: kayıt formunda web sitesinden sektör/işletme çıkarımı (auth'suz, authLimiter'lı, graceful).
router.post('/infer-site', authLimiter, asyncHandler(inferSiteProfile));
// Access token yenileme (refresh token ile; public — JWT istemez, authLimiter'lı).
router.post('/refresh', authLimiter, asyncHandler(refresh));
// Oturum kapatma: bu cihaz (logout) / tüm cihazlar (logout-all). JWT gerekli.
router.post('/logout', authenticate, asyncHandler(logout));
router.post('/logout-all', authenticate, asyncHandler(logoutAll));
// Profil: kendi bilgisini getir + parola değiştir (re-auth gövdede). JWT gerekli.
/* ⚠️ GEVŞEK (08-14): panel açılışta kimliği buradan alıyor. Sıkı kalsaydı taze
   kullanıcının topbar'ında ad, plan ve baş harfler hiç görünmezdi. Yanıt zaten
   `emailVerifiedAt` taşıyor, yani arayüz doğrulanmamış durumu görebiliyor.
   ⚠️ ALTTAKİLER SIKI KALIYOR ve öyle kalmalı: parola değiştirme, 2FA, davet,
      hesap silme, tüm oturumları kapatma. Hesabın kontrolünü değiştiren her
      işlem doğrulanmış e-posta ister. */
router.get('/me', authenticateOnboarding, asyncHandler(getMe));
router.patch('/me', authenticate, asyncHandler(updateMe));
router.patch('/workspace/brand', authenticate, asyncHandler(updateMyWorkspaceBrand));
router.post('/change-password', authenticate, asyncHandler(changePassword));
// 2FA / TOTP (#4): kurulum (QR) → etkinleştir (kod doğrula + yedek kodlar) → devre dışı (parola).
router.post('/2fa/setup', authenticate, asyncHandler(setup2fa));
router.post('/2fa/enable', authenticate, asyncHandler(enable2fa));
router.post('/2fa/disable', authenticate, asyncHandler(disable2fa));
// Workspace daveti: oluştur (JWT, kendi workspace'i) + kabul et (public, kayıt akışı).
router.post('/invite', authenticate, asyncHandler(createWorkspaceInvite));
router.post('/accept-invite', authLimiter, asyncHandler(acceptWorkspaceInvite));
// Kendi hesabını sil (self-servis, KVKK). Parola re-auth gövdede.
router.delete('/me', authenticate, asyncHandler(deleteOwnAccount));
// Yeni kullanıcı oluşturma yalnız ADMIN.
router.post('/users', authenticate, checkRole(['ADMIN']), asyncHandler(createUser));

export default router;
