/**
 * Saklama (retention) temizliği — zamanla sınırsız büyüyen tabloları kırpar
 * (disk + sorgu yavaşlamasına karşı; güvenlik #2). Haftalık heartbeat'ten
 * ÇAĞRILIR. Tüm pencereler tek yerde + env'den ayarlanabilir + test için enjekte.
 *
 * Politika (tablo semantiğine göre):
 *   - AiReferralHit / AiCrawlHit : YAŞ — createdAt < now-BEACON_RETENTION_DAYS
 *     (append-ağır beacon tabloları; panel özeti zaten ≤180g'e bakar).
 *   - SerpRankCheck / TechnicalCrawl : YAŞ — checkedAt < now-{SERP,CRAWL}_RETENTION_DAYS
 *     (düşük hacim; saf geçmiş, baseline bağımlılığı yok).
 *   - CitationMetric : SAYI — tenant başına en yeni METRIC_RETENTION_KEEP korunur.
 *     YAŞ-bazlı silme pilot "önce/sonra" baseline'ını kaydırırdı; tüm okuyucular
 *     take≤100 / 7g-pencere kullandığından "en yeni N koru" hem güvenli hem sınırlar.
 *
 * ── 08-19 genişletmesi: hiç budanmayan 11 tablo ──────────────────────────────
 * Politika her tablo için OKUYUCUSU ÖLÇÜLEREK seçildi (kim, hangi pencereyle
 * okuyor). Ayrıntılı gerekçe her budayıcının kendi başlığında; özet:
 *   - BoostRun          : SAYI (tenant/en yeni N) + makbuzlu ve VERIFIED koşular
 *                         DOKUNULMAZ. Yaş, pilot raporunun "önce" noktasını
 *                         kaydırırdı (CitationMetric ile birebir aynı gerekçe).
 *   - ContentRevision   : SAYI (doküman/en yeni N) + APPROVED ve dağıtımı olan
 *                         revision'lar dokunulmaz (cascade veri kaybı yolu).
 *   - ContentDeployment : SAYI (doküman/en yeni N); canlıya servis edilen kayıt
 *                         zaten en yeni 20 içinde, N onu kapsıyor.
 *   - ContentDraft      : YAŞ, YALNIZ ARCHIVED/FAILED (DRAFT/APPROVED onay
 *                         kuyruğu, PUBLISHED müşterinin canlı içeriği).
 *   - BenchmarkingResult / ComparisonMetric : SAYI, CitationMetric ile AYNI
 *                         düğmede (üçü tek zaman çizelgesini besliyor).
 *   - WeeklyReport      : SAYI (tenant/en yeni N); okuyucu yalnız EN YENİ satırı
 *                         istiyor, yaş kuralı sessiz kalan tenant'ın kartını boşaltırdı.
 *   - ActionProgress    : YAŞ; saat tamamlandıysa `completedAt`ten, değilse
 *                         `updatedAt`ten işler (kullanıcının "yapıldı" işareti).
 *   - ContentDocument · WpDeploymentReceipt · DeploymentVerification :
 *                         BİLEREK BUDANMIYOR, gerekçeleri aşağıda yazılı.
 */

import prisma from '../db/prisma.js';
import env from '../../config/env.js';
import { pruneOldAttributionHits } from '../attribution/aiTraffic.js';
import { pruneAuditLogs } from '../audit/auditLog.js';

const DAY = 24 * 60 * 60 * 1000;
const DLQ_BACKLOG_ALERT = 100; // kalan park-işi bunu aşarsa uyar (sağlayıcı kesintisi sinyali)

function ageCutoff(now, days) {
  return new Date(now - days * DAY);
}

// Tarama sayfa boyutu: tabloyu bir kerede belleğe almamak için.
const SCAN_PAGE_SIZE = 1000;
// Silme parçası: `id: { in: [...] }` tek sorguda parametreye dönüşür ve
// PostgreSQL'in bağlanabilir parametre tavanı 65535'tir. Tavanı aşan tek bir
// deleteMany ÇALIŞMAZ (hata verir) — yani bu yalnız hız değil, doğruluk sınırı.
const DELETE_CHUNK_SIZE = 1000;

/**
 * `findMany`'yi skip/take ile sayfalayarak gezer, her satırı `onRow`'a verir.
 * Tabloyu tek seferde belleğe ALMAZ — tepe bellek sayfa boyutuyla sınırlı kalır.
 *
 * ⚠️ İKİ KURAL — ikisi de OFFSET sayfalamanın doğasından gelir:
 *
 * 1. **`orderBy` TOPLAM (deterministik) sıralama vermeli.** Yalnız `scannedAt desc`
 *    gibi eşitlik barındıran bir alanla sıralamak YETMEZ: eşit değerli satırların
 *    birbirine göre sırası PostgreSQL'de tanımsızdır ve sorgudan sorguya değişebilir.
 *    Sayfa sınırına denk gelirse satır ATLANIR ya da İKİ KEZ görünür. İki kez görünen
 *    satır tenant sayacını şişirip korunması gereken bir kaydı sildirebilir → VERİ KAYBI.
 *    Bu yüzden çağıranlar benzersiz bir kolonu (id) tie-breaker olarak eklemek ZORUNDA.
 *    (Tek `findMany` yapan eski sürümde bu risk yoktu — tutarlı tek anlık görüntüydü.)
 *
 * 2. **Tarama sırasında SİLME YAPILMAMALI:** offset, altından satır silinirse kayar.
 *    Bu yüzden çağıranlar önce id biriktirip taramadan SONRA siler.
 *
 * NOT: `test/helpers/fakePrisma.js` `_order`'da yalnız İLK orderBy anahtarını kullanır,
 * yani tie-breaker'ı yok sayar. Testte etkisiz, gerçek Prisma'da belirleyici — bu
 * kuralı test değil, bu yorum ve çağıranların orderBy'ı korur.
 */
async function scanPaged(model, { where, select, orderBy }, onRow) {
  for (let skip = 0; ; skip += SCAN_PAGE_SIZE) {
    // eslint-disable-next-line no-await-in-loop
    const page = await model.findMany({ where, select, orderBy, skip, take: SCAN_PAGE_SIZE });
    for (const row of page) onRow(row);
    if (page.length < SCAN_PAGE_SIZE) return;
  }
}

