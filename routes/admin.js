/**
 * Routes — /api/admin (production admin panel, ADMIN only).
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authenticate, checkRole } from '../middleware/auth.js';
import { dashboardLimiter } from '../middleware/rateLimiters.js';
import {
  getAdminOverview,
  updateWorkspacePlan,
  updateWorkspaceBranding,
  getDLQJobs,
  replayDLQ,
  discardDLQ,
  deleteUser,
  getAuditLogs,
} from '../controllers/adminController.js';

const router = Router();

router.use(authenticate);
router.use(checkRole(['ADMIN']));
router.use(dashboardLimiter);

router.get('/overview', asyncHandler(getAdminOverview));
router.patch('/workspaces/:workspaceId/plan', asyncHandler(updateWorkspacePlan));
router.patch('/workspaces/:workspaceId/brand', asyncHandler(updateWorkspaceBranding));
router.delete('/users/:userId', asyncHandler(deleteUser));

// Güvenlik denetim izi (audit trail): login/parola/silme/admin olayları (ADMIN).
router.get('/audit-logs', asyncHandler(getAuditLogs));

// Dead-letter kuyruğu: görüntüleme + replay + atma (ADMIN).
router.get('/dlq', asyncHandler(getDLQJobs));
router.post('/dlq/:jobId/replay', asyncHandler(replayDLQ));
router.delete('/dlq/:jobId', asyncHandler(discardDLQ));

export default router;
