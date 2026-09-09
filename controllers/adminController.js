/**
 * Production admin controller.
 *
 * Global ADMIN-only operational view: workspaces, users, tenants, plan usage,
 * failed jobs/scans, and payment monitoring.
 */

import prisma from '../services/db/prisma.js';
import { elleAtandi } from '../services/billing/planExpiry.js';
import { teshisOzeti, olcumAcikla } from '../services/observability/teshis.js';
import { sloDurumu } from '../services/observability/slo.js';
import { kapasiteRaporu } from '../services/observability/kapasite.js';
import { dbSagligi } from '../services/observability/dbSagligi.js';
import { AppError } from '../middleware/errorHandler.js';
import logger from '../services/logger.js';
import { studioNobetDurumu } from '../services/scheduler/studioNobet.js';
import { completeMetrics, latestCompleteMetric } from '../services/citation/measurement.js';
import { findCrossWorkspaceDuplicates } from '../services/tenantDedup.js';
import { listDLQJobs, replayDLQJob, discardDLQJob } from '../services/queue/dlq.js';
import { analyzeTechniqueImpact } from '../services/boost/techniqueImpact.js';
import { recordAudit, listAuditLogs } from '../services/audit/auditLog.js';
import { TERMINAL_ABONELIK_DURUMLARI } from '../services/billing/planLimits.js';
import { bekleyenFaturalar, faturaKesildi, faturaBasarisiz } from '../services/billing/faturaTakibi.js';
import { revokeUserRefreshTokens } from '../services/auth/refreshTokens.js';
import { SEBEP_UZUNLUK } from '../services/auth/hesapYasagi.js';
import { hesabinIpleri, ipleriYasakla, VARSAYILAN_GUN } from '../services/auth/ipYasagi.js';

const PLANS = new Set(['FREE', 'PRO', 'AGENCY']);
function toInt(value) {
  const n = Number(value);
  return Number.isInteger(n) ? n : null;
}

function cleanSearch(value) {
  return typeof value === 'string' ? value.trim().slice(0, 120) : '';
}

function pageLimit(value, fallback = 60, max = 200) {
  const n = toInt(value);
  if (!n || n < 1) return fallback;
  return Math.min(n, max);
}

function decimalToNumber(value) {
  return typeof value?.toNumber === 'function' ? value.toNumber() : Number(value || 0);
}

function paymentView(payment) {
  return {
    ...payment,
    amount: decimalToNumber(payment.amount),
  };
}