/** id listesini parçalara bölerek siler; silinen toplam sayıyı döndürür. */
async function deleteInChunks(model, ids) {
  let deleted = 0;
  for (let i = 0; i < ids.length; i += DELETE_CHUNK_SIZE) {
    const chunk = ids.slice(i, i + DELETE_CHUNK_SIZE);
    // eslint-disable-next-line no-await-in-loop
    const res = await model.deleteMany({ where: { id: { in: chunk } } });
    deleted += res.count;
  }
  return deleted;
}

/**
 * CitationMetric: tenant başına en yeni `keepN` satırı korur, gerisini siler.
 *
 * ⚠️ ESKİDEN: filtresiz tek `findMany` → TÜM tenant'ların BÜTÜN tablosu belleğe
 * geliyordu. Bu tablo her taramada büyür; temizlik işi zaten tam da o yüzden var,
 * yani en çok ihtiyaç duyulduğu anda en çok bellek harcıyordu. Silme de tek
 * `in: [...]` idi → 65535 parametre tavanını aşınca komple hata verirdi.
 *
 * ŞİMDİ: sayfalı tarama (tepe bellek = 1 sayfa) + parçalı silme. Sayım mantığı
 * birebir aynı: satırlar `scannedAt desc` geldiği için tenant sayacı sayfalar
 * arasında taşınır ve eşiği aşan her satır silinebilir sayılır.
 */
async function pruneCitationMetricsKeepLatest(keepN, prismaClient) {
  if (!Number.isFinite(keepN) || keepN <= 0) return 0;
  const perTenant = new Map();
  const deletable = [];
  await scanPaged(
    prismaClient.citationMetric,
    // `id` tie-breaker ŞART: aynı scannedAt'e sahip satırlar arasında sıra
    // deterministik olsun (bkz. scanPaged kural 1). Sayım semantiği değişmez.
    { select: { id: true, tenantId: true }, orderBy: [{ scannedAt: 'desc' }, { id: 'desc' }] },
    (row) => {
      const count = perTenant.get(row.tenantId) || 0;
      if (count >= keepN) deletable.push(row.id);
      perTenant.set(row.tenantId, count + 1);
    }
  );
  if (!deletable.length) return 0;
  return deleteInChunks(prismaClient.citationMetric, deletable);
}

/**
 * `AnalysisRun`: her koşu için EN YENİ N kaydı tutar, gerisini siler.
 *
 * ⚠️⚠️ NEDEN EKLENDİ (08-17): saklama politikası 7 tabloyu süpürüyordu ve
 *    Studio'nun 10 tablosunun HİÇBİRİ listede yoktu. `AnalysisRun` her sayfa
 *    analizinde ve her site-graph koşusunda satır ekliyor ve hiç temizlenmiyordu.
 *    Boyut sorunu sıradan değil: SITE kapsamlı bir koşu `documentFingerprints`,
 *    `pageRanks` ve `clickDepths` alanlarını 5000 sayfaya kadar TEK bir JSON
 *    kolonunda saklıyor, yani koşu başına megabaytlar. Sonsuz büyüyen bir tablo
 *    VPS diskini sessizce doldurur ve belirtisi "veritabanı yavaşladı" olur.
 *
 * ⚠️ SİLME DEĞİL BUDAMA: en yeni N koşu KORUNUYOR çünkü panel güncel analizi
 *    ondan okuyor ve karşılaştırma (snapshot diff) bir öncekine ihtiyaç duyuyor.
 *    Yaşa göre silmek tek başına yanlış olurdu: aylardır analiz edilmemiş bir
 *    sayfanın TEK koşusu da eskidir ve silinirse panel o sayfayı "hiç analiz
 *    edilmemiş" gösterir.
 *
 * ⚠️ GRUPLAMA `scope` + hedef: DOCUMENT koşuları sayfa başına, SITE koşuları
 *    tenant başına sayılıyor. Tek sayaçla saymak, çok sayfalı bir tenant'ta site
 *    grafiğinin tek koşusunu bile silebilirdi.
 *
 * ⚠️ `DeploymentVerification` BİLEREK BUDANMIYOR: o tablo bu ürünün DENETİM
 *    ARTEFAKTI ("bu içerik gerçekten canlıya çıktı mı" sorusunun kaydı) ve
 *    dağıtım kaydı durdukça karşılığı da durmalı. Dağıtım silinince zaten
 *    cascade ile gidiyor.
 */
async function pruneAnalysisRunsKeepLatest(keepN, prismaClient) {
  if (!Number.isFinite(keepN) || keepN <= 0) return 0;
  const perGrup = new Map();
  const deletable = [];
  await scanPaged(
    prismaClient.analysisRun,
    // `id` tie-breaker ŞART: aynı startedAt'li satırlarda sıra deterministik olsun.
    { select: { id: true, tenantId: true, documentId: true, scope: true }, orderBy: [{ startedAt: 'desc' }, { id: 'desc' }] },
    (row) => {
      const anahtar = `${row.scope}:${row.documentId || row.tenantId}`;
      const count = perGrup.get(anahtar) || 0;
      if (count >= keepN) deletable.push(row.id);
      perGrup.set(anahtar, count + 1);
    }
  );
  if (!deletable.length) return 0;
  return deleteInChunks(prismaClient.analysisRun, deletable);
}

/**
 * Genel "grup başına en yeni N koru" budayıcısı.
 *
 * ⚠️ YENİ DESEN DEĞİL: `pruneCitationMetricsKeepLatest` ve
 *    `pruneAnalysisRunsKeepLatest` zaten birebir bu akışı yapıyor (sayfalı
 *    tarama → grup sayacı → eşiği aşanı biriktir → parçalı sil). 08-19'da
 *    listeye altı tablo daha girince aynı gövdeyi altı kez kopyalamak yerine
 *    ortak gövde buraya alındı; İKİ ESKİ FONKSİYON OLDUĞU GİBİ BIRAKILDI
 *    (çalışan mantığı yeniden yazmıyoruz, üstüne inşa ediyoruz).
 *
 * ⚠️ `korunuyorMu` ile korunan satır SAYACA YİNE GİRER. Kasıtlı: kural
 *    "en yeni N + ayrıca korunanlar" demek. Sayaca sokmasaydık korunan satırlar
 *    kotayı tüketmez, N tane daha satır ömür boyu birikirdi.
 *
 * @param {object} model Prisma delegate
 * @param {{keepN:number, select:object, orderBy:object|Array, where?:object,
 *          grupAnahtari:(row:object)=>string, korunuyorMu?:(row:object)=>boolean}} opts
 * @returns {Promise<number>} silinen satır sayısı
 */
