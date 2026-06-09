/**
 * Tenant-scoped BoostRun geçmişi, snapshot detayı ve geri alma uçları.
 */

import prisma from '../services/db/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { rollbackBoostRun, summarizeBoostRun } from '../services/boost/runService.js';

function boundedLimit(value) {
  const parsed = Number(value);
  return Number.isInteger(parsed) ? Math.max(1, Math.min(parsed, 100)) : 30;
}

export async function listBoostRuns(req, res) {
  const tenantId = req.params.id;
  const runs = await prisma.boostRun.findMany({
    where: { tenantId },
    orderBy: { createdAt: 'desc' },
    take: boundedLimit(req.query?.limit),
  });
  res.status(200).json({
    error: false,
    count: runs.length,
    boostRuns: runs.map(summarizeBoostRun),
  });
}

export async function getBoostRun(req, res) {
  const run = await prisma.boostRun.findFirst({
    where: { id: req.params.runId, tenantId: req.params.id },
  });
  if (!run) throw new AppError('Boost çalışması bulunamadı.', 404);
  res.status(200).json({ error: false, boostRun: run });
}

export async function rollbackBoostRunHandler(req, res) {
  const run = await rollbackBoostRun(req.params.id, req.params.runId, {
    reason: req.body?.reason,
  });
  res.status(200).json({
    error: false,
    message: 'Boost çalışmasının önceki varlık snapshot’ı geri yüklendi.',
    boostRun: summarizeBoostRun(run),
  });
}

export default { listBoostRuns, getBoostRun, rollbackBoostRunHandler };
