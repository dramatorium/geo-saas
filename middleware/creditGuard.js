/**
 * Credit Guard — pahalı işlemleri kredi bakiyesine göre keser.
 *
 * authenticate'ten SONRA çalışır. Kullanıcının workspace'inde kredi yoksa
 * 402 Payment Required döndürür. (Onboarding, manuel tarama vb.)
 */

import prisma from '../services/db/prisma.js';
import { AppError } from './errorHandler.js';

export async function creditGuard(req, res, next) {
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
    if (ws.credits <= 0) {
      return next(new AppError('Yetersiz kredi. Lütfen planınızı yükseltin veya kredi ekleyin.', 402));
    }
    return next();
  } catch (err) {
    return next(err);
  }
}

export default { creditGuard };
