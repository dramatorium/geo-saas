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

export async function assertTenantInjectorAccess(tenantId) {
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { id: true, workspaceId: true },
  });
  if (!tenant) throw new AppError('Tenant bulunamadı.', 404);
  const workspace = tenant.workspaceId
    ? await prisma.workspace.findUnique({ where: { id: tenant.workspaceId }, select: { plan: true } })
    : null;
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

export default { requirePlanFeature, assertTenantInjectorAccess };
