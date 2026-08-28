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

    /* İç bağlantılar `connectorMetadata.internalLinks` içinden geliyor.
       ⚠️⚠️ 08-28'e kadar BU ALANI ÜRETİMDE HİÇBİR ŞEY YAZMIYORDU (tek yazıcı
          `wordpressConnector.discoverDocuments` idi ve yalnız
          `{postType, modified}` yazıyordu; alanı dolduran tek yer testlerdi).
          Yani bu döngü her müşteride, her koşuda boş dönüyor, motor edges=0
          görüyor ve BÜTÜN sayfalar "yetim" + "çıkışsız" ilan ediliyordu.
          Ölçüldü (derlenmiş motor): 6 sayfa, edges=0, orphanCount=5,
          deadEndCount=6, clickDepth kök dışında hep null.
          İki ucu birden düzeltildi: connector artık bağlantıları çıkarıyor
          (aynı ayrıştırıcı: `technicalCrawl.extractLinks`) ve aşağıdaki
          `linkDataAvailable` kapısı veri gerçekten yokken bulgu ürettirmiyor.
       ⚠️ Bağlantı verisi olmayan kaynaklar HÂLÂ VAR (elle eklenen sayfa,
          sitemap keşfi, EDGE/manuel connector), o yüzden kapı kalıcı. */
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
 * Bu snapshot'ta GERÇEK iç bağlantı verisi var mı.
 *
 * ⚠️⚠️ "SIFIR BAĞLANTI" İLE "BAĞLANTIYA BAKMADIK" AYNI ŞEY DEĞİL. Grafiğin
 *    hiç kenarı yoksa motor matematiksel olarak doğru bir cevap veriyor
 *    ("her sayfa yetim") ama ÜRÜN olarak bu cevap yanlış: kullanıcının
 *    sitesinde bağlantı vardır, biz toplamamışızdır. Bu ayrımı yapmadan
 *    üretilen her bulgu uydurma bir teşhis olur.
 * ⚠️ Tek sayfalık bir sitede de `false` döner; o hâlde de bulgu üretmemek
 *    doğru davranış (tek sayfaya "yetim" demek anlamsız).
 */
export function baglantiVerisiVar(snapshot) {
  const pages = Array.isArray(snapshot?.pages) ? snapshot.pages : [];
  return pages.some((page) => Array.isArray(page?.outgoingInternalLinks) && page.outgoingInternalLinks.length > 0);
}

/**
 * Bağlantı verisi TOPLANABİLMİŞ belgelerin kimlikleri.
 *
 * ⚠️⚠️ NEDEN KOŞU BAŞINA DEĞİL BELGE BAŞINA (2026-08-28 gerileme bulgusu).
 *    `baglantiVerisiVar` "tek sayfada bile kenar varsa veri var" diyor, ama
 *    bağlantı toplama YAZI TİPİ BAŞINA en-iyi-çaba: `discoverDocuments`
 *    `posts` ve `pages` için AYRI turlar atıyor, biri zaman aşımına ya da
 *    boyut tavanına takılırsa öteki geçiyor. O durumda koşu-başına kapı AÇIK
 *    kalıyor ve uydurma teşhis aynen geri geliyor: bütün YAZILAR "metninde
 *    başka sayfaya bağlantı yok" (çıkmaz), sayfalardan link almayanlar "yetim".
 *    ⚠️ İkinci yol: aynı kiracıda WordPress keşfi ile sitemap keşfi birlikte
 *       kullanılıyor; sitemap'ten gelen belgelerde `connectorMetadata` hiç yok.
 *    ⚠️ Üçüncüsü: `documentService.upsertDocument` `connectorMetadata`yı BÜTÜN
 *       olarak değiştiriyor, yani düşen turdaki belgelerin ÖNCEKİ bağlantıları
 *       siliniyor ve karışık duruma tam böyle geçiliyor.
 *
 * ⚠️ `outgoingInternalLinks` DİZİ ama BOŞ olması meşru: gerçekten hiçbir yere
 *    bağlanmayan bir sayfa var olabilir. Ayrım "alan var mı" (ölçüldü) ile
 *    "alan yok" (ölçülemedi) arasında; boş dizi ÖLÇÜLDÜ sayılıyor.
 */
