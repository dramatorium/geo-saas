/**
 * Routes — /api/v1/insights (JWT korumalı + RBAC)
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authenticate, checkRole, requireTenantAccess } from '../middleware/auth.js';
import { dashboardLimiter } from '../middleware/rateLimiters.js';
import {
  approveContentDraftHandler,
  generateContentDrafts,
  getAiTraffic,
  getContentDrafts,
  getInsights,
  getPilot,
  sendPilot,
  updateActionProgress,
} from '../controllers/insightsController.js';

const router = Router();

router.get(
  '/:tenantId',
  authenticate,
  checkRole(['ADMIN', 'CLIENT']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(getInsights)
);

// Pilot / Growth raporu (önce/sonra + ilk 7 gün hedefleri + koçluk direktifi).
router.get(
  '/:tenantId/pilot',
  authenticate,
  checkRole(['ADMIN', 'CLIENT']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(getPilot)
);

// AI-kaynaklı trafik atfı (ChatGPT/Perplexity/Gemini… → ziyaret).
router.get(
  '/:tenantId/ai-traffic',
  authenticate,
  checkRole(['ADMIN', 'CLIENT']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(getAiTraffic)
);

// Pilot raporunu hemen e-postala (ADMIN).
router.post(
  '/:tenantId/pilot/email',
  authenticate,
  checkRole(['ADMIN']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(sendPilot)
);

router.get(
  '/:tenantId/content-drafts',
  authenticate,
  checkRole(['ADMIN', 'CLIENT']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(getContentDrafts)
);

router.post(
  '/:tenantId/content-drafts/generate',
  authenticate,
  checkRole(['ADMIN', 'CLIENT']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(generateContentDrafts)
);

router.patch(
  '/:tenantId/content-drafts/:draftId/approve',
  authenticate,
  checkRole(['ADMIN', 'CLIENT']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(approveContentDraftHandler)
);

router.patch(
  '/:tenantId/actions/:actionKey',
  authenticate,
  checkRole(['ADMIN', 'CLIENT']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(updateActionProgress)
);

export default router;