async function pruneKeepLatestPerGroup(model, {
  keepN,
  select,
  orderBy,
  where = undefined,
  grupAnahtari,
  korunuyorMu = null,
} = {}) {
  if (!Number.isFinite(keepN) || keepN <= 0) return 0;
  const sayac = new Map();
  const silinebilir = [];
  await scanPaged(model, { where, select, orderBy }, (row) => {
    const anahtar = grupAnahtari(row);
    const adet = sayac.get(anahtar) || 0;
    sayac.set(anahtar, adet + 1);
    if (adet < keepN) return; // en yeni N: korunur
    if (korunuyorMu && korunuyorMu(row)) return; // ek koruma (sayaç yine arttı)
    silinebilir.push(row.id);
  });
  if (!silinebilir.length) return 0;
  return deleteInChunks(model, silinebilir);
}

/** Bir tablodaki tekil kolon değerlerini sayfalı tarayıp Set'e toplar (referans kümesi). */
async function referansKumesi(model, alan) {
  const kume = new Set();
  await scanPaged(
    model,
    // orderBy `id` ASC: OFFSET sayfalaması toplam sıralama İSTER (bkz. scanPaged kural 1).
    { select: { id: true, [alan]: true }, orderBy: { id: 'asc' } },
    (row) => { if (row[alan]) kume.add(row[alan]); }
  );
  return kume;
}

/**
 * `BoostRun`: tenant başına EN YENİ N koşu korunur.
 *
 * ⚠️⚠️ NEDEN SAYI, YAŞ DEĞİL (CitationMetric ile BİREBİR aynı gerekçe).
 *    Bu tablo pilot raporunun "önce" noktasını TAŞIYOR: `baselineQueries`
 *    kolonu deploy anındaki per-sorgu görünürlüğün dondurulmuş fotoğrafı ve
 *    `boostVerifier.measureBoostImpact` önce/sonra farkını ondan hesaplıyor;
 *    `growth/pilotEmail` + `growth/sharedReport` aynı satırdan "Doğrulanmış
 *    sonuç" kartını basıyor. Yaşa göre silmek "önce" noktasını kaydırır ve
 *    müşteriye YANLIŞ lift gösterir; hem panelde hem giriş gerektirmeyen
 *    paylaşılan raporda, yani ajansın kendi müşterisine giden sayıda.
 *
 * ⚠️ ÖLÇÜLEN OKUYUCU PENCERELERİ (tenant başına en genişi 100):
 *      analytics/trendEngine    take 100  (cooldown + genişletme politikası)
 *      controllers/boostController take ≤100 (liste ucu tavanı)
 *      wordpress/connector      take 50   (güncel varlık durumu eşleşmesi)
 *      boost/holdout            take 50   (treatment sorgu kümesi)
 *      tenantController / pilotEmail take 10
 *      adminController          take 500 ama GLOBAL (tüm tenant'lar birlikte)
 *    Varsayılan 200 = en geniş tenant penceresinin iki katı; METRIC_RETENTION_KEEP
 *    ile aynı pay oranı (okuyucu 100 → koru 200).
 *
 * ⚠️⚠️ MAKBUZLU KOŞU SİLİNMEZ. `WpDeploymentReceipt.boostRunId` bu koşuya
 *    bakıyor ve ilişki `Restrict`e çevriliyor. `deleteInChunks` 1000'lik
 *    `deleteMany({ id: { in: [...] } })` atıyor: Postgres'te TEK kısıtlı satır
 *    KOMPLE İFADEYİ düşürür, yani bir tane makbuzlu koşu o parçadaki 999 masum
 *    satırın da silinmemesine yol açar ve budama sessizce hiç çalışmaz
 *    (`out.errors`e tek satır düşer, sayaç 0 kalır). Bu yüzden makbuzlu koşular
 *    daha seçim aşamasında ELENİYOR: kısıt hiç tetiklenmiyor.
 *    ⚠️ Koruma `Restrict` HENÜZ inmemişken de doğru: bugünkü `Cascade` ile
 *       koşuyu silmek teslim makbuzunu da sessizce götürürdü.
 *
 * ⚠️ TENANT BAŞINA EN AZ BİR `VERIFIED` KOŞU HAYATTA KALIR. `growth/caseStudy`,
 *    `growth/sharedReport` ve `tenantController` "en güncel VERIFIED boost"u
 *    findFirst ile YAŞ/SAYI SINIRI OLMADAN okuyor; N'i aşan çok hareketli bir
 *    tenant'ta o kart sessizce boşalırdı.
 *    ⚠️ DAVRANIŞIN TAM TARİFİ (yorum ile kod ayrışmasın): `korunuyorMu` yalnız
 *       N'İ AŞAN satırlar için çağrılıyor, yani sayaç "pencere İÇİNDE zaten bir
 *       VERIFIED var mı" sorusunu görmüyor. Sonuç: tenant başına pencere
 *       DIŞINDAN en fazla BİR VERIFIED daha korunuyor, pencere içinde VERIFIED
 *       olsa bile. Bilerek: fazladan yük tenant başına 1 satır, kazanç
 *       "vaka kartı asla boşalmaz" garantisi.
 *    ⚠️ Tarama `createdAt desc` gittiği için korunan satır, `verifiedAt desc`
 *       sıralamasındaki en yeni VERIFIED ile her zaman AYNI olmayabilir;
 *       garanti "kart asla boşalmaz", "tam olarak en yeni" değil.
 */
async function pruneBoostRunsKeepLatest(keepN, prismaClient) {
  if (!Number.isFinite(keepN) || keepN <= 0) return 0;
  const makbuzlu = await referansKumesi(prismaClient.wpDeploymentReceipt, 'boostRunId');
  const verifiedKorundu = new Set();
  return pruneKeepLatestPerGroup(prismaClient.boostRun, {
    keepN,
    // `id` tie-breaker ŞART: aynı createdAt'li iki koşu sayfa sınırında atlanır
    // ya da iki kez sayılırdı (bkz. scanPaged kural 1).
    select: { id: true, tenantId: true, status: true },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    grupAnahtari: (row) => row.tenantId,
    korunuyorMu: (row) => {
      if (makbuzlu.has(row.id)) return true;
      if (row.status === 'VERIFIED' && !verifiedKorundu.has(row.tenantId)) {
        verifiedKorundu.add(row.tenantId);
        return true;
      }
      return false;
    },
  });
}

