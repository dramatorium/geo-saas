/**
 * Routes — /api/v1/gsc (Google Search Console entegrasyonu)
 *
 * /oauth/callback PUBLIC'tir (Google tarayıcıyı buraya döndürür; auth header
 * yok). Yetki, connect sırasında imzalanan kısa-ömürlü state JWT ile sağlanır.
 * Diğer uçlar authenticated + tenant-erişim korumalı.
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authenticate, requireTenantAccess } from '../middleware/auth.js';
import {
  gscConnect,
  gscCallback,
  gscStatus,
  gscSync,
  gscDisconnect,
} from '../controllers/gscController.js';

const router = Router();
const tenantAccess = requireTenantAccess((req) => req.params.tenantId);

// PUBLIC — Google OAuth redirect hedefi (state JWT ile doğrulanır).
router.get('/oauth/callback', asyncHandler(gscCallback));

// Authenticated + tenant-scoped.
router.use(authenticate);
router.get('/:tenantId/status', tenantAccess, asyncHandler(gscStatus));
router.get('/:tenantId/connect', tenantAccess, asyncHandler(gscConnect));
router.post('/:tenantId/sync', tenantAccess, asyncHandler(gscSync));
router.delete('/:tenantId', tenantAccess, asyncHandler(gscDisconnect));

export default router;