export async function getAdminOverview(req, res) {
  const q = cleanSearch(req.query?.q);
  const limit = pageLimit(req.query?.limit);
  const tenantWhere = q
    ? {
        OR: [
          { name: { contains: q, mode: 'insensitive' } },
          { url: { contains: q, mode: 'insensitive' } },
          { sector: { contains: q, mode: 'insensitive' } },
          { city: { contains: q, mode: 'insensitive' } },
        ],
      }
    : {};
  const workspaceWhere = q ? { name: { contains: q, mode: 'insensitive' } } : {};
  const userWhere = q ? { email: { contains: q, mode: 'insensitive' } } : {};

  const [
    workspaceCount,
    userCount,
    tenantCount,
    failedJobCount,
    failedPaymentCount,
    workspaces,
    users,
    tenants,
    jobs,
    payments,
    recentScans,
    recentUsage,
  ] = await Promise.all([
    prisma.workspace.count(),
    prisma.user.count(),
    prisma.tenant.count(),
    prisma.jobQueueTracker.count({ where: { status: { in: ['FAILED', 'PAUSED'] } } }),
    prisma.payment.count({ where: { status: { in: ['FAILED', 'PENDING'] } } }),
    prisma.workspace.findMany({
      where: workspaceWhere,
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: {
        _count: { select: { users: true, tenants: true, payments: true, usageReservations: true, usageEvents: true } },
      },
    }),
    prisma.user.findMany({
      where: userWhere,
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: {
        id: true,
        email: true,
        role: true,
        workspaceId: true,
        emailVerifiedAt: true,
        createdAt: true,
        /* Yasak durumu listede görünüyor: operatör kimin askıda olduğunu
           ayrı bir ekrana gitmeden görsün. */
        bannedAt: true,
        banReason: true,
        workspace: { select: { name: true, plan: true } },
      },
    }),
    prisma.tenant.findMany({
      where: tenantWhere,
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: {
        id: true,
        name: true,
        url: true,
        businessType: true,
        sector: true,
        city: true,
        isActive: true,
        workspaceId: true,
        createdAt: true,
        workspace: { select: { name: true, plan: true } },
        metrics: {
          orderBy: { scannedAt: 'desc' },
          take: 20,
          select: { score: true, scannedAt: true, selfMentions: true },
        },
      },
    }),
    prisma.jobQueueTracker.findMany({
      where: { status: { in: ['FAILED', 'PAUSED'] } },
      orderBy: { updatedAt: 'desc' },
      take: limit,
      include: {
        tenant: { select: { name: true, url: true } },
        workspace: { select: { name: true, plan: true } },
      },
    }),
    prisma.payment.findMany({
      where: { status: { in: ['FAILED', 'PENDING'] } },
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: {
        id: true,
        workspaceId: true,
        provider: true,
        providerRef: true,
        packageId: true,
        amount: true,
        currency: true,
        status: true,
        planGranted: true,
        createdAt: true,
        paidAt: true,
        workspace: { select: { name: true, plan: true } },
      },
    }),
    prisma.citationMetric.findMany({
      orderBy: { scannedAt: 'desc' },
      take: Math.max(limit * 5, 100),
      select: {
        id: true,
        tenantId: true,
        score: true,
        scannedAt: true,
        selfMentions: true,
        tenant: {
          select: {
            id: true,
            name: true,
            url: true,
            workspace: { select: { name: true, plan: true } },
          },
        },
      },
    }),
    prisma.usageEvent.findMany({
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: { workspace: { select: { name: true, plan: true } } },
    }),
  ]);

  // Cross-workspace duplicate tespiti (#2): aynı site farklı workspace'lerde tekrar
  // onboard edilince metrik/sonuç parçalanır (gözlemlendi: lagantyapi.com 6 workspace).
  const allTenantHosts = await prisma.tenant.findMany({
    select: { id: true, name: true, url: true, workspaceId: true }, take: 2000,
  });
  const duplicateUrlGroups = findCrossWorkspaceDuplicates(allTenantHosts);

  // Veri sağlığı (data health): retention/sweep'in birikim bırakıp bırakmadığını +
  // tutarlılık sinyallerini gösterir. Hepsi >0 ise bakım gerekebilir.
  const healthNow = Date.now();
  const [staleReservations, expiredInvites, expiredReports, boostRunsWithImpact] = await Promise.all([
    prisma.usageReservation.count({ where: { status: 'RESERVED', createdAt: { lt: new Date(healthNow - 6 * 60 * 60 * 1000) } } }),
    prisma.workspaceInvite.count({ where: { acceptedAt: null, expiresAt: { lt: new Date(healthNow) } } }),
    prisma.sharedReport.count({ where: { expiresAt: { lt: new Date(healthNow) } } }),
    // Tier 4 — teknik-bazlı A/B: dağıtılmış boost'lar (analizör null impact/deployment'ı kendi eler).
    prisma.boostRun.findMany({
      where: { status: { in: ['DEPLOYED', 'VERIFIED'] } },
      orderBy: { deployedAt: 'desc' },
      take: 500,
      select: { impact: true, deployment: true },
    }),
  ]);
  const dataHealth = {
    staleReservations,      // >6sa RESERVED (sweep sızıntısı şüphesi)
    expiredInvites,         // süresi dolmuş kullanılmamış davet (retention birikimi)
    expiredReports,         // süresi dolmuş paylaşılan rapor (retention birikimi)
    duplicateGroups: duplicateUrlGroups.length,
  };

  // Tier 4 — hangi GEO tekniği (kaynak/istatistik/alıntı/SSS) ölçülen görünürlüğü
  // en çok artırdı? Portföy genelindeki gerçek önce/sonra boost'larından korelasyon.
  const techniqueImpact = analyzeTechniqueImpact(boostRunsWithImpact);

  res.status(200).json({
    error: false,
    stats: {
      workspaces: workspaceCount,
      users: userCount,
      tenants: tenantCount,
      failedJobs: failedJobCount,
      attentionPayments: failedPaymentCount,
      listedUsageEvents: recentUsage.length,
    },
    workspaces,
    users,
    tenants: tenants.map((tenant) => ({
      ...tenant,
      latestMetric: latestCompleteMetric(tenant.metrics),
      metrics: undefined,
    })),
    jobs,
    payments: payments.map(paymentView),
    recentScans: completeMetrics(recentScans)
      .slice(0, limit)
      .map(({ selfMentions, ...scan }) => scan),
    recentUsage,
    duplicateUrlGroups,
    dataHealth,
    techniqueImpact,
    /* ⚠️⚠️ NÖBETİN GÖRÜNÜR TEK YÜZEYİ (08-17'de bağlandı). `studioNobetDurumu`
       yazılmış ama HİÇBİR YERDEN çağrılmıyordu, yani etki nöbetinin ne yaptığını
       gösteren hiçbir ekran yoktu: nöbet sessizce hiçbir şey ölçmese bile
       (ki 08-17'de tam bu oluyordu, `take` filtreden önce uygulanıyordu ve
       kuyruk kalıcı tıkanıyordu) kimse fark edemezdi.
       Ölçüm görünür değilse ölçüm yoktur. */
    studioNobet: await studioNobetDurumu(),
  });
}

