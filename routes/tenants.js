/**
 * Routes — /api/tenants (JWT korumalı + workspace-scoped + kredi-korumalı)
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { createRateLimiter } from '../middleware/rateLimiter.js';
import { onboardingLimiter } from '../middleware/rateLimiters.js';
import { authenticate, requireTenantAccess } from '../middleware/auth.js';
import { creditGuard } from '../middleware/creditGuard.js';
import { CREDIT_COSTS } from '../services/billing/creditService.js';
import {
  createTenant,
  listTenants,
  getTenant,
  triggerScan,
  triggerComparison,
} from '../controllers/tenantController.js';

const router = Router();
const writeLimiter = createRateLimiter({ windowMs: 60_000, max: 30 });

router.use(authenticate);

// Pahalı işlemler kredi-korumalı (creditGuard -> 402). Erişim workspace-scoped.
router.post(
  '/',
  onboardingLimiter,
  creditGuard(CREDIT_COSTS.ONBOARDING, { operation: 'ONBOARDING', reason: 'api:onboarding' }),
  asyncHandler(createTenant)
);
router.get('/', asyncHandler(listTenants));
router.get('/:id', requireTenantAccess((req) => req.params.id), asyncHandler(getTenant));
router.post(
  '/:id/scan',
  writeLimiter,
  requireTenantAccess((req) => req.params.id),
  creditGuard(CREDIT_COSTS.SCAN, {
    operation: 'CITATION_SCAN',
    tenantId: (req) => req.params.id,
    reason: (req) => `api:citation-scan:${req.params.id}`,
  }),
  asyncHandler(triggerScan)
);
router.post(
  '/:id/compare',
  writeLimiter,
  requireTenantAccess((req) => req.params.id),
  creditGuard(CREDIT_COSTS.COMPARISON, {
    operation: 'COMPARISON',
    tenantId: (req) => req.params.id,
    reason: (req) => `api:comparison:${req.params.id}`,
  }),
  asyncHandler(triggerComparison)
);

export default router;
