/**
 * Site graph koşusu: snapshot kur → C++ motorunu çalıştır → AnalysisRun yaz.
 *
 * ⚠️⚠️ SNAPSHOT'A HAM HTML GİRMEZ. C++ tarafına yalnız ÖNCEDEN NORMALİZE
 *    EDİLMİŞ metin ve ÇÖZÜLMÜŞ iç bağlantı kimlikleri gidiyor. URL çekme,
 *    yönlendirme takibi, DNS ve SSRF güvenliği mevcut Node/render katmanında
 *    KALIYOR; motor ağ görmüyor.
 *
 * ⚠️⚠️ BAĞLANTILAR KİMLİĞE ÇEVRİLİYOR (adres olarak gönderilmiyor). Motor adres
 *    normalizasyonu YAPMAZ; "https://a/x" ile "https://a/x/" onun için iki ayrı
 *    hedeftir. Eşleme burada, `canonicalUrlKey` ile yapılıyor — yani tek bir
 *    normalizasyon tanımı var ve o da JS tarafında.
 *
 * ⚠️ MOTOR YOKSA ya da ÇÖKERSE: AnalysisRun DEGRADED yazılır, `score` NULL
 *    kalır. "Sonuç 0" ile "ölçemedik" farklı cümleler.
 */

import { Prisma } from '@prisma/client';

import prisma from '../db/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import logger from '../logger.js';
import { canonicalUrlKey } from '../studio/urlKey.js';
import { htmlToText } from '../brand/htmlSanitizer.js';
import { SCHEMA_VERSION, runSiteGraph } from './engineClient.js';

export const SITE_GRAPH_ENGINE = 'okami-site-graph';

/** Tek koşuda motora gönderilecek en fazla sayfa. */
export const MAX_SNAPSHOT_PAGES = 5000;

/** Sayfa başına gönderilecek en fazla metin (bayt). */
export const MAX_PAGE_TEXT_BYTES = 200_000;

/**
 * Tenant'ın dokümanlarından snapshot kurar.
 *
 * @param {object} p
 * @param {Function} [p.textProvider] documentId -> metin (test seam"i / crawl kaynağı)
 */
export async function buildSnapshot({ tenantId, textProvider = null, previousSnapshotId = null } = {}) {
  if (!tenantId) throw new AppError('tenantId zorunlu.', 400);

  const documents = await prisma.contentDocument.findMany({
    where: { tenantId, isActive: true },
    orderBy: { discoveredAt: 'asc' },
    take: MAX_SNAPSHOT_PAGES,
  });

  // Adres anahtarı -> documentId eşlemesi: iç bağlantıları KİMLİĞE çeviriyoruz.
  const idByUrlKey = new Map();
  for (const doc of documents) idByUrlKey.set(doc.canonicalUrlKey, doc.id);

  const configs = await prisma.seoConfiguration.findMany({ where: { tenantId } });
  const configByDoc = new Map(configs.map((config) => [config.documentId, config]));

  const pages = [];
  for (const doc of documents) {
    const config = configByDoc.get(doc.id) || null;

    let text = '';
    if (typeof textProvider === 'function') {
      text = String((await textProvider(doc)) || '');
    } else if (config) {
      // Canlı yapılandırmadan türetilmiş metin: motorun benzerlik ölçümü için
      // yeterli sinyal. Ham sayfa gövdesi burada TUTULMUYOR.
      text = [config.title, config.metaDescription, config.llmsTxt]
        .filter((v) => typeof v === 'string' && v.trim())
        .join(' ');
    }
    if (text.includes('<')) text = htmlToText(text);
    if (Buffer.byteLength(text) > MAX_PAGE_TEXT_BYTES) {
      /* ⚠️⚠️ BAYT SAYIP KARAKTER KESMEK YANLIŞ (08-17 hata düzeltmesi).
         Denetim `Buffer.byteLength` ile BAYT sayıyordu ama kesme `slice` ile
         KARAKTER kesiyordu. Türkçe metinde ç/ğ/ı/ö/ş/ü iki bayt tuttuğu için
         sonuç sınırın iki katına kadar çıkabiliyordu, yani sınırın koruduğu şey
         (motora giden toplam boyut) korunmuyordu. Türkçe içerik bu ürünün ana
         girdisi, yani bu istisna değil kural.
         ⚠️ `Buffer.slice` UTF-8 karakterini ORTADAN bölebilir; o yüzden kesik
            bayt dizisi geçerli bir dizeye geri çevriliyor ve son bozuk karakter
            atılıyor. */
      const kesik = Buffer.from(text, 'utf8').subarray(0, MAX_PAGE_TEXT_BYTES);
      text = new TextDecoder('utf-8', { fatal: false }).decode(kesik).replace(/\uFFFD+$/, '');
    }

    // İç bağlantılar connectorMetadata içinden geliyor (connector keşfi doldurur).
    const rawLinks = Array.isArray(doc.connectorMetadata?.internalLinks)
      ? doc.connectorMetadata.internalLinks
      : [];
    const outgoing = [];
    for (const raw of rawLinks) {
      const key = canonicalUrlKey(raw);
      if (!key) continue;
      const targetId = idByUrlKey.get(key);
      // ⚠️ Site DIŞI hedefler atılıyor: iç bağlantı grafiği yalnız kendi
      //    sayfalarımızı içerir, yoksa PageRank kütlesi dışarı sızar.
      if (targetId && targetId !== doc.id) outgoing.push(targetId);
    }

    pages.push({
      documentId: doc.id,
      canonicalUrl: doc.canonicalUrl,
      normalizedText: normalizeForEngine(text),
      outgoingInternalLinks: [...new Set(outgoing)],
      topicIds: Array.isArray(doc.connectorMetadata?.topicIds) ? doc.connectorMetadata.topicIds : [],
      queryIds: Array.isArray(doc.connectorMetadata?.queryIds) ? doc.connectorMetadata.queryIds : [],
    });
  }

  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { url: true } });

  // Kök sayfalar: origin"in kendisiyle eşleşen doküman(lar).
  const rootKey = canonicalUrlKey(tenant?.url || '');
  const rootDocumentIds = rootKey && idByUrlKey.has(rootKey) ? [idByUrlKey.get(rootKey)] : [];

  return {
    schemaVersion: SCHEMA_VERSION,
    tenantId,
    siteOrigin: tenant?.url || '',
    previousSnapshotId: previousSnapshotId || '',
    rootDocumentIds,
    pages,
  };
}