/**
 * PATCH /api/admin/workspaces/:workspaceId/plan — kademeyi elle değiştirir.
 *
 * ⚠️⚠️ BU UÇ YALNIZ `Workspace.plan` YAZAR, ABONELİĞE DOKUNMAZ (bilinçli).
 *    Erişim tarafı güvende: `config/plans.js` → paket övergüsü artık tek yönlü,
 *    yani FREE'ye indirilen müşteride bayat ACTIVE bir `kurumsal-danismanlik`
 *    satırı injector'ı geri AÇAMAZ (08-14 ikinci turda ölçülen delik).
 * ⚠️ Abonelik satırını burada terminal duruma ÇEKMİYORUZ: o satır iyzico'nun
 *    aynası (`services/payments/paymentService.js` yazıyor). Yerelde CANCELED
 *    yazmak iyzico'daki çekimi durdurmaz, yalnız "ödeyen ama erişimi olmayan
 *    müşteri" üretir ve bir sonraki webhook zaten üstüne ACTIVE yazar. Doğru
 *    sıra: önce iyzico'da iptal → webhook satırı terminale çeker → burada plan.
 *    Bu yüzden canlı abonelik varsa operatöre GÖRÜNÜR biçimde söylüyoruz
 *    (log + denetim kaydı + yanıt alanı), sessizce geçmiyoruz.
 */
export async function updateWorkspacePlan(req, res) {
  const { workspaceId } = req.params;
  const plan = String(req.body?.plan || '').toUpperCase();
  if (!PLANS.has(plan)) throw new AppError('Geçerli plan gerekli: FREE, PRO veya AGENCY.', 400);

  /* ⚠️⚠️ SÜRE ALANLARI DA TEMİZLENİYOR (2026-08-22 denetim bulgusu). Burası
     yalnız `plan` yazıyordu. Daha önce tek çekim yapmış ve süresi dolmuş bir
     workspace'te `planSource` `ONE_TIME` ve `planPaidUntil` geçmişte kalıyor;
     ertesi sabahki nöbet (`suresiDolanPlanlariDusur`) planı FREE'ye
     düşürüyordu. Ölçüldü:
       1) ADMIN PRO verdi    -> plan PRO, planSource ONE_TIME, planPaidUntil geçmiş
       2) günlük nöbet koştu -> plan FREE
     Yani operatörün müdahalesi bir gün sonra SESSİZCE siliniyordu ve operatör
     "plan verdim" diye biliyordu. Etkisi katmerli, çünkü bu uç aynı zamanda
     abonelik/tek çekim para hatalarının TELAFİ YOLU.
     ⚠️ Alan listesi burada değil `planExpiry.js`te: süre bitiricinin baktığı
        alanlarla telafi eden yazmanın alanları aynı yerde durmalı. */
  const workspace = await elleAtandi(workspaceId, { plan });

  /* Abonelik okuması plan yazmasından SONRA ve hatası isteği düşürmüyor: plan
     zaten değişti, operatöre 500 dönmek "değişti mi değişmedi mi" belirsizliği
     yaratır. Ama sessiz de kalmıyor; hata loglanıyor ve yanıtta işaretleniyor. */
  let activeSubscription = null;
  let subscriptionLookupFailed = false;
  try {
    const subscription = await prisma.billingSubscription.findUnique({ where: { workspaceId } });
    const durum = String(subscription?.status || '').toUpperCase();
    if (subscription && !TERMINAL_ABONELIK_DURUMLARI.includes(durum)) {
      activeSubscription = {
        packageId: subscription.packageId || null,
        status: subscription.status || null,
        subscriptionReferenceCode: subscription.subscriptionReferenceCode || null,
      };
    }
  } catch (err) {
    subscriptionLookupFailed = true;
    logger.error('[admin] plan değişiminde abonelik durumu okunamadı', {
      workspaceId, error: err.message,
    });
  }

  await recordAudit({
    action: 'admin_plan_change', userId: req.user?.sub, ip: req.ip, workspaceId,
    targetType: 'workspace', targetId: workspaceId,
    meta: { plan, activeSubscription, subscriptionLookupFailed },
  });
  logger.info('[admin] plan değiştirildi', {
    adminId: req.user?.sub,
    workspaceId,
    plan,
  });
  if (activeSubscription) {
    logger.warn('[admin] plan elle değiştirildi ama iyzico aboneliği hâlâ canlı (tahsilat sürüyor)', {
      adminId: req.user?.sub, workspaceId, plan, ...activeSubscription,
    });
  }

  res.status(200).json({ error: false, workspace, activeSubscription, subscriptionLookupFailed });
}

