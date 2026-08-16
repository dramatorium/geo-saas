/**
 * AI Writer ORKESTRASYONU: bağlam topla → üret → DRAFT revision yaz → doğrula.
 *
 * ⚠️⚠️ ÜÇ KORUMA BİRDEN, ÜÇÜ DE FARKLI BİR ŞEYİ KORUYOR:
 *
 *   1. KUYRUK TEKİLLEŞTİRMESİ (services/queue/index.js → enqueueStudioWrite)
 *      Aynı isteğin iki kez KUYRUĞA girmesini engeller. Koruduğu şey PARA:
 *      ikinci iş hiç başlamaz, ikinci LLM çağrısı yapılmaz.
 *
 *   2. İÇERİK-HASH TEKİLLEŞTİRMESİ (bu dosya)
 *      Model AYNI çıktıyı ikinci kez üretirse ikinci revision satırı açılmaz.
 *      Koruduğu şey KULLANICI DENEYİMİ: birbirinin aynı üç taslak arasında
 *      seçim yaptırmak. Parayı korumaz (üretim zaten yapıldı).
 *
 *   3. KOTA REZERVASYONU (services/billing/usageService.js)
 *      Üretimden ÖNCE rezerve edilir, başarıda tüketilir, hatada bırakılır.
 *      Koruduğu şey MUHASEBE: plan limiti aşılmasın, başarısız üretim kotadan
 *      yemesin.
 *
 *   Üçü karıştırılırsa tipik sonuç şu olur: kuyruk tekilleştirmesi olmadan
 *   çift tıklama iki LLM faturası yazar; hash tekilleştirmesi olmadan panel
 *   aynı metni üç kez gösterir; rezervasyon olmadan kota hiç düşmez.
 *
 * ⚠️ ÜRETİLEN İÇERİK ASLA DOĞRUDAN YAYINLANMAZ: revision DRAFT doğar ve bu
 *    dosya onay/dağıtım fonksiyonlarını ÇAĞIRMAZ.
 */

import prisma from '../db/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import logger from '../logger.js';
import {
  USAGE_OPERATIONS,
  consumeUsageReservation,
  releaseUsageReservation,
  reserveUsage,
} from '../billing/usageService.js';
import { getBrandProfile } from '../brand/brandProfile.js';
import { buildSourceGapAnalysis } from '../citation/sourceGap.js';
import { latestCompleteMetric } from '../citation/measurement.js';
import { htmlToText } from '../brand/htmlSanitizer.js';
import { WRITER_TASKS, runWriter } from './aiWriter.js';
import { getDocument, listDocuments } from './documentService.js';
import { createRevision } from './revisionService.js';
import { latestAnalysis } from './analysisService.js';
import { normalizeSeo, seoContentHash } from './seoShape.js';
import { validateRevision } from './validationRunner.js';

/** Bağlam olarak taşınacak en fazla iç bağlantı adayı. */
const MAX_LINK_CANDIDATES = 30;

/**
 * Üretim için bağlam toplar.
 *
 * ⚠️ GÖRÜNÜRLÜK VERİSİ VARSA GİRER, YOKSA GİRMEZ. Boş bir "sorular" listesi
 *    prompt"a `## KULLANICILARIN SORDUĞU SORULAR` başlığı altında hiçbir şey
 *    yazmadan girseydi model o boşluğu kendi uydurduğu sorularla doldururdu.
 */
