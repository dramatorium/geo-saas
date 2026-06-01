/**
 * Credit Guard — pahalı işlemleri kredi bakiyesine göre keser.
 *
 * authenticate'ten SONRA çalışır. Kullanıcının workspace'inde kredi yoksa
 * 402 Payment Required döndürür. (Onboarding, manuel tarama vb.)
 */

import prisma from '../services/db/prisma.js';
import { AppError } from './errorHandler.js';

export function creditGuard(requiredCredits = 1) {
  const cost = Number.isInteger(requiredCredits) && requiredCredits > 0 ? requiredCredits : 1;

  return async function enforceCredits(req, res, next) {
    try {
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
      req.creditCost = cost;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

export default { creditGuard };
