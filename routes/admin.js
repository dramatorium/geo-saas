/**
 * Routes — /api/admin (production admin panel, ADMIN only).
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authenticate, checkRole } from '../middleware/auth.js';
import { dashboardLimiter } from '../middleware/rateLimiters.js';
import {
  adjustWorkspaceCredits,
  getAdminOverview,
  updateWorkspacePlan,
} from '../controllers/adminController.js';

const router = Router();

router.use(authenticate);
router.use(checkRole(['ADMIN']));
router.use(dashboardLimiter);

router.get('/overview', asyncHandler(getAdminOverview));
router.post('/workspaces/:workspaceId/credits', asyncHandler(adjustWorkspaceCredits));
router.patch('/workspaces/:workspaceId/plan', asyncHandler(updateWorkspacePlan));

export default router;