export async function buildWriterContext({ tenantId, documentId, task, options = {} }) {
  const document = await getDocument(tenantId, documentId);

  const [profile, tenant, analysis] = await Promise.all([
    getBrandProfile(tenantId),
    prisma.tenant.findFirst({ where: { id: tenantId } }),
    latestAnalysis(tenantId, documentId),
  ]);

  const live = await prisma.seoConfiguration.findFirst({ where: { tenantId, documentId } });
  const pageText = live
    ? [live.title, live.metaDescription, live.llmsTxt].filter(Boolean).join('\n')
    : '';

  let siteLinks = [];
  if (task === 'INTERNAL_LINKS') {
    const documents = await listDocuments(tenantId, { take: MAX_LINK_CANDIDATES + 1 });
    siteLinks = documents
      .filter((doc) => doc.id !== documentId)
      .slice(0, MAX_LINK_CANDIDATES)
      .map((doc) => ({ url: doc.canonicalUrl, title: doc.title || null }));
  }

  return {
    task,
    options,
    profile,
    document,
    pageText,
    analysis: analysis?.findings ? { findings: analysis.findings } : null,
    queries: Array.isArray(tenant?.trackedQueries) ? tenant.trackedQueries : [],
    sourceGaps: await collectSourceGaps(tenantId),
    siteLinks,
  };
}

/**
 * Rakiplerin alıntılandığı, bizde eksik olan konular.
 *
 * ⚠️⚠️ VERİ YOKSA BOŞ DİZİ DÖNER ve prompt"a o başlık HİÇ GİRMEZ
 *    (services/studio/aiWriter.js → buildPrompt). Boş bir "eksik konular"
 *    başlığı modele doldurulacak bir boşluk sunardı ve model oraya kendi
 *    uydurduğu rakip adlarını yazardı.
 *
 * ⚠️ Kaynak MEVCUT ölçüm: tamamlanmış son atıf taraması + kayıtlı rakipler.
 *    Yeni bir ölçüm KOŞTURMUYORUZ; içerik üretimi bir tarama tetiklemesin
 *    (ücretli API ve beklenmeyen kota tüketimi).
 */
export async function collectSourceGaps(tenantId, { max = 10 } = {}) {
  try {
    const [metrics, tenant, competitors] = await Promise.all([
      prisma.citationMetric.findMany({ where: { tenantId }, orderBy: { scannedAt: 'desc' }, take: 30 }),
      prisma.tenant.findFirst({ where: { id: tenantId }, select: { url: true } }),
      prisma.competitor.findMany({ where: { tenantId } }),
    ]);
    const metric = latestCompleteMetric(metrics);
    if (!metric || !tenant?.url) return [];

    const analysis = buildSourceGapAnalysis({ metric, tenant, competitors });
    const gaps = Array.isArray(analysis?.gaps) ? analysis.gaps : [];

    return gaps
      .slice(0, max)
      .map((gap) => {
        const konu = gap.gapQueries?.[0] || gap.queries?.[0] || null;
        if (!konu) return null;
        return gap.domain ? `${konu} (kaynak: ${gap.domain})` : konu;
      })
      .filter(Boolean);
  } catch (err) {
    // ⚠️ Kaynak boşluğu bir ZENGİNLEŞTİRME; alınamazsa üretim DURMAZ.
    //    Ama sessiz de kalmıyoruz.
    logger.warn('[studio-writer] kaynak boşluğu alınamadı', { tenantId, message: err?.message });
    return [];
  }
}

/**
 * Bir AI üretim isteğini uçtan uca yürütür.
 *
 * @param {object} p
 * @param {string} p.tenantId
 * @param {string} p.documentId
 * @param {string} p.task           WRITER_TASKS içinden
 * @param {string} [p.workspaceId]  Kota rezervasyonu için (yoksa rezervasyon yok)
 * @param {Function} [p.generateFn] Test seam"i
 * @returns {Promise<{revision:object, validation:object, deduplicated:boolean}>}
 */
