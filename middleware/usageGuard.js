/**
 * Reserves one unit from the authenticated workspace's subscription allowance.
 */

import { AppError } from './errorHandler.js';
import { getWorkspaceUsage, reserveUsage } from '../services/billing/usageService.js';

export function usageGuard(operation, options = {}) {
  return async function enforceUsage(req, res, next) {
    try {
      if (req.user?.role === 'ADMIN') return next();
      const workspaceId = req.user?.workspaceId;
      if (!workspaceId) return next(new AppError('Workspace bulunamadı.', 403));

      const reason = typeof options.reason === 'function'
        ? options.reason(req)
        : (options.reason || `${operation}:${req.method}:${req.originalUrl}`);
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
