/**
 * Routes — /api/v1/insights (JWT korumalı + RBAC)
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authenticate, checkRole, requireTenantAccess } from '../middleware/auth.js';
import { dashboardLimiter } from '../middleware/rateLimiters.js';
import { getInsights } from '../controllers/insightsController.js';

const router = Router();

router.get(
  '/:tenantId',
  authenticate,
  checkRole(['ADMIN', 'CLIENT']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(getInsights)
);

export default router;
