/**
 * Tenant-scoped BoostRun geçmişi, snapshot detayı ve geri alma uçları.
 */

import prisma from '../services/db/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { rollbackBoostRun, summarizeBoostRun } from '../services/boost/runService.js';
import { verifyBoostDeployment, measureBoostImpact } from '../services/boost/boostVerifier.js';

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

/**
 * Manuel doğrulama: canlı dağıtımı (JSON-LD + /llms.txt) şimdi kontrol et
 * (GENERATED/FAILED→DEPLOYED), DEPLOYED + 7g geçtiyse etkiyi ölç (→VERIFIED).
 * Haftalık ajanı beklemeden panelden tetiklenir. Canlı site çekildiği için
 * birkaç saniye sürebilir.
 */
export async function verifyBoostRunHandler(req, res) {
  const tenantId = req.params.id;
  const runId = req.params.runId;
  const existing = await prisma.boostRun.findFirst({ where: { id: runId, tenantId } });
  if (!existing) throw new AppError('Boost çalışması bulunamadı.', 404);
  if (existing.status === 'VERIFIED' || existing.status === 'ROLLED_BACK') {
    throw new AppError('Bu boost zaten sonuçlandı (kanıtlandı/geri alındı).', 409);
  }

  let deploy = null;
  let impact = null;
  if (existing.status === 'DEPLOYED') {
    deploy = { status: 'DEPLOYED', reason: 'already_deployed' };
  } else {
    try {
      deploy = await verifyBoostDeployment(runId);
    } catch (err) {
      deploy = { error: err.message };
    }
  }
  const afterDeploy = await prisma.boostRun.findFirst({ where: { id: runId, tenantId } });
  if (afterDeploy?.status === 'DEPLOYED') {
    try {
      impact = await measureBoostImpact(runId);
    } catch (err) {
      impact = { error: err.message };
    }
  }

  const final = await prisma.boostRun.findFirst({ where: { id: runId, tenantId } });
  res.status(200).json({ error: false, boostRun: summarizeBoostRun(final), deploy, impact });
}

export default { listBoostRuns, getBoostRun, rollbackBoostRunHandler, verifyBoostRunHandler };
