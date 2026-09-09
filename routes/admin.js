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
  banUser,
  unbanUser,
  getBannedIps,
  deleteBannedIp,
  getAuditLogs,
  getTeshis,
  getSlo,
  getKapasite,
  getDbSagligi,
  getOlcumAciklamasi,
  getBekleyenFaturalar,
  faturaKesildiIsaretle,
  faturaBasarisizIsaretle,
} from '../controllers/adminController.js';

const router = Router();

router.use(authenticate);
router.use(checkRole(['ADMIN']));
router.use(dashboardLimiter);

router.get('/overview', asyncHandler(getAdminOverview));
router.patch('/workspaces/:workspaceId/plan', asyncHandler(updateWorkspacePlan));
router.patch('/workspaces/:workspaceId/brand', asyncHandler(updateWorkspaceBranding));
router.delete('/users/:userId', asyncHandler(deleteUser));

/* ⚠️ YASAK SİLMENİN ALTERNATİFİ, SIRALAMA BİLEREK BÖYLE: operatör bu üç satırı
   yan yana görsün ve geri alınabilir olanı (askı) seçebilsin. Dosyanın başındaki
   `authenticate` + `checkRole(['ADMIN'])` ikisini de kapsıyor. */
router.post('/users/:userId/ban', asyncHandler(banUser));
router.post('/users/:userId/unban', asyncHandler(unbanUser));

/* ⚠️ Ağ (IP) yasakları: hesap askısı bunları KENDİLİĞİNDEN koyuyor, bu iki uç
   görmek ve YANLIŞ konanı kaldırmak için. Elle IP ekleme ucu bilerek yok;
   yasak her zaman bir hesap kararının sonucu olsun. */
router.get('/banned-ips', asyncHandler(getBannedIps));
router.delete('/banned-ips/:id', asyncHandler(deleteBannedIp));

// Güvenlik denetim izi (audit trail): login/parola/silme/admin olayları (ADMIN).
router.get('/audit-logs', asyncHandler(getAuditLogs));

/* ⚠️ TEŞHİS: operatörün "neyin bozulduğunu SQL yazmadan gör" yüzeyi.
   Dosya geneline `authenticate` + `checkRole(['ADMIN'])` uygulanıyor. */
router.get('/teshis', asyncHandler(getTeshis));
router.get('/teshis/olcum/:metricId', asyncHandler(getOlcumAciklamasi));
router.get('/slo', asyncHandler(getSlo));
router.get('/kapasite', asyncHandler(getKapasite));
router.get('/db-sagligi', asyncHandler(getDbSagligi));

/* ⚠️⚠️ FATURA UÇLARI BU DOSYADA, BİLEREK. Liste TÜM workspace'lerin faturasız
   ödemelerini ve içinde müşterilerin VKN/TCKN'sini, adresini taşıyor. Buradaki
   `router.use(authenticate)` + `checkRole(['ADMIN'])` dosyanın tamamına
   uygulandığı için kapıyı tek tek yazmayı unutma ihtimali yok; aynı uçları
   `routes/billing.js`e koysaydık orası müşteri yüzeyi ve kapı gevşek. */
router.get('/invoices/pending', asyncHandler(getBekleyenFaturalar));
router.post('/invoices/:invoiceId/issued', asyncHandler(faturaKesildiIsaretle));
router.post('/invoices/:invoiceId/failed', asyncHandler(faturaBasarisizIsaretle));

// Dead-letter kuyruğu: görüntüleme + replay + atma (ADMIN).
router.get('/dlq', asyncHandler(getDLQJobs));
router.post('/dlq/:jobId/replay', asyncHandler(replayDLQ));
router.delete('/dlq/:jobId', asyncHandler(discardDLQ));

export default router;
