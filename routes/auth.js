/**
 * Routes — /api/auth
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authenticate, checkRole } from '../middleware/auth.js';
import { login, createUser } from '../controllers/authController.js';

const router = Router();

router.post('/login', asyncHandler(login));
// Yeni kullanıcı oluşturma yalnız ADMIN.
router.post('/users', authenticate, checkRole(['ADMIN']), asyncHandler(createUser));

export default router;
