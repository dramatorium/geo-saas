/**
 * Routes — /api/dashboard (JWT korumalı + RBAC + hız sınırı)
 *
 * ADMIN: tüm tenant'ları görür (overview).
 * CLIENT: yalnız kendi tenantId verisine erişir.
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authenticate, checkRole, requireTenantAccess } from '../middleware/auth.js';
import { dashboardLimiter } from '../middleware/rateLimiters.js';
import { overview, tenantDashboard, operations, getPortfolio, getNotifications, markNotificationsRead } from '../controllers/dashboardController.js';

const router = Router();

router.use(authenticate);
router.use(dashboardLimiter);

// Genel bakış: tüm tenant'lar -> yalnız ADMIN.
router.get('/overview', checkRole(['ADMIN']), asyncHandler(overview));

// Son işlemler (iş takibi) — ADMIN tümü, CLIENT kendi workspace'i.
router.get('/operations', checkRole(['ADMIN', 'CLIENT']), asyncHandler(operations));

// Ajans portföy panosu (#6) — workspace'in tüm tenant'ları skor/trend/uyarı ile.
router.get('/portfolio', checkRole(['ADMIN', 'CLIENT']), asyncHandler(getPortfolio));

// Topbar bildirim zili — workspace tenant'larının çözülmemiş uyarıları (AnomalyLog).
router.get('/notifications', checkRole(['ADMIN', 'CLIENT']), asyncHandler(getNotifications));
router.post('/notifications/read', checkRole(['ADMIN', 'CLIENT']), asyncHandler(markNotificationsRead));

// Tek tenant: ADMIN ya da sahibi CLIENT.
router.get(
  '/tenants/:id',
  checkRole(['ADMIN', 'CLIENT']),
  requireTenantAccess((req) => req.params.id),
  asyncHandler(tenantDashboard)
);

export default router;
