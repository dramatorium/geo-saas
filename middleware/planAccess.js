import prisma from '../services/db/prisma.js';
import { getPlanLimits, planAllowsInjector } from '../config/plans.js';
import { AppError } from './errorHandler.js';

export function requirePlanFeature(feature) {
  return async (req, res, next) => {
    try {
      if (req.user?.role === 'ADMIN') {
        req.plan = 'ADMIN';
        req.planLimits = getPlanLimits('AGENCY');
        return next();
      }
      const workspaceId = req.user?.workspaceId;
      if (!workspaceId) return next(new AppError('Workspace bulunamadı.', 403));
      const workspace = await prisma.workspace.findUnique({ where: { id: workspaceId }, select: { plan: true } });
      if (!workspace) return next(new AppError('Workspace bulunamadı.', 404));
      const limits = getPlanLimits(workspace.plan);
      if (!limits[feature]) {
        return next(new AppError('Bu özellik ücretli abonelik gerektirir.', 403, {
          code: 'PLAN_UPGRADE_REQUIRED',
          feature,
          plan: workspace.plan,
        }));
      }
      req.plan = workspace.plan;
      req.planLimits = limits;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

/**
 * Injector erişimini TENANT'ın workspace planına göre kapılayan middleware.
 * Edge runtime'ı (x-edge-key) kullanıcı rolünü göremediğinden injector HER
 * katmanda (UI flag, key-creation, edge-serving) tenant'ın workspace planıyla
 * kapılanır — ADMIN rol bypass'ı injector'a UYGULANMAZ (operatör erişimi workspace
 * planını PRO/AGENCY yaparak açar). Böylece dashboard "izinli" derken edge 403
 * vermez. assertTenantInjectorAccess ile AYNI kuralı paylaşır.
 */
export function requireTenantInjectorAccess(getTenantId) {
  return async (req, res, next) => {
    try {
      const tenantId = typeof getTenantId === 'function' ? getTenantId(req) : req.params?.tenantId;
      await assertTenantInjectorAccess(tenantId);
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

export async function assertTenantInjectorAccess(tenantId) {
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { id: true, workspaceId: true },
  });
  if (!tenant) throw new AppError('Tenant bulunamadı.', 404);
  // Workspace'siz tenant = operatör/pilot (ADMIN-onboard). CLIENT'lar register'da
  // her zaman bir FREE workspace alır → tenant'ları asla workspace'siz olamaz; yalnız
  // ADMIN workspaceId=null tenant oluşturabilir. Bu yüzden workspace'siz = admin-sahipli
  // → injector açık (manuel PRO friction'ı yok; billing dürüst, sahte plan yok). Edge
  // runtime'ı bu sinyali request rolü olmadan görebilir (tenant verisi).
  if (!tenant.workspaceId) return 'ADMIN';
  const workspace = await prisma.workspace.findUnique({ where: { id: tenant.workspaceId }, select: { plan: true } });
  const plan = workspace?.plan || 'FREE';
  if (!planAllowsInjector(plan)) {
    throw new AppError('Injector yalnız PRO ve AGENCY aboneliklerinde kullanılabilir.', 403, {
      code: 'PLAN_UPGRADE_REQUIRED',
      feature: 'injector',
      plan,
    });
  }
  return plan;
}

export default { requirePlanFeature, requireTenantInjectorAccess, assertTenantInjectorAccess };