/**
 * Türkçe-duyarlı normalizasyon.
 *
 * ⚠️⚠️ DİLE ÖZGÜ KÜÇÜLTME BURADA, C++'TA DEĞİL. C++ tarafı yerelden bağımsız
 *    kalmak zorunda (aynı ikili dosya her sunucuda aynı sonucu vermeli), o
 *    yüzden Türkçe'nin "I → ı" kuralı gibi dile özgü dönüşümler bu katmanda
 *    uygulanıyor. Sözleşme alanının adı da bunu söylüyor: `normalizedText`.
 */
export function normalizeForEngine(text) {
  return String(text || '')
    .toLocaleLowerCase('tr')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Bir site graph koşusu yürütür ve AnalysisRun yazar.
 *
 * @returns {Promise<{run:object, result:object|null, degraded:boolean}>}
 */
export async function runSiteGraphAnalysis({ tenantId, textProvider = null, timeoutMs = undefined, enginePath = null } = {}) {
  if (!tenantId) throw new AppError('tenantId zorunlu.', 400);

  // Önceki koşunun parmak izleri (snapshot farkı için).
  const previous = await prisma.analysisRun.findFirst({
    where: { tenantId, scope: 'SITE', engine: SITE_GRAPH_ENGINE, state: 'COMPLETED' },
    orderBy: { startedAt: 'desc' },
  });

  const snapshot = await buildSnapshot({ tenantId, textProvider, previousSnapshotId: previous?.id || null });
  if (previous?.metrics?.documentFingerprints && typeof previous.metrics.documentFingerprints === 'object') {
    snapshot.previousFingerprints = previous.metrics.documentFingerprints;
  }

  const run = await prisma.analysisRun.create({
    data: {
      tenantId,
      scope: 'SITE',
      state: 'RUNNING',
      analysisVersion: SCHEMA_VERSION,
      engine: SITE_GRAPH_ENGINE,
    },
  });

  /* ⚠️⚠️ KESME SESSIZ KALMIYOR (08-17 hata düzeltmesi). `MAX_SNAPSHOT_PAGES`
     (5000) sınırı en eskilerden alıyor ve `idByUrlKey` yalnız o kümeden
     kuruluyor; 5001+'e giden her iç bağlantı "site dışı" sayılıp atılıyordu.
     Sonuç: yalnız kesilen bölümden bağlantı alan sayfalar motora YETİM olarak
     gidiyor ve rapor "N sayfaya hiçbir yerden iç bağlantı verilmemiş" diyerek
     kullanıcıya VAR OLMAYAN bir sorunu düzelttiriyordu. Kesme bilgisi hiçbir
     yere yazılmadığı için sonuç "yanlış" değil, "yanlış olduğu görünmez"di. */
  const kesildi = snapshot.pages.length >= MAX_SNAPSHOT_PAGES;
  if (kesildi) {
    logger.warn('[site-graph] snapshot kesildi', { tenantId, limit: MAX_SNAPSHOT_PAGES });
  }

  /* ⚠️⚠️ KAYIT AÇILDIYSA MUTLAKA KAPANMALI (08-17 hata düzeltmesi). `runSiteGraph`
     hiçbir try/catch içinde değildi: `engineClient` içindeki `JSON.stringify`
     `MAX_INPUT_BYTES` denetiminden ÖNCE çalışıyor ve devasa bir snapshot'ta
     V8'in dize sınırına takılıp `RangeError` fırlatabiliyor. O hata yakalanmayınca
     `AnalysisRun` sonsuza kadar RUNNING kalıyor: panel "analiz sürüyor" diyor,
     hiçbir zaman bitmiyor ve yeni koşu da açılamıyor. */
  let outcome;
  try {
    outcome = await runSiteGraph(snapshot, { timeoutMs, enginePath });
  } catch (err) {
    logger.error('[site-graph] motor çağrısı istisna attı', { tenantId, message: err?.message });
    await prisma.analysisRun.updateMany({
      where: { id: run.id, tenantId },
      data: {
        state: 'DEGRADED',
        degraded: true,
        degradedReason: 'internal_error',
        score: null,
        metrics: { pageCount: snapshot.pages.length, truncated: kesildi },
        completedAt: new Date(),
      },
    });
    return { runId: run.id, degraded: true, degradedReason: 'internal_error' };
  }

  if (!outcome.ok) {
    logger.warn('[site-graph] koşu tamamlanamadı', {
      tenantId,
      reason: outcome.degradedReason,
      exitCode: outcome.exitCode,
    });
    await prisma.analysisRun.updateMany({
      where: { id: run.id, tenantId },
      data: {
        state: 'DEGRADED',
        degraded: true,
        degradedReason: outcome.degradedReason,
        // ⚠️ SKOR NULL KALIYOR. 0 yazmak "site graph skorunuz sıfır" diye
        //    okunurdu; oysa doğru cevap "ölçemedik".
        score: null,
        metrics: { durationMs: outcome.durationMs, pageCount: snapshot.pages.length },
        completedAt: new Date(),
      },
    });
    return {
      run: await prisma.analysisRun.findFirst({ where: { id: run.id, tenantId } }),
      result: null,
      degraded: true,
    };
  }

  const result = outcome.result;
  const findings = buildFindings(result, kesildi);

  await prisma.analysisRun.updateMany({
    where: { id: run.id, tenantId },
    data: {
      state: 'COMPLETED',
      degraded: false,
      degradedReason: null,
      engineVersion: result.engineVersion || null,
      findings: findings.length ? findings : Prisma.DbNull,
      metrics: {
        ...result.metrics,
        documentFingerprints: result.documentFingerprints,
        pageRanks: result.pageRanks,
        clickDepths: result.clickDepths,
        orphanDocumentIds: result.orphanDocumentIds,
        deadEndDocumentIds: result.deadEndDocumentIds,
        similarityClusters: result.similarityClusters,
        cannibalizationCandidates: result.cannibalizationCandidates,
        internalLinkOpportunities: result.internalLinkOpportunities,
        snapshotDiff: result.snapshotDiff,
        durationMs: outcome.durationMs,
        /* ⚠️ Kesme SESSİZ KALMIYOR: panel "bu koşu ilk N sayfayla sınırlı"
           diyebilsin. Sessiz kesme, sonucu "yanlış" değil "yanlış olduğu
           görünmez" yapardı. */
        truncated: kesildi,
        snapshotPageCount: snapshot.pages.length,
      },
      // ⚠️ Site graph SKOR ÜRETMİYOR, bilerek. Grafik sağlığını tek bir sayıya
      //    indirmek (orphan sayısı + derinlik + kopya) uydurma bir ölçüt olurdu;
      //    bulgular sayılabilir ve doğrulanabilir, "skor" değil.
      score: null,
      completedAt: new Date(),
    },
  });

  return {
    run: await prisma.analysisRun.findFirst({ where: { id: run.id, tenantId } }),
    result,
    degraded: false,
  };
}

/**
 * Motor çıktısını panelin okuduğu bulgu listesine çevirir.
 *
 * @param {object} result Motor çıktısı.
 * @param {boolean} [kesildi] Snapshot `MAX_SNAPSHOT_PAGES` sınırında kesildi mi.
 */
export function buildFindings(result, kesildi = false) {
  const findings = [];
  const orphans = Array.isArray(result?.orphanDocumentIds) ? result.orphanDocumentIds : [];
  const deadEnds = Array.isArray(result?.deadEndDocumentIds) ? result.deadEndDocumentIds : [];
  const clusters = Array.isArray(result?.similarityClusters) ? result.similarityClusters : [];
  const cannibals = Array.isArray(result?.cannibalizationCandidates) ? result.cannibalizationCandidates : [];

  /* ⚠️⚠️ KESİLMİŞ KOŞUDA YETİM/ÇIKMAZ BULGUSU ÜRETİLMİYOR (08-17 düzeltmesi).
     `MAX_SNAPSHOT_PAGES` sınırı en eski sayfaları alıyor ve `idByUrlKey` yalnız
     o kümeden kuruluyor; sınırın DIŞINDA kalan bir sayfadan gelen iç bağlantı
     "site dışı" sayılıp atılıyor. Yani yalnız kesilen bölümden bağlantı alan
     sayfalar motora YETİM olarak gidiyor ve rapor "N sayfaya hiçbir yerden iç
     bağlantı verilmemiş" diyerek kullanıcıya VAR OLMAYAN bir sorunu
     düzelttiriyordu.
     ⚠️ Yanlış olduğunu BİLDİĞİMİZ bir bulguyu göstermemek, göstermekten iyidir.
        Kesme bilgisi `metrics.truncated` ile ayrıca raporlanıyor, yani sessizce
        gizlemiyoruz: kullanıcı koşunun sınırlı olduğunu görüyor.
     ⚠️ Kopya kümeleri ve cannibalization kesmeden ETKİLENMİYOR (ikisi de sayfa
        çiftleri üzerinde çalışıyor, grafiğin tamamına bağlı değil), o yüzden
        onlar üretilmeye devam ediyor. */
  if (orphans.length && !kesildi) {
    findings.push({
      code: 'GRAPH_ORPHAN_PAGES',
      severity: 'warning',
      message: `${orphans.length} sayfaya sitenizin hiçbir yerinden iç bağlantı verilmemiş.`,
      suggestion: 'İlgili sayfalardan bu sayfalara bağlantı ekleyin.',
      documentIds: orphans.slice(0, 50),
    });
  }
  if (deadEnds.length && !kesildi) {
    findings.push({
      code: 'GRAPH_DEAD_ENDS',
      severity: 'info',
      message: `${deadEnds.length} sayfadan başka hiçbir sayfaya bağlantı yok.`,
      suggestion: 'Okuyucuyu bir sonraki adıma taşıyacak bağlantılar ekleyin.',
      documentIds: deadEnds.slice(0, 50),
    });
  }
  if (clusters.length) {
    findings.push({
      code: 'GRAPH_DUPLICATE_CONTENT',
      severity: 'warning',
      message: `${clusters.length} grupta birbirine çok benzeyen içerik bulundu.`,
      suggestion: 'Kopya sayfaları birleştirmeyi ya da kanonik adres vermeyi değerlendirin.',
      clusters: clusters.slice(0, 20),
    });
  }
  if (cannibals.length) {
    findings.push({
      code: 'GRAPH_CANNIBALIZATION',
      severity: 'warning',
      message: `${cannibals.length} sayfa çifti aynı sorguyu hedefliyor ve içerikleri benziyor.`,
      // ⚠️ "Sil" DEMİYORUZ: hangi sayfanın kalacağı bir ürün kararı.
      suggestion: 'Hangi sayfanın o sorgu için ana sayfa olacağına karar verin.',
      candidates: cannibals.slice(0, 20),
    });
  }
  return findings;
}

export default {
  SITE_GRAPH_ENGINE,
  MAX_SNAPSHOT_PAGES,
  buildSnapshot,
  normalizeForEngine,
  runSiteGraphAnalysis,
  buildFindings,
};
