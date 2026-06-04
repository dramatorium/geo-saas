/**
 * Credit Guard — pahalı işlemleri kredi bakiyesine göre keser.
 *
 * authenticate'ten SONRA çalışır. Kullanıcının workspace'inde kredi yoksa
 * 402 Payment Required döndürür. (Onboarding, manuel tarama vb.)
 */

import prisma from '../services/db/prisma.js';
import { AppError } from './errorHandler.js';
import { reserveCredits } from '../services/billing/creditService.js';

export function creditGuard(requiredCredits = 1, options = {}) {
  const cost = Number.isInteger(requiredCredits) && requiredCredits > 0 ? requiredCredits : 1;
  const operation = typeof options.operation === 'string' ? options.operation : 'UNKNOWN';

  return async function enforceCredits(req, res, next) {
    try {
      // Global ADMIN sınırsızdır: kredi rezervasyonu/harcaması yapılmaz, workspace
      // zorunlu değildir. (Worker tarafında reservation yoksa deductCredits(null)
      // zaten no-op olduğu için hiç kredi düşmez.)
      if (req.user?.role === 'ADMIN') {
        req.creditCost = 0;
        return next();
      }
      const workspaceId = req.user?.workspaceId;
      if (!workspaceId) {
        return next(new AppError('Workspace bulunamadı; bu işlem için bir çalışma alanı gerekir.', 403));
      }
      const ws = await prisma.workspace.findUnique({
        where: { id: workspaceId },
        select: { credits: true },
      });
      if (!ws) {
        return next(new AppError('Workspace bulunamadı.', 404));
      }
      if (ws.credits < cost) {
        return next(
          new AppError('Yetersiz kredi. Lütfen planınızı yükseltin veya kredi ekleyin.', 402, {
            requiredCredits: cost,
            availableCredits: ws.credits,
          })
        );
      }
      const reason = typeof options.reason === 'function'
        ? options.reason(req)
        : (options.reason || `${operation}:${req.method}:${req.originalUrl}`);
      const reservation = await reserveCredits({
        workspaceId,
        amount: cost,
        operation,
        reason,
        tenantId: typeof options.tenantId === 'function' ? options.tenantId(req) : null,
      });
      if (!reservation) {
        return next(
          new AppError('Yetersiz kredi. Lütfen planınızı yükseltin veya kredi ekleyin.', 402, {
            requiredCredits: cost,
            availableCredits: 0,
          })
        );
      }
      req.creditCost = cost;
      req.creditReservation = reservation;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

export default { creditGuard };