/**
 * `ContentRevision`: doküman başına EN YENİ N revision korunur.
 *
 * ⚠️⚠️ BU LİSTENİN EN BÜYÜK DİSK RİSKİ. `bodyHtml` satır başına 400 KB'a kadar
 *    (`revisionService.MAX_BODY_BYTES`) ve HER AI yazar koşusu yeni bir DRAFT
 *    revision açıyor. Sınırsız büyüyen tek tablo VPS diskini sessizce doldurur.
 *
 * ⚠️⚠️ DAĞITIMI OLAN REVISION SİLİNMEZ, YOKSA SESSİZ VERİ KAYBI.
 *    `ContentDeployment.revisionId` ilişkisi `onDelete: Cascade`: bir revision
 *    silinince o revision'ın TESLİM KAYITLARI ve onların
 *    `DeploymentVerification` satırları da gider. Yani "eski taslağı temizledim"
 *    diye yazılan kod, "bu içerik gerçekten canlıya çıktı mı" sorusunun cevabını
 *    da siler. Referans kümesi budamadan ÖNCE toplanıyor.
 *
 * ⚠️ `APPROVED` revision SİLİNMEZ: `getCurrentRevision` dokümanın yürürlükteki
 *    hâlini ondan okuyor ve `ContentDocument.currentRevisionId` (FK DEĞİL, düz
 *    kolon) ona işaret ediyor. Ayrı bir `currentRevisionId` taraması yapmıyoruz:
 *    o alan yalnız onay akışında ve daima APPROVED bir satıra yazılıyor, yani
 *    bu kural onu zaten kapsıyor.
 *
 * ⚠️ GRUPLAMA DOKÜMAN BAŞINA (tenant başına DEĞİL): `revisionNumber` doküman
 *    içinde artıyor ve panel doküman detayında son 20 revision'ı gösteriyor
 *    (`studioController` → `listRevisions take:20`). Tenant başına saysaydık
 *    çok yazılan tek bir sayfa, az yazılan sayfaların tüm geçmişini sildirirdi
 *    (AnalysisRun'da aynı tuzak yaşandı).
 */
async function pruneContentRevisionsKeepLatest(keepN, prismaClient) {
  if (!Number.isFinite(keepN) || keepN <= 0) return 0;
  const dagitilan = await referansKumesi(prismaClient.contentDeployment, 'revisionId');
  return pruneKeepLatestPerGroup(prismaClient.contentRevision, {
    keepN,
    select: { id: true, documentId: true, state: true },
    /* `revisionNumber` doküman İÇİNDE tekil ama GLOBAL değil (iki dokümanın 3
       numaralı revision'ı eşit), bu yüzden `id` tie-breaker yine ŞART. */
    orderBy: [{ revisionNumber: 'desc' }, { id: 'desc' }],
    grupAnahtari: (row) => row.documentId,
    korunuyorMu: (row) => row.state === 'APPROVED' || dagitilan.has(row.id),
  });
}

/**
 * `ContentDeployment`: doküman başına EN YENİ N dağıtım korunur.
 *
 * ⚠️ ÖLÇÜLEN OKUYUCU PENCERELERİ (doküman başına en genişi 20):
 *      connectors/edgeConnector  take 20 (CANLI SERVİS): `SERVED_STATES`
 *        (DELIVERED/LIVE/VERIFIED) içindeki İLK kayıt Edge'in sunduğu içerik.
 *      studioController          take 20  (doküman detayı) / take 50 (tenant listesi)
 *      studio/deploymentService  listDeployments tavanı 200, hiçbir çağıran kullanmıyor
 *    Varsayılan 50, servis penceresinin 2,5 katı: canlıya servis edilen kayıt
 *    tanım gereği en yeni 20'nin içinde, yani ayrı bir "servis ediliyor"
 *    koruması yazmaya gerek yok (yazsaydık her yeni canlı dağıtım bir öncekini
 *    LIVE'da bıraktığı için koruma sınırsız birikirdi).
 *
 * ⚠️ Etki nöbeti (`impactService.findDeploymentsReadyForImpact`) kuyruğu
 *    `liveAt asc` ile, yani EN ESKİDEN başlayarak boşaltıyor: ölçüm bekleyen
 *    bir dağıtım N'inci sıraya düşmeden çok önce ölçülmüş oluyor.
 *
 * ⚠️ `DeploymentVerification` buradan cascade ile gidiyor; ayrıca budanmıyor
 *    (bkz. dosya başlığı ve `pruneAnalysisRunsKeepLatest` notu).
 */
async function pruneContentDeploymentsKeepLatest(keepN, prismaClient) {
  return pruneKeepLatestPerGroup(prismaClient.contentDeployment, {
    keepN,
    select: { id: true, documentId: true },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    grupAnahtari: (row) => row.documentId,
  });
}