/**
 * PATCH /api/admin/workspaces/:workspaceId/brand — white-label rapor markası (#13).
 * brandName/brandLogoUrl set eder; boş gönderim ilgili alanı temizler (null).
 */
export async function updateWorkspaceBranding(req, res) {
  const { workspaceId } = req.params;
  const rawName = req.body?.brandName;
  const rawLogo = req.body?.brandLogoUrl;
  const brandName = rawName == null || String(rawName).trim() === '' ? null : String(rawName).trim().slice(0, 80);
  let brandLogoUrl = rawLogo == null || String(rawLogo).trim() === '' ? null : String(rawLogo).trim();
  if (brandLogoUrl) {
    let ok = false;
    try { const u = new URL(brandLogoUrl); ok = u.protocol === 'http:' || u.protocol === 'https:'; } catch { ok = false; }
    if (!ok) throw new AppError('brandLogoUrl geçerli bir http(s) URL olmalı.', 400);
    brandLogoUrl = brandLogoUrl.slice(0, 500);
  }

  const workspace = await prisma.workspace.update({
    where: { id: workspaceId },
    data: { brandName, brandLogoUrl },
    select: { id: true, name: true, brandName: true, brandLogoUrl: true },
  });

  await recordAudit({
    action: 'admin_brand_change', userId: req.user?.sub, ip: req.ip,
    workspaceId, targetType: 'workspace', targetId: workspaceId,
    meta: { brandName: !!brandName, brandLogoUrl: !!brandLogoUrl },
  });
  logger.info('[admin] workspace markası güncellendi', {
    adminId: req.user?.sub, workspaceId, brandName: !!brandName, brandLogoUrl: !!brandLogoUrl,
  });
  res.status(200).json({ error: false, workspace });
}

/** GET /api/admin/dlq — park edilmiş (dead-letter) işleri listeler. */
export async function getDLQJobs(req, res) {
  const limit = pageLimit(req.query?.limit, 100, 500);
  const jobs = await listDLQJobs({ limit });
  res.status(200).json({ error: false, jobs, count: jobs.length });
}

/** POST /api/admin/dlq/:jobId/replay — işi origin kuyruğuna yeniden ekler. */
export async function replayDLQ(req, res) {
  const jobId = String(req.params.jobId || '').trim();
  if (!jobId) throw new AppError('jobId gerekli.', 400);
  try {
    const result = await replayDLQJob(jobId);
    logger.info('[admin] DLQ replay', { adminId: req.user?.sub, ...result });
    res.status(200).json({ error: false, ...result });
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(err.message, Number.isInteger(err.statusCode) ? err.statusCode : 400);
  }
}