export function baglantiVerisiOlanBelgeler(snapshot) {
  const pages = Array.isArray(snapshot?.pages) ? snapshot.pages : [];
  return new Set(
    pages
      .filter((page) => Array.isArray(page?.outgoingInternalLinks))
      .map((page) => page?.documentId ?? page?.id)
      .filter(Boolean),
  );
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
  const linkDataAvailable = baglantiVerisiVar(snapshot);
  const findings = buildFindings(result, kesildi, { linkDataAvailable });

  /* ⚠️⚠️ BAĞLANTI VERİSİ YOKKEN GRAFİK SAYILARI METRİĞE DE YAZILMIYOR
     (08-28 düzeltmesi). Panel `metrics.orphanCount` / `deadEndCount` alanlarını
     doğrudan basıyor ("N yetim · M çıkışsız"). Bulguları susturup metriği
     olduğu gibi bırakmak, aynı uydurma teşhisi başka bir satırda göstermek
     olurdu. Alanlar SİLİNMİYOR, `null` yazılıyor: "ölçemedik" ile "sıfır"
     farklı cümleler ve bu deponun her yerinde bu ayrım korunuyor.
     ⚠️ `edgeCount` ve `pageCount` KALIYOR: ikisi de ölçülen gerçek değerler
        (edges gerçekten 0, çünkü elimizde bağlantı verisi yok). */
  const grafikMetrikleri = linkDataAvailable
    ? {
      clickDepths: result.clickDepths,
      orphanDocumentIds: result.orphanDocumentIds,
      deadEndDocumentIds: result.deadEndDocumentIds,
      internalLinkOpportunities: result.internalLinkOpportunities,
      pageRanks: result.pageRanks,
    }
    : {
      clickDepths: null,
      orphanDocumentIds: null,
      deadEndDocumentIds: null,
      orphanCount: null,
      deadEndCount: null,
      /* ⚠️⚠️ AYNI KOŞUDAN TÜREYEN ÖTEKİ İKİ ALAN DA NULL (08-28 denetim
         bulgusu). Yetim/çıkmaz `null`lanırken bunlar olduğu gibi yazılıyordu.
         Kenarsız bir grafikte `findLinkOpportunities` "zaten bağlı: fırsat
         değil" süzgecini HİÇ uygulayamıyor, yani konu benzerliği eşiği geçen
         HER çift "henüz bağlanmamış fırsat" oluyor ve birbirine zaten bağlı
         sayfalar için "bağlantı ekleyin" önerisi üretiliyor. `pageRanks` de
         kenarsız grafikte tekdüze çıkıyor.
         ⚠️ Bugün panelde tüketicisi yok, ama kayıt KALICI ve bu liste ürünün
            doğal bir sonraki ekranı. Aynı koşuda bir alan "ölçemedim" derken
            kardeşinin uydurma dolu olması, sonraki geliştiriciyi doğrudan
            yanıltır. */
      internalLinkOpportunities: null,
      pageRanks: null,
    };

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
        ...grafikMetrikleri,
        /* ⚠️ Bayrak METRİKTE: panel, rapor ve denetim aynı koşuya bakıp
           "bu koşuda bağlantı verisi var mıydı" sorusunu yanıtlayabilsin. */
        linkDataAvailable,
        /* ⚠️ KAPSAM DA YAZILIYOR: bağlantılar sayfa GÖVDESİNDEN çıkarılıyor,
           menü/footer (tema) bağlantıları bu ölçüme girmiyor. Kapsamı
           yazmayan bir metrik, ileride "hiçbir yerden bağlantı yok" diye
           genişletilmeye açık kalırdı. */
        linkDataScope: 'page_body',
        documentFingerprints: result.documentFingerprints,
        similarityClusters: result.similarityClusters,
        cannibalizationCandidates: result.cannibalizationCandidates,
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
 * @param {object} [opts]
 * @param {boolean} [opts.linkDataAvailable] Snapshot"ta gerçek iç bağlantı var mıydı.
 */
export function buildFindings(result, kesildi = false, { linkDataAvailable = true } = {}) {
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

  /* ⚠️⚠️ BAĞLANTI VERİSİ YOKSA YETİM/ÇIKMAZ BULGUSU DA YOK (08-28 düzeltmesi).
     `connectorMetadata.internalLinks` üretimde hiç doldurulmadığı sürece motor
     her koşuda edges=0 görüyor ve MATEMATİKSEL OLARAK DOĞRU ama ÜRÜN OLARAK
     YANLIŞ bir cevap veriyordu: "bütün sayfalarınız yetim". Para ödeyen
     müşteriye kendi sitesi hakkında uydurma teşhis göstermek ve olmayan bir iş
     yaptırmak, bu ürünün "veri yoksa basma" ilkesinin tam karşıtı.
     ⚠️ Sessizce gizlemiyoruz: durumu AÇIKÇA söyleyen bir bilgi bulgusu
        üretiliyor ve `metrics.linkDataAvailable` yazılıyor. */
  if (!linkDataAvailable) {
    findings.push({
      code: 'GRAPH_LINK_DATA_MISSING',
      severity: 'info',
      message: 'Sayfalarınızın iç bağlantı verisi toplanamadı; bu koşuda yetim/çıkmaz sayfa analizi YAPILMADI.',
      suggestion: 'WordPress bağlantınızı kontrol edip keşfi yeniden çalıştırın; bağlantı verisi geldiğinde bu analiz otomatik açılır.',
    });
  }

  /* ⚠️⚠️ İDDİA ÖLÇTÜĞÜMÜZ ŞEYLE SINIRLI (08-28). Bağlantılar sayfa GÖVDESİNDEN
     çıkarılıyor; WordPress'te menü, kenar çubuğu ve footer bağlantıları
     `post_content` içinde DEĞİL, temada durur. "Sitenizin hiçbir yerinden
     bağlantı verilmemiş" cümlesi bu yüzden ölçemediğimiz bir şeyi iddia
     ediyordu: ana menüde duran bir sayfa da yetim görünür. Cümle daraltıldı,
     kapsam `metrics.linkDataScope` ile ayrıca yazılıyor.
     ⚠️ Bulgu yine değerli: GEO/SEO tarafında ağırlık taşıyan şey bağlam içi
        (gövde) bağlantısıdır, menü bağlantısı değil. */
  if (orphans.length && !kesildi && linkDataAvailable) {
    findings.push({
      code: 'GRAPH_ORPHAN_PAGES',
      severity: 'warning',
      message: `${orphans.length} sayfaya, diğer sayfaların METİN İÇİNDEN hiç bağlantı verilmemiş (menü ve footer bağlantıları bu ölçüme dahil değil).`,
      suggestion: 'İlgili sayfaların metnine bu sayfalara bağlam içi bağlantı ekleyin.',
      documentIds: orphans.slice(0, 50),
    });
  }
  if (deadEnds.length && !kesildi && linkDataAvailable) {
    findings.push({
      code: 'GRAPH_DEAD_ENDS',
      severity: 'info',
      message: `${deadEnds.length} sayfanın METNİNDE başka bir sayfaya bağlantı yok (menü ve footer dahil değil).`,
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
  baglantiVerisiVar,
  normalizeForEngine,
  runSiteGraphAnalysis,
  buildFindings,
};