/**
 * `ActionProgress`: YAŞ; tek süre, ama İKİ FARKLI SAAT BAŞLANGICI ile.
 *
 * ⚠️⚠️ BU TABLO KULLANICININ "YAPILDI" İŞARETİ. Satırı silmek işareti siler ve
 *    aynı sinyal hâlâ tetikleniyorsa iş görev listesine YAPILMAMIŞ olarak geri
 *    gelir. Bu yüzden saat, satırın anlamına göre farklı yerden başlıyor:
 *
 *  1. `completedAt = null` (kullanıcı işareti KALDIRMIŞ ya da hiç koymamış):
 *     saat `updatedAt`ten, yani son dokunuştan işler. Silmek EKRANDA HİÇBİR ŞEY
 *     DEĞİŞTİRMEZ, ölçüldü: `attachActionProgress` kayıt yokken de `done:false`
 *     üretiyor ve `buildActionScoreObservation` `completedAt` yoksa daha ilk
 *     satırda `status:'open'` dönüp `createdScore`u hiç okumuyor. Yani bu
 *     satırların tek kalıcı katkısı `progressId`.
 *
 *  2. `completedAt` DOLU: saat TAMAMLANMA anından işler (son dokunuştan değil).
 *     Fark önemli: gözlem penceresini başlatan olay tamamlanmadır, kullanıcının
 *     kaydı en son ne zaman kurcaladığı değil.
 *     Kırılmaması gereken iki okuyucu penceresi ÖLÇÜLDÜ:
 *       · `buildActionScoreObservation` tamamlamadan SONRAKİ İLK tam taramayı
 *         arıyor (skor gözlemi),
 *       · `TAMAMLANAN_DUSME_TARAMASI = 2`; tamamlanan iş İKİ tam tarama sonra
 *         listeden düşüp "Tamamlananlar" geçmişine geçiyor.
 *     Haftalık tarama temposunda iki tarama ≈ 14 gün; aylık tarayan bir
 *     tenant'ta ≈ 60 gün. Varsayılan 365 gün bu pencerenin kat kat üstünde,
 *     env alt sınırı 90 (45 günlük seyrek temposu olan bir tenant'ta bile iki
 *     tarama sığar). Alt sınır ŞART: operatör 10 gün yazsaydı gözlem penceresi
 *     kapanmadan işaret silinirdi.
 *
 * ⚠️ Ek ölçüm, kararı destekleyen: `insightsController` bu tabloyu
 *    `take: 80, orderBy updatedAt desc` ile okuyor, yani 80. satırdan sonrası
 *    panele ZATEN görünmüyor; canlı aksiyon kodu kümesi de sınırlı
 *    (`coaching.js` 16 `addAction`, LLM yazarı aynı kod kümesiyle kısıtlı).
 *    Pencereyi aşan satırlar pratikte 08-17 öncesi METİN hash'li eski
 *    anahtarlar, yani bir daha hiçbir aksiyonla eşleşemeyecek kayıtlar.
 *
 * ⚠️ DÜRÜSTLÜK NOTU: `growth/pilotEmail` bu tabloyu SINIRSIZ okuyup
 *    `completedActionCount` üretiyor. Penceresi dolmuş tamamlamalar silinince o
 *    kümülatif sayı düşer. Bilinçli kabul: alternatif, kullanıcının işaretini
 *    süresiz saklayıp tabloyu hiç budamamaktı.
 *
 * ⚠️ `deleteMany({ completedAt: { lt: cutoff } })` YAZILMADI: Postgres'te
 *    `NULL < tarih` = NULL (eşleşmez) ama `test/helpers/fakePrisma.js` ham JS
 *    karşılaştırması yapıyor ve `null < tarih` TRUE. İki taraf ayrışırdı, üstelik
 *    sahte istemcinin yönü daha YIKICI (tamamlanmamış her satırı silerdi).
 *    Bu yüzden `pruneOldUsageEvents` deseni: sayfalı tara, JS'te ayır, id ile sil.
 */
async function pruneActionProgress(cutoff, prismaClient) {
  const sinir = cutoff.getTime();
  const silinebilir = [];
  await scanPaged(
    prismaClient.actionProgress,
    // orderBy YOKSA sayfalar arası sıra garanti değil → `id` ile toplam sıra.
    { select: { id: true, completedAt: true, updatedAt: true }, orderBy: { id: 'asc' } },
    (row) => {
      // Saat başlangıcı: tamamlandıysa tamamlanma anı, değilse son dokunuş.
      const capa = row.completedAt || row.updatedAt;
      // ⚠️ Çapa hiç yoksa (eski/eksik satır) SİLMİYORUZ: bilinmeyen yaşı "eski"
      //    saymak, kullanıcının işaretini tahminle silmek olurdu.
      if (!capa) return;
      if (new Date(capa).getTime() < sinir) silinebilir.push(row.id);
    }
  );
  if (!silinebilir.length) return 0;
  return deleteInChunks(prismaClient.actionProgress, silinebilir);
}

// Kalıcı kota markeri olan periodKey'ler — usageEvent retention'ı bunları ASLA silmez
// ('lifetime' = FREE ömürlük tarama; 'sites' = onboarding). Silinirse kota sıfırlanır.
const PERMANENT_PERIOD_KEYS = new Set(['lifetime', 'sites']);

/* ⚠️⚠️ BİLEREK BUDANMAYAN ÜÇ TABLO; üçü de "unuttuk" değil, ölçülmüş karar.
 *
 * 1. `ContentDocument`: GEÇMİŞ DEĞİL, DOKÜMAN KAYDI. `documentService`
 *    okundu: `upsertDocument` satırı `(tenantId, canonicalUrlKey)` ile buluyor
 *    ve `isActive` filtresi YOK, yani `isActive:false` bir doküman bir sonraki
 *    connector/sitemap keşfinde AYNEN yeniden bulunup güncelleniyor. Silseydik:
 *      · cascade ile o sayfanın revision + dağıtım + doğrulama + seoConfig +
 *        analiz koşusu geçmişi giderdi, üstelik sayfa ertesi gün geri gelirdi;
 *      · geri gelen satırın id'si YENİ olurdu, yani paneldeki bağlantılar ve
 *        kuyrukta bekleyen işlerin `documentId`si boşa düşerdi.
 *    Büyüme zaten zamana değil müşterinin SAYFA SAYISINA bağlı; sınırsız büyüyen
 *    şey çocukları ve onlar artık budanıyor.
 *
 * 2. `WpDeploymentReceipt`: TESLİM MAKBUZU, 1:1 BoostRun (`boostRunId @unique`),
 *    yani BoostRun'dan HIZLI büyüyemez ve BoostRun artık sınırlı.
 *    ⚠️ SIRA KARARI (istenen): makbuz BoostRun'dan ÖNCE budanırsa `Restrict`
 *       kilidi açılır ve makbuzu olan koşular sessizce silinebilir hâle gelir.
 *       Görev listesinde makbuzu boostRun'dan SONRAYA koymak bunu yalnız BİR
 *       TUR geciktirirdi (ertesi hafta makbuz yok, koşu serbest). Kalıcı çözüm
 *       makbuzu HİÇ budamamak + `pruneBoostRunsKeepLatest` içinde makbuzlu
 *       koşuyu elemek. İkisi birlikte kilidi her turda kurulu tutuyor.
 *
 * 3. `DeploymentVerification`: ürünün DENETİM ARTEFAKTI ("bu içerik gerçekten
 *    canlıya çıktı mı"). Dağıtımından cascade ile gidiyor. 08-17'de "dağıtım
 *    kaydı durdukça karşılığı da durmalı" diye yazılmıştı ama dağıtımın kendisi
 *    o gün budanmıyordu, yani cümle pratikte "hiç durmaz" demekti; 08-19'da
 *    `ContentDeployment` politikaya bağlanınca ifade GERÇEKTEN karşılandı. */

/**
 * Aylık (YYYY-MM) usageEvent'lerden `cutoff`'tan eskileri siler; kalıcı markerleri
 * (lifetime/sites) korur. fakePrisma `notIn` desteklemediğinden JS-filter + id ile sil.
 */
