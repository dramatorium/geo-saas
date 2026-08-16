/**
 * Routes — /api/v1/gsc (Google Search Console entegrasyonu)
 *
 * /oauth/callback PUBLIC'tir (Google tarayıcıyı buraya döndürür; auth header
 * yok). Yetki, connect sırasında imzalanan kısa-ömürlü state JWT ile sağlanır.
 * Diğer uçlar authenticated + tenant-erişim korumalı.
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authenticate, authenticateOnboarding, requireTenantAccess } from '../middleware/auth.js';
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

/* ⚠️⚠️ OKUMA UCU GEVŞETİLDİ (08-15), yazma uçları SIKI kaldı.
   Ölçülen kusur: `/:tenantId/status` sıkı `authenticate` altındaydı ve
   doğrulanmamış e-postası olan HER yeni kullanıcı için garantili 403
   dönüyordu. Canlı logda tek oturumda 9 kez görüldü. Panelin Kurulum
   ekranındaki GSC kartı bu yüzden sessizce bozuktu: `bindSetup` hatayı
   yuttuğu için "Bazı bölümler yüklenemedi" bandında adı bile geçmiyordu.
   08-14'te `routes/dashboard.js` ve `routes/insights.js` bilerek
   `authenticateOnboarding`e gevşetilmişti; bu dosya o turda atlanmış, yani
   karar yarım kalmıştı. `status` bir OKUMA ucu ve panelin ilk açılışında
   çağrılıyor, o listeye ait.
   ⚠️ `connect` / `sync` / `delete` SIKI KALIYOR: üçü de dış hesap bağlama ve
      veri değiştirme; doğrulanmamış e-postayla yapılmamalı. Sözleşme
      `middleware/auth.js` içindeki politikayla aynı. */
router.get('/:tenantId/status', authenticateOnboarding, tenantAccess, asyncHandler(gscStatus));

// Authenticated + tenant-scoped (yazma uçları).
router.use(authenticate);
router.get('/:tenantId/connect', tenantAccess, asyncHandler(gscConnect));
router.post('/:tenantId/sync', tenantAccess, asyncHandler(gscSync));
router.delete('/:tenantId', tenantAccess, asyncHandler(gscDisconnect));

export default router;
