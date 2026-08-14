import prisma from '../services/db/prisma.js';
import { getPlanLimits } from '../config/plans.js';
import { getTenantPlanAccess, getWorkspacePlanAccess } from '../services/billing/planLimits.js';
import { AppError } from './errorHandler.js';

/**
 * Özellik kapısı: ETKİN limitlere bakar (kademe + satın alınan paket övergüsü).
 * ⚠️ Eskiden `getPlanLimits(workspace.plan)` çağırıyordu; üç paketin de kademesi
 *    PRO olduğu için "SEO Danışmanlığı" müşterisine satmadığımız injector
 *    açılıyordu. Gerekçenin tamamı `services/billing/planLimits.js` başlığında.
 */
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
      const access = await getWorkspacePlanAccess(workspaceId);
      if (!access) return next(new AppError('Workspace bulunamadı.', 404));
      if (!access.limits[feature]) {
        return next(new AppError('Bu özellik ücretli abonelik gerektirir.', 403, {
          code: 'PLAN_UPGRADE_REQUIRED',
          feature,
          plan: access.plan,
          // Hangi paketin kapattığı destek biletinde ilk sorulan şey; 403'te dursun.
          packageId: access.packageId,
        }));
      }
      req.plan = access.plan;
      req.planLimits = access.limits;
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
  const access = await getTenantPlanAccess(tenant);
  if (access.adminOwned) return 'ADMIN';
  if (!access.limits.injector) {
    /* ⚠️ Mesaj artık kademeyi değil PAKETİ de anlatıyor: PRO kademesindeki bir
       "SEO Danışmanlığı" müşterisi "PRO'ya geçin" yazısını görüp haklı olarak
       destek açardı (zaten ödüyor). */
    const mesaj = access.packageId
      ? 'Bu paket yapısal sinyal dağıtımını (injector) içermiyor. Yükseltme için destekle iletişime geçin.'
      : 'Injector yalnız PRO ve AGENCY aboneliklerinde kullanılabilir.';
    throw new AppError(mesaj, 403, {
      code: 'PLAN_UPGRADE_REQUIRED',
      feature: 'injector',
      plan: access.plan,
      packageId: access.packageId,
    });
  }
  return access.plan;
}

export default { requirePlanFeature, requireTenantInjectorAccess, assertTenantInjectorAccess };
