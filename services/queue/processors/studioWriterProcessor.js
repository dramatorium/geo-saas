/**
 * Studio AI Writer Processor — sayfa seviyesinde içerik üretiminin kuyruk yolu.
 *
 * ⚠️⚠️ TEKRAR DENENMEZ (`attempts: 1`, services/queue/index.js). Her deneme yeni
 *    bir LLM faturası ve model deterministik olmadığı için birbirinden farklı
 *    taslaklar demek. Bu yüzden bu işlemci HATA FIRLATMAKTAN kaçınıyor: kota /
 *    plan kararları `{skipped, skipKod}` sözleşmesiyle dönüyor
 *    (services/queue/jobSkip.js), yalnız gerçek arızalar fırlıyor.
 *
 * ⚠️ ÜRETİLEN İÇERİK YAYINLANMAZ. `generateDraftRevision` DRAFT revision yazar
 *    ve doğrular; onay ve dağıtım İNSANDA kalır. Bu işlemcide approve/deploy
 *    çağıran bir satır YOK.
 */

import prisma from '../../db/prisma.js';
import logger from '../../logger.js';
import { ATLAMA_KODLARI } from '../jobSkip.js';
import { generateDraftRevision } from '../../studio/writerService.js';
import { WRITER_TASKS } from '../../studio/aiWriter.js';

/**
 * @param {object} job BullMQ işi: { tenantId, documentId, task, options, workspaceId, createdById }
 */
export async function processStudioWrite(job, { db = prisma, generateFn = null } = {}) {
  const { tenantId, documentId, task, options = {}, createdById = null } = job?.data || {};

  if (!tenantId) throw new Error('studio-write: "tenantId" gerekli.');
  if (!documentId) throw new Error('studio-write: "documentId" gerekli.');
  if (!WRITER_TASKS.includes(task)) {
    // Bilinmeyen görev bir ARIZA değil, yanlış istek: tekrar denemek düzeltmez.
    return { tenantId, documentId, skipped: `bilinmeyen görev: ${task}`, skipKod: ATLAMA_KODLARI.BILINMEYEN };
  }

  const tenant = await db.tenant.findFirst({ where: { id: tenantId }, select: { id: true, workspaceId: true } });
  if (!tenant) {
    return { tenantId, skipped: 'tenant bulunamadı', skipKod: ATLAMA_KODLARI.BILINMEYEN };
  }

  try {
    const { revision, validation, deduplicated } = await generateDraftRevision({
      tenantId,
      documentId,
      task,
      options,
      // ⚠️ Workspace işin verisinden DEĞİL tenant'tan okunuyor: iş verisi
      //    istemciden gelebiliyor ve oradaki workspaceId başka bir hesabın
      //    kotasından harcama yapmanın yolu olurdu.
      workspaceId: tenant.workspaceId || null,
      createdById,
      generateFn,
    });

    logger.info('[studio-write] taslak üretildi', {
      tenantId,
      documentId,
      task,
      revisionId: revision.id,
      validationState: revision.validationState,
      deduplicated,
    });

    return {
      tenantId,
      documentId,
      task,
      revisionId: revision.id,
      validationPassed: Boolean(validation?.passed),
      deduplicated,
    };
  } catch (err) {
    // Kota dolu bir ARIZA DEĞİL: tekrar denemek de düzeltmez, kullanıcıya
    // gösterilecek bir plan kararıdır.
    if (err?.statusCode === 429) {
      return { tenantId, documentId, skipped: 'içerik üretim kotası dolu', skipKod: ATLAMA_KODLARI.KOTA };
    }
    throw err;
  }
}

export default { processStudioWrite };