/** DELETE /api/admin/dlq/:jobId — işi replay yapmadan atar. */
export async function discardDLQ(req, res) {
  const jobId = String(req.params.jobId || '').trim();
  if (!jobId) throw new AppError('jobId gerekli.', 400);
  try {
    const result = await discardDLQJob(jobId);
    logger.info('[admin] DLQ discard', { adminId: req.user?.sub, ...result });
    res.status(200).json({ error: false, ...result });
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(err.message, Number.isInteger(err.statusCode) ? err.statusCode : 400);
  }
}

/**
 * DELETE /api/admin/:userId — kullanıcı hesabını siler (ADMIN).
 * Guardrail: kendini silemez; son ADMIN silinemez (panel kilitlenmesini önler).
 * AuthToken kayıtları onDelete: Cascade ile birlikte temizlenir.
 */
export async function deleteUser(req, res) {
  const userId = String(req.params.userId || '').trim();
  if (!userId) throw new AppError('userId gerekli.', 400);

  const target = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, role: true },
  });
  if (!target) throw new AppError('Kullanıcı bulunamadı.', 404);
  if (target.id === req.user?.sub) throw new AppError('Kendi hesabınızı silemezsiniz.', 400);
  if (target.role === 'ADMIN') {
    const adminCount = await prisma.user.count({ where: { role: 'ADMIN' } });
    if (adminCount <= 1) throw new AppError('Son ADMIN hesabı silinemez.', 400);
  }

  await prisma.user.delete({ where: { id: userId } });
  await recordAudit({ action: 'admin_user_delete', userId: req.user?.sub, ip: req.ip, targetType: 'user', targetId: target.id, meta: { email: target.email, role: target.role } });
  logger.warn('[admin] kullanıcı silindi', { adminId: req.user?.sub, deletedId: target.id, deletedEmail: target.email, deletedRole: target.role });
  res.status(200).json({ error: false, deleted: { id: target.id, email: target.email, role: target.role } });
}

/* ═══════════ HESAP YASAĞI ═══════════
 *
 * ⚠️⚠️ SİLMENİN YERİNE GEÇMİYOR, YANINDA DURUYOR. Silme geri alınamaz ve
 *    workspace'i de götürür (`deleteUser`in kendi korumaları var); yasak geri
 *    alınabilir ve hiçbir veriye dokunmaz. Kötüye kullanım şüphesinde doğru
 *    araç yasak: karar yanlışsa tek çağrıyla dönülüyor.
 *
 * ⚠️⚠️ YASAK KOYMAK OTURUMU DA KAPATIYOR. Yalnız `bannedAt` yazsaydık,
 *    elindeki access token'ın süresi (JWT_TTL) dolana kadar kullanıcı içeride
 *    kalırdı. Bu yüzden `sessionVersion` artırılıyor (stateless access
 *    token'lar anında düşüyor) ve refresh token'lar iptal ediliyor. Üçü tek
 *    işlemde: ikisi yapılıp biri atlanırsa yasak yarım kalır.
 *    ⚠️ Bu iki adım İCAT EDİLMEDİ, `logout-all` ile AYNI mekanizma; oradaki
 *       yardımcı (`revokeUserRefreshTokens`) tekrar kullanılıyor.
 *
 * ⚠️ KAPSAM TEK KULLANICI. Workspace'i ya da takım arkadaşlarını
 *    etkilemiyor; "şu hesap giremesin" isteğinin karşılığı bu. Tüm
 *    workspace'i kapatmak ayrı bir karar ve ayrı bir uç ister.
 */

