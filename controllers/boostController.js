/**
 * Tenant-scoped BoostRun geçmişi, snapshot detayı ve geri alma uçları.
 */

import prisma from '../services/db/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { rollbackBoostRun, summarizeBoostRun } from '../services/boost/runService.js';
import { verifyBoostDeployment, measureBoostImpact } from '../services/boost/boostVerifier.js';
/* ⚠️ 08-18'de eksikti ve hata YOLUNUN KENDİSİ patlıyordu: aşağıdaki iki `catch`
   bloğu `logger.warn` çağırıyor ama import yoktu, yani sağlayıcı hatası
   oluştuğu anda `ReferenceError: logger is not defined` fırlıyordu. Sonuç:
   bilerek yazılmış "ham sağlayıcı mesajını gövdeye sızdırma, makine-okur koda
   çevir" davranışı hiç çalışmıyor, kullanıcı `DEPLOY_VERIFY_FAILED` yerine
   500 alıyor ve amaçlanan log satırı hiç yazılmıyordu. */
import logger from '../services/logger.js';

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
    throw new AppError('Bu boost zaten sonuçlandı (doğrulandı/geri alındı).', 409);
  }

  let deploy = null;
  let impact = null;
  if (existing.status === 'DEPLOYED') {
    deploy = { status: 'DEPLOYED', reason: 'already_deployed' };
  } else {
    try {
      deploy = await verifyBoostDeployment(runId);
    } catch (err) {
      /* ⚠️⚠️ HAM MESAJ GÖVDEYE GİTMİYOR (08-17 hata düzeltmesi). `err.message`
         axios iç adresini ya da Prisma metnini taşıyabiliyor ve bu yanıt 200
         `error:false` olduğu için `errorHandler.clientMessage()` bu yolu HİÇ
         görmüyordu, yani prod maskesi devreye girmiyordu. Gövdede yalnız
         makine-okur kod var; mesaj loga ve Sentry'ye gidiyor. */
      logger.warn('[boost] dağıtım doğrulaması patladı', { runId, error: err?.message });
      deploy = { error: true, code: 'DEPLOY_VERIFY_FAILED' };
    }
  }
  const afterDeploy = await prisma.boostRun.findFirst({ where: { id: runId, tenantId } });
  if (afterDeploy?.status === 'DEPLOYED') {
    try {
      impact = await measureBoostImpact(runId);
    } catch (err) {
      // ⚠️ Aynı gerekçe (bkz. yukarı): ham mesaj yerine makine-okur kod.
      logger.warn('[boost] etki ölçümü patladı', { runId, error: err?.message });
      impact = { error: true, code: 'IMPACT_MEASURE_FAILED' };
    }
  }

  const final = await prisma.boostRun.findFirst({ where: { id: runId, tenantId } });
  res.status(200).json({ error: false, boostRun: summarizeBoostRun(final), deploy, impact });
}

export default { listBoostRuns, getBoostRun, rollbackBoostRunHandler, verifyBoostRunHandler };