export async function generateDraftRevision({
  tenantId,
  documentId,
  task,
  options = {},
  workspaceId = null,
  createdById = null,
  generateFn = null,
} = {}) {
  if (!WRITER_TASKS.includes(task)) throw new AppError(`Bilinmeyen AI Writer görevi: ${task}`, 400);

  const context = await buildWriterContext({ tenantId, documentId, task, options });

  // ── Kota: üretimden ÖNCE rezerve et ────────────────────────────────
  // ⚠️ Workspace"siz tenant (operatör/pilot) kotasızdır; mevcut kalıp bu
  //    (bkz. services/queue/processors/seoCrawlProcessor.js → seoTaramaKapisi).
  let reservation = null;
  if (workspaceId) {
    reservation = await reserveUsage({
      workspaceId,
      operation: USAGE_OPERATIONS.CONTENT_DRAFT,
      tenantId,
      reason: `studio-writer:${task}`,
    });
    if (!reservation) {
      throw new AppError('İçerik üretim kotanız dolu. Planınızı yükseltebilir ya da dönem yenilenmesini bekleyebilirsiniz.', 429);
    }
  }

  let output;
  try {
    output = await runWriter(context, generateFn ? { generateFn } : {});
  } catch (err) {
    // Üretim olmadıysa kota YANMAZ.
    if (reservation) {
      await releaseUsageReservation(reservation.id, 'writer-failed').catch(() => {});
    }
    throw err;
  }

  try {
    const seo = normalizeSeo(output.seo);
    const contentHash = seoContentHash(seo, output.bodyHtml);

    // ── 2. koruma: aynı içerik ikinci kez satır açmaz ────────────────
    const existing = await prisma.contentRevision.findFirst({
      where: { tenantId, documentId, contentHash, state: 'DRAFT', origin: 'GENERATED_DRAFT' },
      orderBy: { createdAt: 'desc' },
    });
    if (existing) {
      // ⚠️ Kota YİNE DE tüketilir: LLM çağrısı gerçekten yapıldı ve para yandı.
      //    Tüketmemek, aynı istemi tekrarlayarak sınırsız üretim yapmanın yolu olurdu.
      if (reservation) {
        await consumeUsageReservation(reservation.id, { note: 'studio-writer (yinelenen içerik)' }).catch((err) => {
          logger.warn('[studio-writer] kota tüketimi yazılamadı', { message: err?.message });
        });
      }
      const validation = await validateRevision({ tenantId, revisionId: existing.id });
      return { revision: validation.revision, validation: validation.validation, deduplicated: true };
    }

    const revision = await createRevision({
      tenantId,
      documentId,
      seo,
      bodyHtml: output.bodyHtml,
      origin: 'GENERATED_DRAFT',
      rationale: output.rationale,
      claims: output.claims,
      createdById,
    });

    if (reservation) {
      await consumeUsageReservation(reservation.id, { note: `studio-writer:${task}` }).catch((err) => {
        logger.warn('[studio-writer] kota tüketimi yazılamadı', { message: err?.message });
      });
    }

    // Üretilen taslak HEMEN doğrulanır: kullanıcı panelde onu görür görmez
    // "yayınlanabilir mi" cevabını da görmeli.
    const { revision: validated, validation } = await validateRevision({ tenantId, revisionId: revision.id });
    return { revision: validated, validation, deduplicated: false };
  } catch (err) {
    if (reservation) {
      await releaseUsageReservation(reservation.id, 'writer-persist-failed').catch(() => {});
    }
    throw err;
  }
}

/**
 * Bir revision"ın ÖNCE/SONRA metin farkı (panelde gösterilir).
 * HTML"i değil GÖRÜNÜR METNİ karşılaştırıyoruz: kullanıcı etiket değişimini
 * değil anlam değişimini görmek istiyor.
 */
export function buildTextDiff(beforeHtml, afterHtml) {
  const before = htmlToText(beforeHtml || '');
  const after = htmlToText(afterHtml || '');
  return {
    before,
    after,
    changed: before !== after,
    beforeWords: before ? before.split(/\s+/).length : 0,
    afterWords: after ? after.split(/\s+/).length : 0,
  };
}

export default {
  buildWriterContext,
  generateDraftRevision,
  buildTextDiff,
};