/** POST /api/admin/users/:userId/ban { reason? } — hesabı askıya alır. */
export async function banUser(req, res) {
  const userId = String(req.params.userId || '').trim();
  if (!userId) throw new AppError('userId gerekli.', 400);

  const target = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, role: true, workspaceId: true, bannedAt: true },
  });
  if (!target) throw new AppError('Kullanıcı bulunamadı.', 404);
  /* ⚠️ Korumalar `deleteUser` ile AYNI ve aynı sırada: kendi hesabını
     kilitleyip paneli sahipsiz bırakma, son ADMIN'i kapatıp kimseyi içeri
     alamama. İkisi de geri dönüşü zor durumlar. */
  if (target.id === req.user?.sub) throw new AppError('Kendi hesabınızı askıya alamazsınız.', 400);
  if (target.role === 'ADMIN') {
    const adminCount = await prisma.user.count({ where: { role: 'ADMIN', bannedAt: null } });
    if (adminCount <= 1) throw new AppError('Son aktif ADMIN hesabı askıya alınamaz.', 400);
  }
  if (target.bannedAt) throw new AppError('Bu hesap zaten askıda.', 409);

  const sebep = String(req.body?.reason || '').trim().slice(0, SEBEP_UZUNLUK);

  const guncel = await prisma.user.update({
    where: { id: userId },
    data: {
      bannedAt: new Date(),
      banReason: sebep || null,
      bannedById: req.user?.sub || null,
      /* Access token'lar anında düşsün (yasağın yarım kalmaması için). */
      sessionVersion: { increment: 1 },
    },
    select: { id: true, email: true, role: true, bannedAt: true, banReason: true },
  });
  const iptalEdilen = await revokeUserRefreshTokens(userId);

  /* ═══ AĞ (IP) YASAĞI ═══
     ⚠️⚠️ HESAP ASKISININ TEK BAŞINA AÇIĞI BUYDU: askıya alınan kişi aynı
        ağdan yeni bir hesap açıp devam edebiliyordu. Bu yüzden hesabın son
        kullandığı IP'ler de SÜRELİ kapatılıyor.
     ⚠️⚠️ SÜRELİ, KALICI DEĞİL ve PAYLAŞIMLI IP ATLANIYOR: gerekçeleri
        `services/auth/ipYasagi.js` başında ölçülmüş hâliyle yazılı (CGNAT,
        ofis ağı, dinamik IP). Atlananlar yanıtta dönüyor ki operatör "IP
        yasaklandı" sansın diye sessiz kalmayalım.
     ⚠️ VARSAYILAN AÇIK, ama `banIps: false` ile kapatılabiliyor: yasağın
        gerekçesi ağla ilgili değilse (ör. ödeme anlaşmazlığı) operatör
        yalnız hesabı kapatabilmeli. */
  const agYasagi = { yasaklanan: [], atlanan: [] };
  if (req.body?.banIps !== false) {
    const ipler = await hesabinIpleri(userId);
    const sonuc = await ipleriYasakla(ipler, {
      userId, adminId: req.user?.sub || null,
      gun: Number(req.body?.ipDays) > 0 ? Number(req.body.ipDays) : VARSAYILAN_GUN,
      reason: sebep || null,
    });
    agYasagi.yasaklanan = sonuc.yasaklanan;
    agYasagi.atlanan = sonuc.atlanan;
  }

  await recordAudit({
    action: 'admin_user_ban', userId: req.user?.sub, workspaceId: target.workspaceId, ip: req.ip,
    targetType: 'user', targetId: target.id,
    meta: { email: target.email, role: target.role, reason: sebep || null, revokedRefresh: iptalEdilen,
      bannedIps: agYasagi.yasaklanan.length, skippedIps: agYasagi.atlanan.length },
  });
  logger.warn('[admin] hesap askıya alındı', { adminId: req.user?.sub, targetId: target.id, targetEmail: target.email,
    bannedIps: agYasagi.yasaklanan.length });
  res.status(200).json({ error: false, user: guncel, revokedSessions: iptalEdilen, ipBan: agYasagi });
}

/** POST /api/admin/users/:userId/unban — askıyı kaldırır. */
export async function unbanUser(req, res) {
  const userId = String(req.params.userId || '').trim();
  if (!userId) throw new AppError('userId gerekli.', 400);

  const target = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, role: true, workspaceId: true, bannedAt: true },
  });
  if (!target) throw new AppError('Kullanıcı bulunamadı.', 404);
  if (!target.bannedAt) throw new AppError('Bu hesap askıda değil.', 409);

  /* ⚠️ OTURUMLAR GERİ GELMİYOR, BİLEREK. `sessionVersion` yasakta artırıldı ve
     burada geri alınmıyor: kullanıcı yeniden giriş yapacak. Eski token'ları
     canlandırmak, yasak süresince çalınmış olabilecek bir oturumu da
     canlandırmak demekti. */
  const guncel = await prisma.user.update({
    where: { id: userId },
    data: { bannedAt: null, banReason: null, bannedById: null },
    select: { id: true, email: true, role: true, bannedAt: true, banReason: true },
  });

  await recordAudit({
    action: 'admin_user_unban', userId: req.user?.sub, workspaceId: target.workspaceId, ip: req.ip,
    targetType: 'user', targetId: target.id,
    meta: { email: target.email, role: target.role, bannedAt: target.bannedAt },
  });
  logger.warn('[admin] hesap askıdan indirildi', { adminId: req.user?.sub, targetId: target.id, targetEmail: target.email });
  res.status(200).json({ error: false, user: guncel });
}