async function pruneOldUsageEvents(cutoff, prismaClient) {
  // Sayfalı: eski usageEvent yığını da tek seferde belleğe alınmamalı.
  // Silme parçalı: tek `in: [...]` 65535 parametre tavanını aşabilir.
  const deletable = [];
  await scanPaged(
    prismaClient.usageEvent,
    // orderBy YOKSA sayfalar arası sıra hiç garanti değildir → `id` ile toplam sıra.
    { where: { createdAt: { lt: cutoff } }, select: { id: true, periodKey: true }, orderBy: { id: 'asc' } },
    (row) => { if (!PERMANENT_PERIOD_KEYS.has(row.periodKey)) deletable.push(row.id); }
  );
  if (!deletable.length) return 0;
  return deleteInChunks(prismaClient.usageEvent, deletable);
}

/**
 * Tüm saklama temizliğini çalıştırır. Pencereler/keepN enjekte edilebilir
 * (env testte donuk). Tek hata diğer tabloları engellemez (her biri ayrı yakalanır);
 * özet sayaçları döner.
 * @returns {Promise<{referralDeleted,aiCrawlDeleted,serpRankDeleted,technicalCrawlDeleted,citationMetricDeleted,usageEventDeleted,usageReservationDeleted,workspaceInviteDeleted,sharedReportDeleted,boostRunDeleted,contentRevisionDeleted,contentDeploymentDeleted,contentDraftDeleted,benchmarkingDeleted,comparisonMetricDeleted,weeklyReportDeleted,actionProgressDeleted,errors:string[]}>}
 */
