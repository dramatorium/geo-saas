/**
 * AnalysisRun orkestrasyonu — analizi çalıştırır, sonucu kalıcılaştırır.
 *
 * ⚠️⚠️ BAŞARISIZLIK SESSİZ GEÇMEZ. Sayfa çekilemediğinde ya da motor
 *    çalışmadığında kayıt COMPLETED yazılmıyor; FAILED ya da DEGRADED yazılıyor
 *    ve sebebi makine-okur bir kodda duruyor. Panelin "skorunuz 0" demesi ile
 *    "ölçemedik" demesi apayrı iki cümle; ilkini yazmak kullanıcıya yalan söyler.
 *
 * ⚠️ AĞ GÜVENLİĞİ MEVCUT KATMANDA KALIYOR. Sayfa çekimi `services/ssrfGuard.js`
 *    üzerinden gidiyor (özel IP, yönlendirme ve boyut sınırları orada). Bu dosya
 *    yeni bir fetch yolu AÇMIYOR.
 */

import { Prisma } from '@prisma/client';
import crypto from 'crypto';

import prisma from '../db/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { safeGet, FETCH_LIMITS } from '../ssrfGuard.js';
import { htmlWithRenderFallback } from '../render/renderClient.js';
import logger from '../logger.js';
import { getDocument, markDocumentAnalyzed } from './documentService.js';
import { ANALYSIS_VERSION, ANALYZER_ENGINE, analyzeHtml, extractPageSignals } from './pageAnalyzer.js';

/** Bir analiz kaydının bu süreden eskisi bayat sayılır. */
export const FRESH_HOURS = 6;

function fingerprint(html) {
  return crypto.createHash('sha256').update(String(html || '')).digest('hex');
}

/**
 * Bir dokümanı analiz eder ve AnalysisRun yazar.
 *
 * @param {object} p
 * @param {Function} [p.fetchFn]  Test seam"i (varsayılan: SSRF korumalı GET).
 */
export async function runDocumentAnalysis({
  tenantId,
  documentId,
  fetchFn = null,
  renderFn = null,
} = {}) {
  const document = await getDocument(tenantId, documentId);

  const run = await prisma.analysisRun.create({
    data: {
      tenantId,
      documentId,
      scope: 'DOCUMENT',
      state: 'RUNNING',
      analysisVersion: ANALYSIS_VERSION,
      engine: ANALYZER_ENGINE,
    },
  });

  try {
    /* ⚠️ `FETCH_LIMITS.maxContentLength` diye bir alan YOK (08-19 düzeltmesi).
       Anahtarlar: ROBOTS_TXT, LLMS_TXT, JSON_API, PAGE_HTML. Var olmayan alan
       `undefined` dönüyor, `resolveResponseLimit` de 8 MB"lık emniyet supabına
       düşüyordu; yani kod "en-az-yetki limiti veriyorum" derken sessizce
       TAVANI veriyordu. Doğrusu PAGE_HTML = 4 MB.
       ⚠️ Bu satırın kelimesi kelimesine aynısı `services/connectors/
       liveVerifier.js`te 08-17"de düzeltilmişti; Studio yolu o turda atlanmış.
       Nöbetçi artık İKİSİNİ de tarıyor (test/fetch-limits.test.js) ve ayrıca
       tanınmayan her `FETCH_LIMITS.<alan>` kullanımını repo genelinde arıyor. */
    const getter = fetchFn || ((url) => safeGet(url, { maxContentLength: FETCH_LIMITS.PAGE_HTML }));
    const response = await getter(document.canonicalUrl);
    const staticHtml = typeof response === 'string' ? response : (response?.data ?? '');

    if (!staticHtml || typeof staticHtml !== 'string') {
      return finishRun(run.id, tenantId, {
        state: 'FAILED',
        degraded: true,
        degradedReason: 'empty_response',
        note: 'Sayfa içeriği alınamadı.',
      });
    }

    let html = staticHtml;
    try {
      html = await htmlWithRenderFallback(document.canonicalUrl, staticHtml, renderFn ? { renderFn } : {});
    } catch (err) {
      // Render sidecar"ı yoksa/çöktüyse STATİK HTML ile devam ediyoruz ama
      // sonucu DEGRADED işaretliyoruz: JS ile çizilen bir sayfada statik HTML
      // eksik ölçüm demektir ve bunu "tam sonuç" diye sunmak yanlış olurdu.
      logger.warn('[studio-analysis] render fallback başarısız', { documentId, message: err?.message });
      const result = analyzeHtml(staticHtml);
      return finishRun(run.id, tenantId, {
        state: 'DEGRADED',
        degraded: true,
        degradedReason: 'render_unavailable',
        result,
        fingerprint: fingerprint(staticHtml),
        documentId,
      });
    }

    const result = analyzeHtml(html);
    return finishRun(run.id, tenantId, {
      state: 'COMPLETED',
      degraded: false,
      result,
      fingerprint: fingerprint(html),
      documentId,
    });
  } catch (err) {
    logger.warn('[studio-analysis] analiz başarısız', { documentId, message: err?.message });
    return finishRun(run.id, tenantId, {
      state: 'FAILED',
      degraded: true,
      degradedReason: classifyFailure(err),
      note: 'Sayfa analiz edilemedi.',
    });
  }
}