/**
 * GET /api/admin/banned-ips — şu an geçerli ağ yasakları.
 *
 * ⚠️ SÜRESİ DOLANLAR LİSTELENMİYOR: satır tabloda duruyor ama `expiresAt`
 *    geçmişte olduğu için hiçbir kapıyı kapatmıyor. Operatöre etkisi olmayan
 *    satırları göstermek "hâlâ yasaklı" yanılgısı üretirdi.
 */
export async function getBannedIps(req, res) {
  const simdi = new Date();
  const ips = await prisma.bannedIp.findMany({
    where: { expiresAt: { gt: simdi } },
    orderBy: { expiresAt: 'desc' },
    take: 200,
  });
  res.status(200).json({ error: false, ips, count: ips.length });
}

/**
 * DELETE /api/admin/banned-ips/:id — ağ yasağını kaldırır.
 *
 * ⚠️ BU UÇ ŞART, süsleme değil: yasak ağa konuyor ve yanlış hedefi vurma
 *    ihtimali gerçek (CGNAT, ofis). Geri alma yolu olmayan bir yasak, ilk
 *    yanlış kararda müşteriyi günlerce dışarıda bırakırdı.
 */
export async function deleteBannedIp(req, res) {
  const id = String(req.params.id || '').trim();
  if (!id) throw new AppError('id gerekli.', 400);
  const kayit = await prisma.bannedIp.findUnique({ where: { id } });
  if (!kayit) throw new AppError('Ağ yasağı bulunamadı.', 404);

  await prisma.bannedIp.delete({ where: { id } });
  await recordAudit({
    action: 'admin_ip_unban', userId: req.user?.sub, ip: req.ip,
    targetType: 'ip', targetId: kayit.ip, meta: { expiresAt: kayit.expiresAt },
  });
  logger.warn('[admin] ağ yasağı kaldırıldı', { adminId: req.user?.sub, ip: kayit.ip });
  res.status(200).json({ error: false, deleted: { id: kayit.id, ip: kayit.ip } });
}

/** GET /api/admin/audit-logs — güvenlik denetim izi (en yeni; ?action ?userId ?limit). */
export async function getAuditLogs(req, res) {
  const logs = await listAuditLogs({
    limit: req.query?.limit,
    action: req.query?.action || null,
    userId: req.query?.userId || null,
  });
  res.status(200).json({ error: false, logs });
}

/* ═══════════ FATURA OPERASYONU (08-18) ═══════════
 *
 * ⚠️⚠️ BU YÜZEY OPERATÖRE AİT, MÜŞTERİYE DEĞİL. Buradaki liste TÜM
 *    workspace'lerin faturasız ödemelerini gösteriyor ve içinde müşterilerin
 *    vergi kimliği ve adresi var. `routes/admin.js` zaten `authenticate` +
 *    `checkRole(['ADMIN'])` uyguluyor; bu uçları oraya taşımak, kapıyı
 *    unutma ihtimalini ortadan kaldırıyor.
 */

/** GET /api/admin/invoices/pending — faturası kesilmemiş ödemeler. */
export async function getBekleyenFaturalar(req, res) {
  const liste = await bekleyenFaturalar({ limit: Math.min(Number(req.query?.limit) || 100, 300) });
  res.status(200).json({ error: false, invoices: liste, count: liste.length });
}

/**
 * POST /api/admin/invoices/:invoiceId/issued — faturayı kesildi işaretler.
 *
 * ⚠️ Gövde `invoiceNumber` ve `belgeTuru` istiyor; ikisi de servis katmanında
 *    zorunlu. Numarasız işaret doğrulanamaz, `BELIRSIZ` tür ise zaten
 *    kesilmemiş demektir. Doğrulama burada TEKRARLANMIYOR: kural tek yerde
 *    (`services/billing/faturaTakibi.js`) yaşasın.
 */
