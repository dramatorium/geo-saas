/**
 * Reserves one unit from the authenticated workspace's subscription allowance.
 *
 * ⚠️ VARSAYILAN GEREKÇE ROTA KALIBINDAN TÜRETİLİYOR, `originalUrl`DEN DEĞİL:
 *    bu dize `UsageReservation.reason` olarak VERİTABANINA yazılıyor ve
 *    `originalUrl` sorgu dizesini de taşıyor (token/e-posta gibi değerler
 *    kalıcı kayda düşerdi). Bugün dört çağıranın dördü de açık `reason`
 *    veriyor, yani varsayılan ulaşılamaz durumda; sertleştirmenin bedeli sıfır
 *    ve `reason` vermeyi unutan bir sonraki uç sızıntı açmıyor.
 *    `req.route.path` rota kalıbıdır (`/:tenantId/...`), `req.path` da sorgusuz.
 */

import { AppError } from './errorHandler.js';
import { getWorkspaceUsage, reserveUsage } from '../services/billing/usageService.js';

/** Sorgu dizesi taşımayan, kalıp-bazlı istek tanımlayıcısı. */
function rotaKalibi(req) {
  const base = req?.baseUrl || '';
  const kalip = req?.route?.path || req?.path || '';
  return `${base}${kalip}` || 'bilinmeyen-rota';
}

export function usageGuard(operation, options = {}) {
  return async function enforceUsage(req, res, next) {
    try {
      if (req.user?.role === 'ADMIN') return next();
      const workspaceId = req.user?.workspaceId;
      if (!workspaceId) return next(new AppError('Workspace bulunamadı.', 403));

      const reason = typeof options.reason === 'function'
        ? options.reason(req)
        : (options.reason || `${operation}:${req.method}:${rotaKalibi(req)}`);
      const reservation = await reserveUsage({
        workspaceId,
        operation,
        reason,
        tenantId: typeof options.tenantId === 'function' ? options.tenantId(req) : null,
      });
      if (!reservation) {
        const usage = await getWorkspaceUsage(workspaceId);
        return next(new AppError('Plan kullanım limitiniz doldu. Devam etmek için planınızı yükseltin.', 402, {
          operation,
          usage,
        }));
      }
      req.usageReservation = reservation;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

export default { usageGuard };