export async function runRetention({
  now = Date.now(),
  beaconDays = env.BEACON_RETENTION_DAYS,
  serpDays = env.SERP_RETENTION_DAYS,
  crawlDays = env.CRAWL_RETENTION_DAYS,
  metricKeep = env.METRIC_RETENTION_KEEP,
  usageDays = env.USAGE_RETENTION_DAYS,
  auditDays = env.AUDIT_LOG_RETENTION_DAYS,
  /* ⚠️ SAYIYA göre, güne göre DEĞİL: yaşa göre silmek, aylardır analiz
     edilmemiş bir sayfanın TEK koşusunu da siler ve panel o sayfayı "hiç analiz
     edilmemiş" gösterir. 5 = güncel koşu + karşılaştırma için birkaç geçmiş. */
  analysisKeep = Number(env.ANALYSIS_RUN_KEEP) || 5,
  /* ⚠️ SAYIYA göre (gerekçe `pruneBoostRunsKeepLatest` başlığında): yaş, pilot
     raporunun "önce" noktasını kaydırıp müşteriye yanlış lift gösterirdi. */
  boostKeep = Number(env.BOOST_RUN_RETENTION_KEEP) || 200,
  /* ⚠️ `metricKeep` ile AYNI düğme: BenchmarkingResult + ComparisonMetric +
     CitationMetric üçü TEK zaman çizelgesini besliyor
     (`insightsController` → `buildVisibilityTimeline(metrics, benchmark, comparison)`,
     üçü de take 90). Ayrı pencereler verseydik grafiğin rakip çizgisi müşteri
     çizgisinden erken biterdi; "aynı turda yazılan satırlar aynı ömre sahip
     olmalı" kuralı bu yüzden tek değişkende tutuluyor. */
  contentRevisionKeep = Number(env.CONTENT_REVISION_KEEP) || 50,
  contentDeploymentKeep = Number(env.CONTENT_DEPLOYMENT_KEEP) || 50,
  weeklyReportKeep = Number(env.WEEKLY_REPORT_KEEP) || 104,
  draftDays = Number(env.CONTENT_DRAFT_RETENTION_DAYS) || 180,
  actionDays = Number(env.ACTION_PROGRESS_RETENTION_DAYS) || 365,
  dlqDays = Number(env.DLQ_RETENTION_DAYS) || 30,
  llmCallDays = Number(env.LLM_CALL_RETENTION_DAYS) || 400,
  dlqQueue = null, // BullMQ DLQ kuyruğu (worker'dan enjekte; testte stub/null) — Redis'i statik import ETME
  dlqAlert = null, // (info)=>void: park birikimi eşik üstündeyse uyar
  prismaClient = prisma,
} = {}) {
  const out = {
    referralDeleted: 0,
    aiCrawlDeleted: 0,
    serpRankDeleted: 0,
    technicalCrawlDeleted: 0,
    citationMetricDeleted: 0,
    usageEventDeleted: 0,
    usageReservationDeleted: 0,
    workspaceInviteDeleted: 0,
    sharedReportDeleted: 0,
    auditLogDeleted: 0,
    analysisRunDeleted: 0,
    refreshTokenDeleted: 0,
    authTokenDeleted: 0,
    jobTrackerDeleted: 0,
    anomalyLogDeleted: 0,
    boostRunDeleted: 0,
    contentRevisionDeleted: 0,
    contentDeploymentDeleted: 0,
    contentDraftDeleted: 0,
    benchmarkingDeleted: 0,
    comparisonMetricDeleted: 0,
    weeklyReportDeleted: 0,
    actionProgressDeleted: 0,
    dlqDeleted: 0,
    dlqRemaining: 0,
    errors: [],
  };

  const tasks = [
    ['beacon', async () => {
      const r = await pruneOldAttributionHits({ retentionDays: beaconDays, now });
      out.referralDeleted = r.referralDeleted;
      out.aiCrawlDeleted = r.crawlDeleted;
    }],
    ['serpRankCheck', async () => {
      const r = await prismaClient.serpRankCheck.deleteMany({ where: { checkedAt: { lt: ageCutoff(now, serpDays) } } });
      out.serpRankDeleted = r.count;
    }],
    ['technicalCrawl', async () => {
      const r = await prismaClient.technicalCrawl.deleteMany({ where: { checkedAt: { lt: ageCutoff(now, crawlDays) } } });
      out.technicalCrawlDeleted = r.count;
    }],
    ['citationMetric', async () => {
      out.citationMetricDeleted = await pruneCitationMetricsKeepLatest(metricKeep, prismaClient);
    }],
    ['benchmarkingResult', async () => {
      /* Rakip kıyas geçmişi: tenant başına en yeni N.
         ⚠️ YAŞ DEĞİL. İki okuyucu: `analytics/trendEngine` "önceki açık"ı
            (`gapPrev`) EN YENİ satırdan alıyor ve CRITICAL "rakip öne geçiyor"
            anomalisi o farka bağlı; `insightsController` take 90 ile zaman
            çizelgesini besliyor. Yaş kuralı, aylardır ölçülmemiş bir tenant'ın
            TEK benchmark'ını da silerdi ve `gapPrev = gapNow` olup anomali
            sessizce kapanırdı (AnalysisRun'daki tuzağın aynısı). */
      out.benchmarkingDeleted = await pruneKeepLatestPerGroup(prismaClient.benchmarkingResult, {
        keepN: metricKeep,
        select: { id: true, tenantId: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        grupAnahtari: (row) => row.tenantId,
      });
    }],
    ['comparisonMetric', async () => {
      /* Rakip karşılaştırma ölçümü: tenant başına en yeni N (metrikle aynı düğme).
         Okuyucular: `notifications/reportGenerator` 7 günlük pencere,
         `insightsController` take 90 (zaman çizelgesinin rakip çizgisi). */
      out.comparisonMetricDeleted = await pruneKeepLatestPerGroup(prismaClient.comparisonMetric, {
        keepN: metricKeep,
        select: { id: true, tenantId: true },
        orderBy: [{ scannedAt: 'desc' }, { id: 'desc' }],
        grupAnahtari: (row) => row.tenantId,
      });
    }],
    ['llmCall', async () => {
      /* LLM çağrı kaydı: YAŞ. Muhasebe satırı olduğu için diğer ölçüm
         tablolarından uzun tutuluyor (varsayılan 400 gün), aylık maliyet
         karşılaştırması bir yıl geriye bakabilsin.
         ⚠️ Kiracı kapsamı YOK ve olamaz: sistem geneli süpürme, komşu
            retention blokları gibi. Bağlamsız (workspaceId/tenantId null)
            satırlar da budanmalı, yoksa tablo sınırsız büyür.
            `test/kiraci-izolasyon-invariant.test.js` istisnasına gerekçesiyle
            yazıldı. */
      const r = await prismaClient.llmCall.deleteMany({
        where: { createdAt: { lt: ageCutoff(now, llmCallDays) } },
      });
      out.llmCallDeleted = r.count;
    }],
    ['usageEvent', async () => {
      // Aylık eventler (lifetime/sites kalıcı markerler hariç).
      out.usageEventDeleted = await pruneOldUsageEvents(ageCutoff(now, usageDays), prismaClient);
    }],
    ['usageReservation', async () => {
      // Yalnız terminal (CONSUMED/RELEASED) eski kayıtlar; RESERVED canlı/sweep'e ait → dokunma.
      const r = await prismaClient.usageReservation.deleteMany({
        where: { status: { in: ['CONSUMED', 'RELEASED'] }, createdAt: { lt: ageCutoff(now, usageDays) } },
      });
      out.usageReservationDeleted = r.count;
    }],
    ['analysisRun', async () => {
      // Studio analiz koşuları: sayfa/site başına en yeni N kayıt kalır.
      out.analysisRunDeleted = await pruneAnalysisRunsKeepLatest(analysisKeep, prismaClient);
    }],
    /* ⚠️⚠️ SIRA BİLEREK: `boostRun` → `contentRevision` → `contentDeployment`.
       Kural tek cümle: REFERANS VEREN (çocuk) tablo, referans VERİLEN tablodan
       SONRA budanır. Tersi, bir turda önce kilidi açıp aynı turda kilitli satırı
       silmek demek (makbuz tuzağının kendisi).
         · `boostRun` makbuz kümesini kendi başında okuyor; makbuz zaten HİÇ
           budanmıyor, yani kilit her turda kurulu.
         · `contentRevision` budanırken dağıtım referans kümesi HENÜZ eksiksiz
           (dağıtım budaması SONRA koşuyor) → `Cascade` ile teslim kaydı
           düşürme yolu bu turda kapalı. Dağıtımı budanan bir revision ancak
           GELECEK turda serbest kalır; bir haftalık bu gecikme kasıtlı pay. */
    ['boostRun', async () => {
      out.boostRunDeleted = await pruneBoostRunsKeepLatest(boostKeep, prismaClient);
    }],
    ['contentRevision', async () => {
      out.contentRevisionDeleted = await pruneContentRevisionsKeepLatest(contentRevisionKeep, prismaClient);
    }],
    ['contentDeployment', async () => {
      out.contentDeploymentDeleted = await pruneContentDeploymentsKeepLatest(contentDeploymentKeep, prismaClient);
    }],
    ['contentDraft', async () => {
      /* ⚠️⚠️ YALNIZ ARCHIVED + FAILED, YAŞA GÖRE. Diğer üç durum SİLİNMEZ:
           · DRAFT / APPROVED = ONAY KUYRUĞU. `autoGenerateContentDrafts`
             "aktif taslak varsa üretme" diyerek kuyruğu koruyor; silmek
             kullanıcının onayını beklediği işi yok etmek olurdu.
           · PUBLISHED = müşterinin WordPress'inde CANLI içerik.
             `content/technicalFix` bunları take 100 ile okuyup `publishedAt`
             üzerinden "bayatladı, yenile" görevi üretiyor; silmek o görevi
             sessizce kapatır ve içerik canlıda bayatlamaya devam eder.
         ARCHIVED bir sonraki üretim turunda üzerine yazılmış taslak
         (`contentDrafts.js` yeni tur açarken eski DRAFT'ları arşivliyor),
         FAILED terminal. İkisinin de `contentHtml` alanı tam makale gövdesi
         (`@db.Text`), yani gerçek disk. `updatedAt` kullanılıyor: arşivlenme
         anı odur, `createdAt` değil. */
      const r = await prismaClient.contentDraft.deleteMany({
        where: { status: { in: ['ARCHIVED', 'FAILED'] }, updatedAt: { lt: ageCutoff(now, draftDays) } },
      });
      out.contentDraftDeleted = r.count;
    }],
    ['weeklyReport', async () => {
      /* ⚠️ SAYI, YAŞ DEĞİL. Tek okuyucu `dashboardController`:
         `findFirst orderBy createdAt desc`, yani pencere = 1 satır. Yaş kuralı,
         raporu bir süredir üretilmeyen (plan düşmüş / tarama durmuş) tenant'ın
         panelindeki "son haftalık rapor" kartını BOŞALTIRDI; sayı kuralında en
         yeni satır her koşulda duruyor. Varsayılan 104 ≈ iki yıllık haftalık
         arşiv ("geçen yıl ne yazmıştık" cevaplanabilir kalsın). */
      out.weeklyReportDeleted = await pruneKeepLatestPerGroup(prismaClient.weeklyReport, {
        keepN: weeklyReportKeep,
        select: { id: true, tenantId: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        grupAnahtari: (row) => row.tenantId,
      });
    }],
    ['actionProgress', async () => {
      out.actionProgressDeleted = await pruneActionProgress(ageCutoff(now, actionDays), prismaClient);
    }],
    ['refreshToken', async () => {
      /* ⚠️⚠️ SÜRESİ DOLMUŞ oturum jetonları (08-17'de eklendi). Her girişte bir
         satır açılıyor, iptal `updateMany` ile İŞARETLEYEREK yapılıyor ve
         hiçbir satır SİLİNMİYORDU: tablo giriş sayısıyla sonsuz büyüyor.
         ⚠️ YALNIZ `expiresAt` geçmiş olanlar. Bu sınır güvenlik için ŞART:
            jeton ailesi rotasyonu, sunulan bir jetonun DAHA ÖNCE döndürülmüş
            olduğunu görünce tüm aileyi iptal ediyor (yeniden kullanım
            tespiti). Süresi DOLMAMIŞ bir satırı silmek o tespiti kör ederdi.
            Süresi dolmuş jeton zaten her koşulda reddediliyor, yani silmek
            hiçbir kapıyı zayıflatmıyor.
         ⚠️ `usageDays` kadar ek pay bırakılıyor: olay sonrası inceleme için
            kısa bir kuyruk kalsın. */
      const r = await prismaClient.refreshToken.deleteMany({
        where: { expiresAt: { lt: ageCutoff(now, usageDays) } },
      });
      out.refreshTokenDeleted = r.count;
    }],
    ['authToken', async () => {
      /* ⚠️ Şifre sıfırlama / e-posta doğrulama jetonları. Aynı gerekçe: süresi
         dolmuş olanlar zaten reddediliyor, saklamanın bir faydası yok ve
         kullanılmış jeton hash"lerini süresiz tutmak gereksiz bir yüzey. */
      const r = await prismaClient.authToken.deleteMany({
        where: { expiresAt: { lt: ageCutoff(now, usageDays) } },
      });
      out.authTokenDeleted = r.count;
    }],
    ['jobQueueTracker', async () => {
      /* ⚠️⚠️ İş izleme kayıtları. HER tarama, HER AI üretimi, HER boost bir satır
         açıyor ve hiçbiri silinmiyordu; bu tablo en hızlı büyüyenlerden.
         ⚠️ YALNIZ UÇ DURUMDAKİLER siliniyor: PENDING ve ACTIVE satırlar
            UÇUŞTAKİ işler, silmek panelin "şu an ne çalışıyor" görünümünü
            bozardı. PAUSED de bırakılıyor: o bir KARAR bekliyor.
         ⚠️ SKIPPED de siliniyor ama COMPLETED ile aynı kovaya konmuyor demek
            değil: ikisi de UÇ durum, ikisi de yaşa göre gidiyor. */
      const r = await prismaClient.jobQueueTracker.deleteMany({
        where: { status: { in: ['COMPLETED', 'FAILED', 'SKIPPED'] }, createdAt: { lt: ageCutoff(now, usageDays) } },
      });
      out.jobTrackerDeleted = r.count;
    }],
    ['anomalyLog', async () => {
      /* ⚠️ YALNIZ ÇÖZÜLMÜŞ anomaliler. Çözülmemiş olanlar hâlâ EYLEM BEKLİYOR;
         yaşına bakarak silmek, kullanıcının hiç görmediği bir sorunu sessizce
         yok etmek olurdu. */
      const r = await prismaClient.anomalyLog.deleteMany({
        where: { resolved: true, createdAt: { lt: ageCutoff(now, usageDays) } },
      });
      out.anomalyLogDeleted = r.count;
    }],
    ['workspaceInvite', async () => {
      // Süresi dolmuş davetler (kullanılmış veya kullanılmamış) → birikmesin.
      const r = await prismaClient.workspaceInvite.deleteMany({ where: { expiresAt: { lt: new Date(now) } } });
      out.workspaceInviteDeleted = r.count;
    }],
    ['sharedReport', async () => {
      // Süresi dolmuş paylaşılan raporlar (anonim lead-magnet dahil; expiresAt'lı olanlar).
      const r = await prismaClient.sharedReport.deleteMany({ where: { expiresAt: { lt: new Date(now) } } });
      out.sharedReportDeleted = r.count;
    }],
    ['auditLog', async () => {
      // Güvenlik denetim izi: AUDIT_LOG_RETENTION_DAYS'ten eski kayıtlar (KVKK süreli saklama).
      out.auditLogDeleted = await pruneAuditLogs({ retentionDays: auditDays, now, db: prismaClient });
    }],
  ];

  // DLQ (park kuyruğu): tüketici worker'ı YOK + removeOnComplete/Fail:false → sınırsız
  // büyür (sağlayıcı kesintisinde Redis şişer). dlqQueue verildiyse X günden eski
  // park-işlerini discard et + kalan birikimi raporla/uyar. (Worker'dan enjekte; statik
  // Redis importu yok → retention DB-testi ağsız kalır.)
  if (dlqQueue) {
    tasks.push(['dlq', async () => {
      const graceMs = dlqDays * DAY;
      let removed = 0;
      for (const type of ['wait', 'failed', 'completed', 'delayed', 'paused']) {
        try {
          const ids = await dlqQueue.clean(graceMs, 1000, type);
          removed += Array.isArray(ids) ? ids.length : 0;
        } catch { /* bu durum tipi yoksa/desteklenmiyorsa geç */ }
      }
      out.dlqDeleted = removed;
      try { out.dlqRemaining = await dlqQueue.count(); } catch { /* sayım kritik değil */ }
      if (out.dlqRemaining > DLQ_BACKLOG_ALERT && typeof dlqAlert === 'function') {
        await dlqAlert({ remaining: out.dlqRemaining, cleaned: out.dlqDeleted });
      }
    }]);
  }

  for (const [name, run] of tasks) {
    try {
      await run();
    } catch (err) {
      out.errors.push(`${name}: ${err.message}`);
    }
  }

  return out;
}

export default { runRetention };
