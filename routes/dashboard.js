/**
 * Routes — /api/dashboard (JWT korumalı + RBAC + hız sınırı)
 *
 * ADMIN: tüm tenant'ları görür (overview).
 * CLIENT: yalnız kendi tenantId verisine erişir.
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authenticateOnboarding, checkRole, requireTenantAccess } from '../middleware/auth.js';
import { dashboardLimiter } from '../middleware/rateLimiters.js';
import { overview, tenantDashboard, operations, getPortfolio, getNotifications, markNotificationsRead } from '../controllers/dashboardController.js';

const router = Router();

/* ⚠️⚠️ `authenticate` DEĞİL `authenticateOnboarding` (08-14 kullanıcı kararı).
   Panel, e-postası HENÜZ doğrulanmamış kullanıcıya da açık. Gerekçe: akış zaten
   kayıt→ödeme→site→tarama boyunca doğrulama istemiyordu; yalnız SONUCU görmeyi
   engelliyordu. Kullanıcı para harcayıp sitesini kurup taramasını başlattıktan
   sonra bomboş bir panel ve "Önce e-postanı doğrula" duvarıyla karşılaşıyordu.
   ⚠️ Doğrulama KAYBOLMADI: panelde kalıcı kırmızı şerit uyarıyor ve hesap
      güvenliği işlemleri (parola değiştirme, 2FA, hesap silme, davet, admin)
      HÂLÂ sıkı `authenticate` altında. */
router.use(authenticateOnboarding);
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