/**
 * Hata sınıfını makine-okur bir koda indirger (ham hata mesajı DIŞARI ÇIKMAZ).
 *
 * ⚠️ ZAMAN AŞIMI ÜÇ FARKLI YAZIMLA GELİYOR ve üçü de aranmak zorunda:
 *    `ETIMEDOUT` (Node soket), `ESOCKETTIMEDOUT`, `timeout of 8000ms exceeded`
 *    (axios). Yalnız 'timeout' alt dizesine bakan bir eşleştirme `ETIMEDOUT`u
 *    KAÇIRIR (içinde "timeout" geçmiyor, "timedout" geçiyor) ve gerçek bir
 *    zaman aşımı genel `fetch_failed` diye kaydedilirdi. Bu depoda testle
 *    ölçüldü.
 */
function classifyFailure(err) {
  const message = String(err?.message || '').toLowerCase();
  const code = String(err?.code || '').toUpperCase();
  if (
    message.includes('timeout')
    || message.includes('timedout')
    || code === 'ECONNABORTED'
    || code === 'ETIMEDOUT'
    || code === 'ESOCKETTIMEDOUT'
  ) return 'timeout';
  if (message.includes('ssrf') || message.includes('özel') || message.includes('private')) return 'blocked_url';
  if (message.includes('enotfound') || message.includes('dns')) return 'dns_error';
  if (message.includes('too large') || message.includes('maxcontentlength')) return 'response_too_large';
  return 'fetch_failed';
}

async function finishRun(runId, tenantId, { state, degraded, degradedReason, result = null, fingerprint: fp = null, note = null, documentId = null }) {
  await prisma.analysisRun.updateMany({
    where: { id: runId, tenantId },
    data: {
      state,
      degraded: Boolean(degraded),
      degradedReason: degradedReason || null,
      findings: result?.findings ? result.findings : Prisma.DbNull,
      metrics: result
        ? { signals: result.signals, deductions: result.deductions, notMeasured: result.notMeasured, note }
        : (note ? { note } : Prisma.DbNull),
      score: typeof result?.score === 'number' ? result.score : null,
      completedAt: new Date(),
    },
  });

  if (fp && documentId) {
    await markDocumentAnalyzed(tenantId, documentId, {
      contentFingerprint: fp,
      analysisVersion: ANALYSIS_VERSION,
    }).catch(() => { /* damga yazılamazsa analiz yine de geçerli */ });
  }

  return prisma.analysisRun.findFirst({ where: { id: runId, tenantId } });
}

/** Dokümanın en son analizi (yoksa null). */
export async function latestAnalysis(tenantId, documentId) {
  if (!tenantId || !documentId) throw new AppError('tenantId ve documentId zorunlu.', 400);
  return prisma.analysisRun.findFirst({
    where: { tenantId, documentId, scope: 'DOCUMENT' },
    orderBy: { startedAt: 'desc' },
  });
}

/** Analiz taze mi? Bayatsa panel "yeniden çalıştır" der. */
export function isFresh(run, { now = Date.now(), hours = FRESH_HOURS } = {}) {
  if (!run?.completedAt) return false;
  if (run.analysisVersion !== ANALYSIS_VERSION) return false; // kural seti değişti
  return now - new Date(run.completedAt).getTime() < hours * 60 * 60 * 1000;
}

/**
 * Analiz motorunun SAĞLIK durumu — panelin "motor bozuk mu" göstergesi.
 *
 * ⚠️ Son koşulardaki DEGRADED/FAILED oranına bakıyor. Tek bir başarısızlık
 *    motor arızası değildir (müşterinin sitesi o an kapalı olabilir); oran
 *    yüksekse gerçek bir sorun vardır.
 */
export async function analysisEngineHealth(tenantId, { take = 20 } = {}) {
  const runs = await prisma.analysisRun.findMany({
    where: { tenantId, scope: 'DOCUMENT' },
    orderBy: { startedAt: 'desc' },
    take,
  });
  if (!runs.length) {
    return { state: 'unknown', total: 0, degraded: 0, failed: 0, message: 'Henüz analiz çalışmadı.' };
  }

  const failed = runs.filter((r) => r.state === 'FAILED').length;
  const degraded = runs.filter((r) => r.state === 'DEGRADED').length;
  const bad = failed + degraded;
  const ratio = bad / runs.length;

  let state = 'healthy';
  let message = 'Analiz motoru çalışıyor.';
  if (ratio >= 0.5) {
    state = 'unhealthy';
    message = `Son ${runs.length} analizin ${bad} tanesi eksik ya da başarısız. Sonuçlar güvenilir değil.`;
  } else if (bad > 0) {
    state = 'partial';
    message = `Son ${runs.length} analizin ${bad} tanesi eksik tamamlandı.`;
  }

  return { state, total: runs.length, degraded, failed, message };
}

export default {
  FRESH_HOURS,
  runDocumentAnalysis,
  latestAnalysis,
  isFresh,
  analysisEngineHealth,
  extractPageSignals,
};