export async function faturaKesildiIsaretle(req, res) {
  const kayit = await faturaKesildi(req.params.invoiceId, {
    invoiceNumber: req.body?.invoiceNumber,
    belgeTuru: req.body?.belgeTuru,
    providerRef: req.body?.providerRef || null,
    not: req.body?.not || null,
  });
  res.status(200).json({ error: false, invoice: kayit });
}

/** POST /api/admin/invoices/:invoiceId/failed — fatura kesilemedi. */
export async function faturaBasarisizIsaretle(req, res) {
  const kayit = await faturaBasarisiz(req.params.invoiceId, {
    hataMesaji: req.body?.hataMesaji,
  });
  res.status(200).json({ error: false, invoice: kayit });
}

/**
 * GET /api/admin/teshis — operatörün dört sorusu tek çağrıda.
 *
 * ⚠️⚠️ NEDEN AYRI UÇ, `overview` VARKEN. `overview` iş metriklerini ve SAYAÇLARI
 *    döndürüyor (kaç workspace, kaç stale rezervasyon). Teşhis ise LİSTE
 *    döndürüyor: hangi iş, hangi rezervasyon, hangi motor, hangi dağıtım.
 *    İkisini birleştirmek `overview`u her açılışta ağırlaştırırdı; teşhis
 *    yalnız bir şey ters gittiğinde açılır.
 * ⚠️ YAZMA YOK: bir olayın ortasında "bakayım" demek durumu değiştirmemeli.
 */
export async function getTeshis(req, res) {
  const teshis = await teshisOzeti();
  res.status(200).json({ error: false, ...teshis });
}

/** GET /api/admin/teshis/olcum/:metricId — tek ölçüm neden bu skoru verdi. */
export async function getOlcumAciklamasi(req, res) {
  const aciklama = await olcumAcikla(req.params.metricId);
  if (!aciklama) return res.status(404).json({ error: true, message: 'Ölçüm bulunamadı.' });
  return res.status(200).json({ error: false, olcum: aciklama });
}

/**
 * GET /api/admin/slo — hedefler, ölçümler ve error budget kararı.
 *
 * ⚠️ Karar üç değerli: ihlal varsa "güvenilirliğe dön", ölçüm hüküm vermeye
 *    yetmiyorsa "ölçüm yetersiz", ikisi de yoksa "özellik geliştirilebilir".
 *    Belirsiz durumda "hızlan" demek, olmayan bir güvenceye yaslanmak olurdu.
 */
export async function getSlo(req, res) {
  const gun = Number(req.query?.gun);
  const durum = await sloDurumu(Number.isFinite(gun) && gun > 0 ? { gun: Math.min(gun, 365) } : {});
  res.status(200).json({ error: false, ...durum });
}

/**
 * GET /api/admin/kapasite — "kaç müşteri taşır?" sorusunun ÖLÇÜLMÜŞ cevabı.
 *
 * ⚠️ Model bir ÜST SINIR verir, garanti değil: sağlayıcı yavaşlaması, kota
 *    bitmesi ve yeniden denemeler gerçek hızı düşürür.
 */
export async function getKapasite(req, res) {
  const tenant = Number(req.query?.tenant);
  const rapor = await kapasiteRaporu(Number.isFinite(tenant) && tenant > 0 ? { tenant } : {});
  res.status(200).json({ error: false, ...rapor });
}

/**
 * GET /api/admin/db-sagligi — index kullanımı, kilit, bağlantı, deadlock.
 *
 * ⚠️ `yorumlanabilir: false` dönerse rapor BUGÜN bir şey söylemiyor demektir
 *    (tablolar eşiğin altında). Bunu "her şey yeşil" diye okuma.
 */
export async function getDbSagligi(req, res) {
  const rapor = await dbSagligi();
  res.status(200).json({ error: false, ...rapor });
}

export default {
  getDbSagligi,
  getKapasite,
  getSlo,
  getTeshis,
  getOlcumAciklamasi,
  getAdminOverview,
  updateWorkspacePlan,
  getDLQJobs,
  replayDLQ,
  discardDLQ,
  deleteUser,
  getAuditLogs,
  getBekleyenFaturalar,
  faturaKesildiIsaretle,
  faturaBasarisizIsaretle,
};
