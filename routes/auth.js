/**
 * Routes — /api/auth
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authenticate, checkRole } from '../middleware/auth.js';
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
  changePassword,
} from '../controllers/authController.js';

const router = Router();

router.post('/register', authLimiter, asyncHandler(register));
router.post('/verify-email', authLimiter, asyncHandler(verifyEmail));
router.post('/resend-verification', authLimiter, asyncHandler(resendVerification));
router.post('/forgot-password', authLimiter, asyncHandler(forgotPassword));
router.post('/reset-password', authLimiter, asyncHandler(resetPassword));
router.post('/login', asyncHandler(login));
// Access token yenileme (refresh token ile; public — JWT istemez, authLimiter'lı).
router.post('/refresh', authLimiter, asyncHandler(refresh));
// Oturum kapatma: bu cihaz (logout) / tüm cihazlar (logout-all). JWT gerekli.
router.post('/logout', authenticate, asyncHandler(logout));
router.post('/logout-all', authenticate, asyncHandler(logoutAll));
// Profil: kendi bilgisini getir + parola değiştir (re-auth gövdede). JWT gerekli.
router.get('/me', authenticate, asyncHandler(getMe));
router.post('/change-password', authenticate, asyncHandler(changePassword));
// Kendi hesabını sil (self-servis, KVKK). Parola re-auth gövdede.
router.delete('/me', authenticate, asyncHandler(deleteOwnAccount));
// Yeni kullanıcı oluşturma yalnız ADMIN.
router.post('/users', authenticate, checkRole(['ADMIN']), asyncHandler(createUser));

export default router;
