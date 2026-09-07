/**
 * Citation Scanner Processor — citation-poc.js'in BullMQ'ya taşınmış hali.
 *
 * Tenant -> otomatik Türkçe sorgular -> (gemini.js + detect.js POC mantığı)
 *   -> CitationMetric kaydı. gemini.js zaten 429 için kendi exponential
 *   backoff'unu yapar; BullMQ ayrıca iş-seviyesi backoff sağlar (çift koruma).
 */

import { safeGet } from '../../ssrfGuard.js';
import prisma from '../../db/prisma.js';
import { runBrandScan, getEnabledEngines } from '../../citation/engines/index.js';
import { confidenceFromRuns } from '../../citation/confidence.js';
import { olcumProtokolu , sorguSetiParmakIzi } from '../../citation/protokol.js';
import { incompleteMeasurementEngines, latestCompleteMetric } from '../../citation/measurement.js';
import { buildSourceCoverage, sanitizeSources } from '../../citation/sourceGap.js';
import { compareCommonEngines } from '../../citation/engineCoverage.js';
import { buildFactSet, summarizeFactuality } from '../../citation/factCheck.js';
import { buildVisibilityAlerts } from '../../citation/visibilityAlerts.js';
import { refreshTenantTrackedQueries } from '../../citation/queryGenerator.js';
import { detectLocation } from '../../analytics/discoveryEngine.js';
import { persistCitationMeasurement } from '../../analytics/benchmarking.js';
import { syncTenantPrompts } from '../../prompts/promptRegistry.js';
import { metrigiProjekteEt } from '../../prompts/promptProjection.js';
import {
  consumeUsageReservation,
  releaseUsageReservation,
  USAGE_OPERATIONS,
} from '../../billing/usageService.js';
import { getWorkspacePlanAccess } from '../../billing/planLimits.js';
import { ATLAMA_KODLARI } from '../jobSkip.js';
import logger from '../../logger.js';

function domainOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return String(url || '');
  }
}

/* Motor başına sorgu tekrarı: ürünün TAM ölçüm tanımı. Paket bunu KISABİLİR
   (`config/plans.js` → `taramaTekrari`); `narrowedByPlan` damgası o hâli
   panele taşıyor ki daraltılmış ölçüm tam ölçüm gibi sunulmasın. */
export const VARSAYILAN_TEKRAR = 3;

/**
 * Marka-NÖTR kategori sorguları (ADİL benchmark). Tenant VE rakipler AYNI
 * jenerik sorgularla ölçülür: "en iyi {kategori} öner" cevabında kim anılıyor?
 *
 * Eski yöntem rakipleri ADIYLA soruyordu ("X hakkında bilgi") -> rakip her
 * zaman %100 anılıyordu, tenant jenerik sorulduğu için düşük kalıyordu ->
 * clientGap hep ~-100, kıyas anlamsızdı. Artık ikisi de aynı soru setiyle.
 */
/**
 * Etkin motor vardı ama HİÇ başarılı çalıştırma olmadıysa (hepsi 429/5xx ile
 * patladı) bu "ölçüm başarısız"dır — gerçek %0 görünürlük DEĞİL. Yanıltıcı 0
 * skoru kaydetmemek için kullanılır ("empty > wrong").
 */
export function isMeasurementFailure(enabledEngineIds, totalRuns) {
  return Array.isArray(enabledEngineIds) && enabledEngineIds.length > 0 && totalRuns === 0;
}

/**
 * Tarama kapsamını çöz: hangi motorlar ölçümü TAM tamamladı + tarama kaydedilmeli mi.
 *
 * ÖNCEKİ DAVRANIŞ (bug): etkin motorlardan BİRİ bile eksik kalınca (örn. SerpApi kotası,
 * xAI limiti) TÜM tarama atılıyordu → metrik yok, kullanım kotası tüketilmiyor →
 * rezervasyon retry/sweep ile serbest → "tarama hakkı" 300'e geri sıçrıyordu. 6 motorla
 * bu neredeyse her taramada oluşuyordu. ARTIK: tamamlanan motor alt-kümesiyle ölç + kota
 * tüket; YALNIZ hiç motor tamamlanmadıysa (ölçecek veri yok) başarısız say → retry.
 * (engineRuns zaten yalnız tam-koşan motorların koşularını içerir → skor onlar üzerinden.)
 *
 * @returns {{incompleteEngines:string[], completedEngineIds:string[], measurementFailed:boolean}}
 */
export function resolveScanCoverage(enabledEngineIds, byEngine, expectedRunsPerEngine, totalRuns) {
  const incompleteEngines = incompleteMeasurementEngines(enabledEngineIds, byEngine, expectedRunsPerEngine);
  const completedEngineIds = (Array.isArray(enabledEngineIds) ? enabledEngineIds : [])
    .filter((id) => !incompleteEngines.includes(id));
  const measurementFailed = !completedEngineIds.length || isMeasurementFailure(enabledEngineIds, totalRuns);
  return { incompleteEngines, completedEngineIds, measurementFailed };
}

/**
 * Tarama hatasından (eksik motor kapsamı) operatör-görünür anomali üretir (observability).
 * Kota/oran-sınırı örüntüsü VEYA tüm motorlar düştü → CRITICAL; aksi WARNING. null = anomali yok.
 */
export function buildScanFailureAnomaly(enabledEngineIds, incompleteEngines, byEngine = {}) {
  const total = Array.isArray(enabledEngineIds) ? enabledEngineIds.length : 0;
  const failed = Array.isArray(incompleteEngines) ? incompleteEngines.length : 0;
  if (!total || !failed) return null;
  const quota = incompleteEngines.some((id) => /quota|rate.?limit|too many|\b429\b/i.test(byEngine?.[id]?.error || ''));
  /* ⚠️⚠️ HANGİ MOTORUN DÜŞTÜĞÜ ARTIK ALARMIN İÇİNDE (2026-09-06). Eskiden yalnız
     SAYI vardı ("1/2 motor ölçüm yapamadı") ve motor adı `byEngine` içinde hazır
     dururken kullanılmıyordu. Sonucu ölçüldü: alarmı gören kişi hangi motorun
     düştüğünü öğrenmek için her seferinde veritabanına inmek zorunda kalıyordu.
     Sayı tek başına eyleme dönüştürülemez; "ChatGPT" ile "Gemini" düştüğünde
     yapılacak iş farklı (hangi sağlayıcının kotasına bakılacağı değişiyor).
     ⚠️ ETİKET kullanılıyor (`label`), teknik kimlik değil: bu metin müşteriye
        görünüyor ve depo kuralı görünür jargonu yasaklıyor. Etiket yoksa
        kimliğe düşülüyor, çünkü adsız kalmak sayıya geri dönmek demek.
     ⚠️ LİSTE KIRPILIYOR: sekiz motorun yedisi düştüğünde alarm bir motor
        kataloğuna dönmesin diye ilk üç ad yazılıp gerisi sayılıyor.
     ⚠️ Bu metin dedupe anahtarının parçası (aşağıda `description` ile
        sorgulanıyor). Ad eklemek dedupe'u DARALTIYOR ve bu doğru: önce Gemini,
        sonra ChatGPT düştüğünde artık iki ayrı alarm yazılıyor; eskiden ikincisi
        birincinin gölgesinde susuyordu. */
  const etiketler = incompleteEngines.map((id) => byEngine?.[id]?.label || id);
  const adlar = etiketler.length
    ? `${etiketler.slice(0, 3).join(', ')}${etiketler.length > 3 ? ` ve ${etiketler.length - 3} motor daha` : ''}`
    : '';
  const severity = (failed >= total || quota) ? 'CRITICAL' : 'WARNING';
  /* ⚠️ Uzun tire (em dash) YASAK (depo kuralı) ve bu metin MÜŞTERİYE görünüyor
     (AnomalyLog -> panel uyarı kutusu -> haftalık e-posta). Noktalı virgüle
     çevrildi; metin dedupe anahtarının parçası olduğu için deploy sonrası 6
     saat boyunca eski açıklamayla bir kez daha eşleşmeyebilir, kabul edildi. */
  const reason = quota ? 'kota/oran sınırı olabilir, API kotanızı kontrol edin' : '';
  /* Tek parantez: ad ve sebep ayrı ayrı parantezlenirse cümle okunmaz hâle
     geliyordu ("... yapamadı (ChatGPT) (kota/oran ...)"). */
  const parantez = [adlar, reason].filter(Boolean).join('; ');
  return {
    severity,
    description: `AI tarama: ${failed}/${total} motor ölçüm yapamadı${parantez ? ` (${parantez})` : ''}.`,
  };
}

/** Motor sonuçlarını CitationMetric JSON alanı için küçük ve geriye uyumlu biçime çevirir. */
export function compactCitationRuns(engineRuns) {
  return (Array.isArray(engineRuns) ? engineRuns : []).map((r) => ({
    engine: r.engineId,
    engineLabel: r.engineLabel,
    query: r.query,
    cited: r.cited,
    mentioned: r.mentioned,
    visible: Boolean(r.visible || r.mentioned || r.cited),
    competitors: r.competitorsFound,
    position: r.position ?? null,                                 // C2 — yanıttaki sıra
    sentiment: r.sentiment ?? null,                               // C2 — marka çevresi duygusu
    competitorSentiment: Array.isArray(r.competitorSentiment) ? r.competitorSentiment : [], // G1
    factFlags: Array.isArray(r.factFlags) ? r.factFlags : [],     // D1 — olgusal tutarsızlık
    sources: sanitizeSources(r.sources),
  }));
}

export function buildCategoryQueries(tenant) {
  const kws = (tenant?.industryKeywords || []).filter(Boolean);
  const detected = detectLocation(kws); // şehir veya 'Türkiye'
  const location = detected && detected !== 'Türkiye' ? detected : '';
  // Kategori = konum olmayan anahtar kelimeler (en fazla 2).
  const cats = kws.filter((k) => k.toLocaleLowerCase('tr') !== location.toLocaleLowerCase('tr')).slice(0, 2);
  const seeds = cats.length ? cats : [tenant?.businessType || 'işletme'];
  const queries = seeds.map((c) => (location ? `en iyi ${location} ${c} öner` : `en iyi ${c} öner`));
  if (seeds[0]) {
    queries.push(location ? `${location} ${seeds[0]} tavsiye eder misin` : `${seeds[0]} tavsiye eder misin`);
  }
  return [...new Set(queries)].slice(0, 5);
}

/** Zamanlanmış işler sağlayıcı çağrısından önce geçerli bir rezervasyona sahip olmalı. */
async function assertScheduledReservation(job) {
  if (!job.data.scheduled) return;
  const reservationId = job.data.usageReservationId;
  if (!reservationId) {
    throw new Error('citation: zamanlanmış tarama kullanım rezervasyonu olmadan çalıştırılamaz');
  }
  const reservation = await prisma.usageReservation.findUnique({ where: { id: reservationId } });
  if (!reservation
    || reservation.status !== 'RESERVED'
    || reservation.operation !== USAGE_OPERATIONS.SCHEDULED_SCAN
    || reservation.amount !== 1) {
    throw new Error(`citation: zamanlanmış tarama rezervasyonu geçersiz (${reservationId})`);
  }
  if (reservation.tenantId && reservation.tenantId !== job.data.tenantId) {
    throw new Error(`citation: zamanlanmış tarama rezervasyonu farklı tenant'a ait (${reservationId})`);
  }
}

/**
 * Tarama sorgularını çöz: kalıcı trackedQueries varsa onu kullan (stabil zaman
 * serisi). Yoksa ve izin verildiyse LLM ile üret + Tenant'a yaz; o da olmazsa
 * heuristik buildCategoryQueries'e düş. Rakip yolunda allowGenerate=false ->
 * bekleyen sorgu yoksa heuristik; toplu LLM üretimi yapılmaz.
 */
async function resolveQueries(tenant, { allowGenerate = false } = {}) {
  if (tenant?.trackedQueries?.length) return tenant.trackedQueries;
  if (allowGenerate && tenant?.id) {
    const generated = await refreshTenantTrackedQueries(tenant.id);
    if (generated.length) return generated;
  }
  return buildCategoryQueries(tenant);
}

/**
 * Rakip baseline taraması. Önce erişilebilirlik: 403/404 veya ulaşılamaz ise
 * SKIPPED işaretlenir (DİREKTİF #5, onboarding'i bozmaz). Aksi halde etkin
 * motorlarla anılma oranı ölçülür ve Competitor.baselineScore'a yazılır.
 *
 * ⚠️⚠️ ATLAMA `skipped` ALANINI DİZE OLARAK DÖNDÜRÜYOR (2026-08-28 düzeltmesi).
 *    Eskiden `skipped: true` (boolean) dönüyordu ve `services/queue/jobSkip.js`
 *    → `sonucAtlamasi` sözleşmesi DİZE bekliyor: boolean gelince `null` dönüyor,
 *    `markTrackerFinished` izleyiciye COMPLETED yazıyor ve hiç sağlayıcı çağrısı
 *    yapılmamış bir iş SLO'da BAŞARI sayılıyordu. Ölçülen sonuç: bot engelli bir
 *    rakip panelde "tamamlandı" görünüyordu.
 *    ⚠️ Kod BILINMEYEN: bu bir plan/kota kararı değil, dış sitenin erişilebilir
 *       olmaması. `ATLAMA_KODLARI`na yeni kod eklemek `jobSkip.js` + panel
 *       sözlüğünü birlikte değiştirmeyi gerektiriyor; sebep dizesi ayrıntıyı
 *       zaten taşıyor.
 *    ⚠️ Sebep dizesi `atlamaKodu()` regexlerine ("kota", "plan|paket",
 *       "zaten kuyrukta") ÇARPMAYACAK şekilde seçildi; kod yine de açıkça
 *       geçiliyor, türetmeye bırakılmıyor.
 */
async function scanCompetitor(competitorId, { scanFn = runBrandScan } = {}) {
  const competitor = await prisma.competitor.findUnique({ where: { id: competitorId } });
  if (!competitor) throw new Error(`citation: rakip bulunamadı (${competitorId})`);

  try {
    // SSRF: redirect & DNS-rebinding korumalı fetch (depolanmış rakip URL'i fetch anında doğrulanır)
    const res = await safeGet(competitor.url, {
      timeout: 8000,
      maxRedirects: 5,
      responseType: 'text',
      validateStatus: () => true,
      headers: { 'User-Agent': 'GEO-SaaS-Bot/1.0', Accept: 'text/html' },
    });
    if (res.status === 403 || res.status === 404) {
      await prisma.competitor.update({
        where: { id: competitorId },
        data: { status: 'SKIPPED', lastScannedAt: new Date() },
      });
      logger.warn(`[citation] rakip SKIPPED (HTTP ${res.status})`, { competitorId, url: competitor.url });
      return {
        competitorId,
        skipped: `rakip sitesi ölçüme kapalı (HTTP ${res.status})`,
        skipKod: ATLAMA_KODLARI.BILINMEYEN,
        httpStatus: res.status,
      };
    }
  } catch (err) {
    await prisma.competitor.update({
      where: { id: competitorId },
      data: { status: 'SKIPPED', lastScannedAt: new Date() },
    });
    logger.warn('[citation] rakip erişilemedi -> SKIPPED', { competitorId, error: err.code || err.message });
    /* ⚠️ Sebebe SAĞLAYICI/ağ hata kodu giriyor (kod yoksa mesajın ilk 120 hanesi):
       "erişilemedi" tek başına operatöre DNS mi, TLS mi, zaman aşımı mı olduğunu
       söylemiyor ve bu satır izleyiciye `skipReason` olarak yazılıyor. */
    return {
      competitorId,
      skipped: `rakip sitesine erişilemedi (${String(err?.code || err?.message || 'bilinmeyen hata').slice(0, 120)})`,
      skipKod: ATLAMA_KODLARI.BILINMEYEN,
    };
  }

  // Rakibi, MÜŞTERİNİN aynı kategori sorgularıyla ölç (adil kıyas — aynı soruya
  // verilen cevapta rakip anılıyor mu?). Tenant'ın kategorisini competitor.tenantId'den al.
  const tenant = await prisma.tenant.findUnique({
    where: { id: competitor.tenantId },
    select: { industryKeywords: true, businessType: true, trackedQueries: true },
  });
  const brand = {
    name: competitor.name,
    domain: domainOf(competitor.url),
    aliases: [competitor.name],
    competitors: [],
  };
  const queries = await resolveQueries(tenant, { allowGenerate: false });
  // Çoklu motor: etkin tüm motorlarda tek tur. (Gemini-only ise eski davranış.)
  const { runs, byEngine, enabledEngineIds } = await scanFn({ brand, queries, runsPerQuery: 1 });
  const incompleteEngines = incompleteMeasurementEngines(enabledEngineIds, byEngine, queries.length);
  if (incompleteEngines.length) {
    throw new Error(`citation: rakip taramasında eksik motor kapsamı (${incompleteEngines.join(', ')})`);
  }
  const total = runs.length;
  const mentioned = runs.filter((r) => r.mentioned || r.cited).length;
  const score = total ? Math.round((mentioned / total) * 100) : 0;
  logger.info('[citation] rakip taraması motorları', { competitorId, engines: enabledEngineIds });

  await prisma.competitor.update({
    where: { id: competitorId },
    data: { baselineScore: score, status: 'SCANNED', lastScannedAt: new Date() },
  });
  logger.info(`[citation] rakip baseline skor %${score}`, { competitorId, name: competitor.name });
  return { competitorId, score };
}

/**
 * AI GÖRÜNÜRLÜK ÖLÇÜMÜ BU PLANDA VAR MI (kapı ÜRETENİN içinde).
 *
 * ⚠️⚠️ NEDEN İŞLEMCİDE, ÇAĞIRANDA DEĞİL (08-14 ürün kararı): atıf taramasını
 *    kuyruğa alan DÖRT yol var ve üçü HTTP ucundan geçmiyor:
 *      1. `POST /api/tenants/:id/scan`        → rota kapısı (`aiVisibility`) + kota
 *      2. haftalık nöbet                      → `olcumModu` dallanması
 *      3. günlük nöbet                        → plan okuması
 *      4. ONBOARDING İŞLEMCİSİ                → HİÇ KAPI YOKTU
 *      (+ DLQ replay, elle kuyruğa basma)
 *
 * ⚠️⚠️ İKİ AYRI SORU SORUYOR (ikinci tur, kullanıcı: "SEO pakette ai ölçüm olmalı
 *    freedeki gibi"):
 *      `aiVisibility`       → ölçüm bu planda VAR MI (bugün üç kademede de var;
 *                             ileride ölçümsüz bir paket satılırsa tek kapı bu).
 *      `otomatikAiTaramasi` → YALNIZ `scheduled:true` işlerde ek koşul. SEO
 *                             paketinde ölçüm TALEP ÜZERİNE: manuel tarama ve
 *                             kurulum taraması GEÇER, nöbetin açtığı iş GEÇMEZ.
 *    Bu ayrım olmadan ya kurulum ölçümü kapanırdı (müşteri ilk gün AI verisi
 *    görmezdi) ya da nöbet haftada 240 ücretli çağrı yakardı.
 *
 * ⚠️ FIRLATMIYOR: plan kararı hata değil ve `attempts:5` ile beş kez
 *    tekrarlanmasının anlamı yok (`services/queue/jobSkip.js` sözleşmesi).
 * ⚠️ Workspace'siz tenant = operatör/pilot → kapı yok (usageGuard ADMIN
 *    bypass'ının aynısı).
 * ⚠️ Rakip işinde `tenantId` boş gelirse rakip satırından çözülüyor: kapı
 *    "tenantId yoksa geç" derse en pahalı yol açık kalırdı.
 */
async function aiOlcumKapisi({ tenantId, competitorId, scheduled = false }, { db = prisma } = {}) {
  let sahipTenantId = tenantId || null;
  if (!sahipTenantId && competitorId) {
    const competitor = await db.competitor.findUnique({
      where: { id: competitorId },
      select: { tenantId: true },
    });
    sahipTenantId = competitor?.tenantId || null;
  }
  if (!sahipTenantId) return { izinli: true, sebep: null, limits: null };

  const tenant = await db.tenant.findUnique({
    where: { id: sahipTenantId },
    select: { id: true, workspaceId: true },
  });
  // Tenant yoksa karar bu kapının işi değil; aşağıdaki gövde dürüst hata versin.
  if (!tenant) return { izinli: true, sebep: null, limits: null };
  // Workspace'siz tenant = operatör/pilot: kademe tavanı geçerli (varsayılanlar).
  if (!tenant.workspaceId) return { izinli: true, sebep: null, limits: null };

  const access = await getWorkspacePlanAccess(tenant.workspaceId, { db });
  if (!access) return { izinli: false, sebep: 'workspace bulunamadı', limits: null };
  const limits = access.limits || {};
  if (limits.aiVisibility !== true) {
    return { izinli: false, sebep: 'plan AI görünürlük ölçümünü kapsamıyor', limits };
  }
  /* ZAMANLANMIŞ iş ek koşul istiyor: ölçümü talep üzerine satan pakette
     (`otomatikAiTaramasi:false`) nöbetin/DLQ tekrarının açtığı tarama koşmamalı.
     Manuel ve kurulum taramaları bu koşula GİRMİYOR. */
  if (scheduled && limits.otomatikAiTaramasi !== true) {
    return { izinli: false, sebep: 'plan otomatik AI taramasını kapsamıyor (ölçüm talep üzerine)', limits };
  }
  /* ⚠️ RAKİP ATIF TARAMASI AYRI HAK (08-14, "seo'da çağrıyı azaltsak"): rakip
     başına 40 sağlayıcı çağrısı, 3 rakiple tarama maliyetinin YARISI. Kapalıysa
     rakip satırı taranmıyor (PENDING kalıyor) ve kıyas SEO tarafından geliyor
     (`…/competitor-seo`, rakip başına 1 HTTP çekimi, LLM yok). */
  if (competitorId && limits.rakipAiOlcumu !== true) {
    return { izinli: false, sebep: 'plan rakip AI ölçümünü kapsamıyor', limits };
  }
  return { izinli: true, sebep: null, limits };
}

/**
 * Bu tarama motor başına kaç tekrar koşacak (plan TAVANI uygulanır).
 *
 * ⚠️ `Math.min`: çağıran açıkça `runsPerQuery` geçse bile plan tavanını aşamaz
 *    (`config/plans.js` → kademe tavan, paket yalnız kısar kuralının ikizi).
 *    Aksi hâlde tek satırlık bir iş verisi paket sınırını delerdi.
 * @returns {{runsPerQuery:number, planTavani:number, daraltildi:boolean}}
 */
/**
 * Paketin motor tavanına göre kullanılacak motor listesini keser. SAF.
 *
 * ⚠️⚠️ 09-03 kullanıcı kararı. Daha önce REDDEDİLMİŞ bir daraltma ve gerekçesi
 *    hâlâ geçerli, bilerek alındı: motor seti pakete göre değişince müşterinin
 *    skoru PAKET DEĞİŞTİRDİĞİNDE de değişir ve bu gerçek bir görünürlük
 *    değişimi DEĞİL. Depoda ölçülmüş tuzak (2026-06-17).
 * ⚠️⚠️ BU YÜZDEN SESSİZ OLAMAZ: dönüşteki `daraltildi` metriğe ve panele
 *    yazılıyor. Daraltmayı söylemeden yapmak, bu depoda dört kez çıkan
 *    "eksik ölçümü tam ölçüm gibi sunma" sınıfının bir örneği olurdu.
 * ⚠️ SIRA ANLAMLI: `ALL_ENGINES` öncelik sırasında (gemini birincil) ve tavan
 *    o sırayı kesiyor. Sırayı değiştiren, hangi paketin hangi motoru gördüğünü
 *    de değiştirmiş olur.
 * ⚠️ TAVAN, ETKİN MOTOR SAYISINDAN BÜYÜKSE daraltma YOK: anahtarı olmayan
 *    motor zaten listede değil ve onu "paket daralttı" diye raporlamak yalan
 *    olurdu (2026-06-17 olayının tam tersi hata).
 *
 * ⚠️⚠️ AÇIK LİSTE (`limits.motorlar`) TAVANI EZER (2026-09-07 kullanıcı kararı:
 *    "ücretsiz planda google ai mod da olsun"). Tavan yalnız "ilk N" diyebilir
 *    ve `ai_mode` öncelik sırasında 6. sırada; ücretsiz pakete onu vermenin
 *    tavanla tek yolu 6 motor açmaktı, yani istenmeyen beş motor daha.
 *    ⚠️ SIRAYI DEĞİŞTİRMEK ÇÖZÜM DEĞİLDİ: `ai_mode`ı 3. sıraya almak ÜCRETLİ
 *       paketlerin içeriğini de değiştirirdi (SEO paketi Perplexity'yi
 *       kaybederdi). Açık liste yalnız kendi paketini etkiliyor.
 *    ⚠️ İKİNCİ MEKANİZMA DEĞİL, AYNI FONKSİYONUN İKİNCİ İFADE BİÇİMİ: dönüş
 *       sözleşmesi (`motorlar`/`motorTavani`/`daraltildi`) aynı, yani metrik,
 *       panel ve rapor tarafında hiçbir şey değişmiyor.
 *    ⚠️ LİSTEDEKİ MOTORUN ANAHTARI YOKSA SESSİZCE DÜŞER ve bu doğru davranış:
 *       `etkinMotorlar` zaten anahtarı olanlar. Ölçümün gerçek kapsamı metriğe
 *       `enabledEngines`/`completedEngines` olarak yazılıyor, yani "verdik"
 *       ile "ölçebildik" karışmıyor.
 */
export function motorlariTavanaKes(etkinMotorlar, limits) {
  const liste = Array.isArray(etkinMotorlar) ? etkinMotorlar : [];

  const acikListe = Array.isArray(limits?.motorlar) ? limits.motorlar : null;
  if (acikListe && acikListe.length) {
    /* Sıra ETKİN LİSTEDEN alınıyor, paketin yazım sırasından değil: kayıtta
       motor sırasının her pakette aynı olması kıyaslamayı kolaylaştırıyor. */
    const secili = liste.filter((m) => acikListe.includes(m.id));
    return {
      motorlar: secili,
      motorTavani: acikListe.length,
      daraltildi: secili.length < liste.length,
    };
  }

  const tavan = Number(limits?.motorTavani);
  if (!Number.isFinite(tavan) || tavan <= 0 || tavan >= liste.length) {
    return { motorlar: liste, motorTavani: Number.isFinite(tavan) && tavan > 0 ? tavan : null, daraltildi: false };
  }
  return { motorlar: liste.slice(0, tavan), motorTavani: tavan, daraltildi: true };
}

export function tekrarSayisi(limits, istenen) {
  const taban = Number(istenen) > 0 ? Number(istenen) : VARSAYILAN_TEKRAR;
  const planTavani = Number(limits?.taramaTekrari) > 0 ? Number(limits.taramaTekrari) : VARSAYILAN_TEKRAR;
  const runsPerQuery = Math.max(1, Math.min(taban, planTavani));
  return { runsPerQuery, planTavani, daraltildi: planTavani < VARSAYILAN_TEKRAR };
}

/**
 * Rezervasyonu kapatır ve BU İŞİ ASLA FIRLATMAZ.
 *
 * ⚠️⚠️ NEDEN AYRI FONKSİYON (08-19): "üretim teslim edildikten sonra muhasebe
 *    yüzünden fırlatma" kuralı bu dosyada İKİ yerde gerekiyor (rakip dalı +
 *    tenant dalı) ve rakip dalı 08-17'de atlanmıştı. Kural iki kez kopyalanınca
 *    biri güncelleniyor öteki kalıyor; tek gövdede durması bu tekrarın önü.
 * ⚠️ İKİ AYRI BAŞARISIZLIK YOLU VAR, İKİSİ DE YUTULUYOR:
 *      1. `{ok:false}`  → rezervasyon zaten RELEASED/missing; tekrar denemek
 *         onu geri getirmiyor, yalnız üretimi tekrarlıyor.
 *      2. FIRLATMA      → `consumeUsageReservation` P2034'ü üç kez deneyip
 *         fırlatıyor (`services/billing/usageService.js`). Bu yol yakalanmazsa
 *         `attempts:5` devreye girer ve teslim edilmiş bir üretim 4 kez daha
 *         koşar. Fırlatan yolda borç ZATEN damgalanmış oluyor
 *         (`damgalaTuketimHatasi`), yani `settlePendingConsumptions` bu satırı
 *         sonradan CONSUMED'a çekiyor: kayıp muhasebe değil, yalnız gecikme.
 * ⚠️ Sağlayıcı/DB hatasını yutmuyoruz: kod + mesaj olduğu gibi loglanıyor
 *    (tek arama terimi: "kullanım YAZILAMADI").
 */
async function kullanimiKapat(reservationId, { tenantId = null, is = 'citation-scan' } = {}) {
  if (!reservationId) return { kapandi: true, atlandi: true };
  try {
    const consumed = await consumeUsageReservation(reservationId, { tenantId });
    if (consumed.ok) return { kapandi: true };
    logger.error('[usage] üretim yapıldı, kullanım YAZILAMADI (yeniden denenmeyecek)', {
      reservationId,
      sebep: consumed.released ? 'released' : (consumed.missing ? 'missing' : 'bilinmiyor'),
      tenantId,
      is,
    });
    return { kapandi: false, sebep: consumed.released ? 'released' : (consumed.missing ? 'missing' : 'bilinmiyor') };
  } catch (err) {
    logger.error('[usage] üretim yapıldı, kullanım YAZILAMADI (istisna, yeniden denenmeyecek)', {
      reservationId,
      tenantId,
      is,
      hataKodu: err?.code || null,
      hata: err?.message || null,
      sonrasi: 'tüketim borcu damgalandı; borç taraması (settlePendingConsumptions) kapatacak',
    });
    return { kapandi: false, sebep: 'istisna' };
  }
}

/**
 * @param {object} job BullMQ işi.
 * @param {{scanFn?:Function, rakipTaraFn?:Function}} [deps] YALNIZ test seam'i;
 *        plan kapısı ve kota yolu BİLEREK enjekte edilemiyor (kardeşi
 *        `seoCrawlProcessor.js` ile aynı kural: kapıyı testte devre dışı
 *        bırakabilen bir seam, kapının kendisini ölçülemez yapar).
 */
export async function processCitationScan(job, {
  scanFn = runBrandScan,
  rakipTaraFn = scanCompetitor,
} = {}) {
  const { tenantId, competitorId } = job.data;

  /* ⚠️ KAPI HER ŞEYDEN ÖNCE, rezervasyon doğrulamasından da önce: aşağıdaki
     gövde doğrudan sağlayıcı çağırıyor. */
  const kapi = await aiOlcumKapisi(job.data);
  if (!kapi.izinli) {
    /* Rezervasyon varsa GERİ VER: zamanlanmış tarama rezervasyonu enqueue'dan
       ÖNCE açılıyor, atlanan iş müşterinin kotasını 6 saat tutmasın (süpürme
       zaten bırakırdı, biz hemen bırakıyoruz). Bırakma patlarsa iş yine atlanır. */
    if (job.data.usageReservationId) {
      await releaseUsageReservation(job.data.usageReservationId, `plan-skip:citation:${kapi.sebep}`)
        .catch((err) => logger.warn('[citation] atlanan taramanın rezervasyonu bırakılamadı', {
          tenantId, reservationId: job.data.usageReservationId, error: err.message,
        }));
    }
    logger.info('[citation] tarama atlandı (plan/paket)', { tenantId, competitorId, sebep: kapi.sebep });
    return { tenantId, competitorId: competitorId || null, skipped: kapi.sebep, skipKod: ATLAMA_KODLARI.PLAN };
  }

  await assertScheduledReservation(job);

  // Rakip baseline modu (onboarding keşfi veya zamanlanmış tarama).
  if (competitorId) {
    const result = await rakipTaraFn(competitorId, { scanFn });

    /* ⚠️⚠️ ATLANAN RAKİP KOTA YAKMIYOR (2026-08-28 bulgusu). `scanCompetitor`
       erişilemeyen/403 dönen bir rakipte HİÇ sağlayıcı çağrısı yapmadan
       dönüyor; aşağıdaki `kullanimiKapat` ise rezervasyonu KOŞULSUZ
       tüketiyordu. Ölçüldü: rezervasyon CONSUMED, `usageEvent` 1 adet
       SCHEDULED_SCAN, sağlayıcı çağrısı 0. Kurumsal pakette 25 rakip var, yani
       bot engelli her rakip HER HAFTA bir ölçüm hakkı yakıyordu.
       Üretim yoksa muhasebe de olmamalı: rezervasyon BIRAKILIYOR.
       ⚠️ `kullanimiKapat` DEĞİL `releaseUsageReservation`: ilki "ürün teslim
          edildi, borcu yaz" yolu; burada teslim edilen bir şey yok.
       ⚠️ Bırakma patlarsa iş yine atlanmış sayılıyor (yalnız uyarı): kuyruk
          `attempts:5` ve fırlatmak, hiç ölçüm yapmamış bir işi dört kez daha
          koştururdu. Süpürme (`sweepStaleReservations`) 6 saatte zaten alır. */
    const atlamaSebebi = typeof result?.skipped === 'string' && result.skipped.trim()
      ? result.skipped.trim()
      : (result?.skipped ? 'rakip taraması yapılamadı' : null);
    if (atlamaSebebi) {
      /* ⚠️ Ad bilerek `atlamaKodu` DEĞİL: `jobSkip.js` aynı adda bir FONKSİYON
         ihraç ediyor (sebepten kod türetir). Yerel bir sabitin onu
         gölgelemesi, ileride o fonksiyon import edildiğinde sessiz bir
         karışıklık üretirdi. */
      const secilenKod = ATLAMA_KODLARI[result?.skipKod] || ATLAMA_KODLARI.BILINMEYEN;
      if (job.data.usageReservationId) {
        await releaseUsageReservation(
          job.data.usageReservationId,
          `competitor-skip:citation:${atlamaSebebi}`,
        ).catch((err) => logger.warn('[citation] atlanan rakibin rezervasyonu bırakılamadı', {
          tenantId,
          competitorId,
          reservationId: job.data.usageReservationId,
          error: err?.message || null,
        }));
      }
      logger.info('[citation] rakip taraması atlandı (ölçüm yapılmadı)', {
        tenantId, competitorId, sebep: atlamaSebebi,
      });
      /* ⚠️ Dönüş `jobSkip.js` sözleşmesinde: `skipped` DİZE + geçerli `skipKod`.
         Böylece `markTrackerFinished` izleyiciye SKIPPED yazıyor; eskiden
         boolean geldiği için `sonucAtlamasi` null dönüyor, satır COMPLETED
         oluyor ve hiç ölçüm yapmamış iş SLO'da BAŞARI sayılıyordu. */
      return {
        tenantId: tenantId || null,
        competitorId,
        skipped: atlamaSebebi,
        skipKod: secilenKod,
        httpStatus: result?.httpStatus ?? null,
      };
    }

    /* ⚠️⚠️ FIRLATMIYORUZ, ÜRÜN ZATEN TESLİM EDİLDİ (08-19 hata düzeltmesi;
       kardeşleri bu sözleşmeyi 08-17'de aldı, AYNI DOSYADAKİ rakip dalı
       atlanmıştı). Eskiden burada `throw` vardı ve kuyruk `attempts:5`:
       ölçüm birimi rakip başına 40 sağlayıcı çağrısı ve `scanCompetitor`
       `Competitor.baselineScore`u YAZDIKTAN sonra fırlıyordu. Yani geçici bir
       DB çakışması 40 çağrıyı 200'e çıkarıyor, taban skoru her denemede
       yeniden yazıyor ve rakip kıyası bu gürültünün üstüne kuruluyordu.
       ⚠️ Rezervasyon geri gelmiyor; yeniden denemek muhasebeyi DÜZELTMİYOR,
          yalnız üretimi tekrarlıyor. */
    await kullanimiKapat(job.data.usageReservationId, { tenantId, is: 'citation-competitor-scan' });
    return result;
  }

  if (!tenantId) throw new Error('citation: "tenantId" gerekli.');

  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
  if (!tenant) throw new Error(`citation: tenant bulunamadı (${tenantId})`);

  const brand = {
    name: tenant.name,
    domain: domainOf(tenant.url),
    aliases: [tenant.name],
    competitors: job.data.competitors || [],
  };
  const queries = job.data.queries || (await resolveQueries(tenant, { allowGenerate: true }));
  /* ⚠️ TEKRAR SAYISI PLANDAN (08-14, "seo'da çağrıyı azaltsak"): kademe 3,
     `seo-danismanlik` 2. Çağrı sayısı doğrudan bununla çarpılıyor
     (sorgu × tekrar × motor), yani bu satır faturanın kendisi. Daraltma
     `narrowedByPlan` ile metriğe yazılıyor; sessizce daraltmak, bu depoda dört
     kez çıkan "veri yokluğunu/eksikliğini ölçüm gibi sunma" sınıfının beşincisi
     olurdu. */
  const { runsPerQuery, planTavani, daraltildi } = tekrarSayisi(kapi.limits, job.data.runsPerQuery);

  // Çoklu motor taraması (Gemini + varsa OpenAI/Perplexity). Motor-kırılımlı.
  // D1 — olgusal doğruluk için tenant gerçekleri (kuruluş yılı/puan/sektör) geçilir.
  /* ⚠️⚠️ PAKET MOTOR TAVANI (09-03). Etkin motor listesi paketin tavanına
     kesiliyor; daraltma aşağıda `measurementScope`a yazılıyor ve panel
     söylüyor. Sessiz daraltma bu üründe kabul edilemez (gerekçenin tamamı
     `motorlariTavanaKes` başında ve `config/plans.js` -> `motorTavani`).
     ⚠️ `scanFn` testlerde enjekte ediliyor ve o sahte fonksiyon `engines`
        parametresini yok sayabilir; bu yüzden daraltma bilgisi ÇAĞRIDAN DEĞİL
        buradaki hesaptan yazılıyor. */
  const { motorlar: kullanilacakMotorlar, motorTavani, daraltildi: motorDaraltildi } =
    motorlariTavanaKes(getEnabledEngines(), kapi.limits);

  /* ⚠️⚠️ İLERLEME REDIS'E YAZILIYOR, POSTGRES'E DEĞİL (2026-09-06). Kullanıcı
     çubuk ve "kaç dakika kaldı" istedi; bunun bedeli taramanın SICAK YOLUNA
     periyodik veritabanı yazımı olamazdı. BullMQ'nun `updateProgress`i işin
     ilerlemesini zaten Redis'te tutuyor ve API süreci `citationQueue.getJob`
     ile okuyabiliyor: yeni bir tablo, kuyruk ya da doğruluk kaynağı yok.
     ⚠️ Ölçülen yük: 2 motor × 5 sorgu × 2 tekrar = 20 koşu, yani ~6 dakikada
        20 Redis yazımı. Sekiz motorda 120. İhmal edilebilir.
     ⚠️ YAZIM PATLARSA TARAMA DÜŞMÜYOR: `job` testlerde sahte olabiliyor ve
        `updateProgress` taşımayabiliyor; ölçüm asıl iş, gösterge süs. */
  const ilerlemeBildir = typeof job?.updateProgress === 'function'
    ? (durum) => { job.updateProgress(durum).catch(() => {}); }
    : null;

  const { runs: engineRuns, byEngine, enabledEngineIds, motorKunye } = await scanFn({
    brand,
    queries,
    runsPerQuery,
    engines: kullanilacakMotorlar,
    factSet: buildFactSet(tenant),
    ilerleme: ilerlemeBildir,
  });
  const total = engineRuns.length;
  const expectedRunsPerEngine = queries.length * runsPerQuery;
  const { incompleteEngines, completedEngineIds, measurementFailed } = resolveScanCoverage(
    enabledEngineIds,
    byEngine,
    expectedRunsPerEngine,
    total,
  );

  // Eksik motor varsa TARAMAYI ATMA: tamamlanan motorlarla ölç + kota tüket (eski davranış
  // taramayı çöpe atıp kotayı churn ediyordu → "tarama hakkı 300'e sıçrar" bug'ı). Yalnız
  // operatör-görünür anomali yaz (deduped) ki kota/limit fark edilsin.
  if (incompleteEngines.length) {
    const engineErrors = Object.entries(byEngine)
      .filter(([id]) => incompleteEngines.includes(id))
      .map(([id, stat]) => `${id}: ${stat.error || `${stat.totalRuns}/${expectedRunsPerEngine} çalışma`}`);
    logger.warn('[citation] eksik motor kapsamı → tamamlanan motorlarla kaydedildi', {
      tenantId, completedEngineIds, incompleteEngines, errors: engineErrors,
    });
    /* ⚠️⚠️ "SON DENEME" KAPISI YALNIZ FIRLATAN DALDA (2026-08-28 bulgusu).
       Eskiden anomali KOŞULSUZ `isLastAttempt` arkasındaydı ve kısmi kapsam
       yolunda iş İLK DENEMEDE başarıyla bitiyor: `attemptsMade = 0`,
       `maxAttempts = 5` (services/queue/index.js → DEFAULT_JOB_OPTIONS), yani
       `0 >= 4` hiç doğru olmuyor. Sonuç: "1/8 motor ölçüm yapamadı (kota/oran
       sınırı olabilir)" CRITICAL anomalisi ÜRETİMDE HİÇ YAZILMIYORDU.
       ⚠️⚠️ Bu, 2026-06-17 olayının tam sınıfı: OpenAI kotası bitti, skor sahte
          olarak %38'den %20'ye düştü ve sebebini gösteren tek sinyal buydu.
       Kapı yalnız `measurementFailed` (aşağıda FIRLATAN) dalında anlamlı: orada
       iş beş kez tekrarlanıyor ve her denemede aynı satırı yazmanın anlamı yok.
       ⚠️ `attemptsMade` BullMQ'da 0'dan başlıyor ve HATADA artıyor (ölçüldü:
          node_modules/bullmq → job.js), yani 5 denemelik işte son koşuda 4. */
    const maxAttempts = (job?.opts && job.opts.attempts) || 1;
    const sonDeneme = (job?.attemptsMade ?? 0) >= maxAttempts - 1;
    const anomaly = buildScanFailureAnomaly(enabledEngineIds, incompleteEngines, byEngine);
    if (anomaly && (!measurementFailed || sonDeneme)) {
      try {
        /* ⚠️⚠️ DEDUPE `description` SÜZÜYOR (2026-08-28). Eskiden yalnız
           "son 6 saatte çözülmemiş HERHANGİ bir anomali var mı" diye
           bakılıyordu: müşterinin açık duran ilgisiz bir düşüş alarmı, motor
           arızası alarmını da susturuyordu. Kardeş sorgu (görünürlük alarmı,
           bu dosyanın sonunda) `description`ı zaten süzüyordu; asimetri
           buradaydı. */
        const recent = await prisma.anomalyLog.findFirst({
          where: {
            tenantId,
            resolved: false,
            description: anomaly.description,
            createdAt: { gte: new Date(Date.now() - 6 * 60 * 60 * 1000) },
          },
        });
        if (!recent) {
          await prisma.anomalyLog.create({ data: { tenantId, severity: anomaly.severity, description: anomaly.description } });
        }
      } catch (err) {
        /* Anomali kaydı best-effort, taramayı bozmuyor; ama SESSİZ de kalmıyor:
           yutulan bir hata, "alarm neden yazılmadı" sorusunu cevapsız bırakır. */
        logger.warn('[citation] motor arızası anomalisi yazılamadı', {
          tenantId, error: err?.message || null,
        });
      }
    }
  }

  // GERÇEK başarısızlık = HİÇ motor ölçüm tamamlayamadı (ölçecek veri yok) → metrik yazma/
  // kota tüketme; BullMQ backoff ile yeniden dene (yanıltıcı %0/boş skor kaydetme).
  if (measurementFailed) {
    throw new Error(`citation: hiçbir motor ölçüm tamamlayamadı (${incompleteEngines.join(', ') || 'totalRuns=0'})`);
  }

  /* ⚠️⚠️ ATIF PAYDASI, KAYNAK VEREBİLEN MOTORLARIN KOŞULARI (09-06).
     `detect.js` içinde `cited = sources.some(...)`, yani kaynak döndüremeyen
     bir motorun her koşusu zorunlu olarak `cited: false`. O koşuları havuza
     katmak, markayı olduğundan DAHA AZ alıntılanmış göstermek demek: paydaya
     giriyorlar, paya asla giremiyorlar. Anılma ve görünürlük paydası
     DEĞİŞMİYOR, çünkü onlar kaynak gerektirmiyor ve o motorlar onları
     gerçekten ölçüyor.
     ⚠️ Bugün sekiz motorun sekizi de kaynak verebiliyor (Grok'un canlı
        araması aynı gün açıldı), yani bu kapı şu an sıfır satır eliyor.
        Yazılma sebebi ileriye dönük: bir motorun araması kapatıldığında
        havuz sessizce bozulmasın. */
  const kaynaksizMotorlar = new Set(
    Object.entries(byEngine || {})
      .filter(([, m]) => m && m.kaynakVerebilir === false)
      .map(([id]) => id),
  );

  const competitorTally = {};
  let cited = 0;
  let citedPayda = 0;
  let mentioned = 0;
  let visible = 0;
  for (const r of engineRuns) {
    if (!kaynaksizMotorlar.has(r.engineId)) {
      citedPayda += 1;
      if (r.cited) cited += 1;
    }
    if (r.mentioned) mentioned += 1;
    if (r.visible || r.mentioned || r.cited) visible += 1;
    r.competitorsFound.forEach((c) => {
      competitorTally[c] = (competitorTally[c] || 0) + 1;
    });
  }
  // Çalıştırma kayıtları motor bilgisiyle (geriye uyumlu alan adları korunur).
  const runs = compactCitationRuns(engineRuns);
  const sourceCoverage = buildSourceCoverage(runs);

  // Genel skor = tüm motorların çalıştırmalarında havuzlanmış görünürlük oranı:
  // marka adı cevapta geçtiyse VEYA kaynaklarda domain cite edildiyse görünür.
  const score = total ? Math.round((visible / total) * 100) : 0;
  // Skorun belirsizliği: AI cevapları non-deterministik; havuzlanmış görünürlük
  // oranına Wilson %95 güven aralığı (scoreLow..scoreHigh) ekle (#4 metodoloji).
  const confidence = confidenceFromRuns(visible, total);

  // D4 — alarm için ÖNCEKİ tam metrik (bu tarama "latest" olmadan önce).
  const priorComplete = latestCompleteMetric(
    await prisma.citationMetric.findMany({
      where: { tenantId }, orderBy: { scannedAt: 'desc' }, take: 10,
      select: { score: true, scannedAt: true, selfMentions: true },
    }),
  );

  /* ⚠️⚠️ ÖLÇÜM KÜNYESİ (08-21). Bu ürünün sattığı şey bir sayı ve o sayı YALNIZ
     üretildiği koşullarla anlamlı. Motor seti, tekrar sayısı ve güven aralığı
     zaten kayıtta; eksik olan MODEL SÜRÜMÜ, ALGILAYICI SÜRÜMÜ, SORGU SETİ
     SÜRÜMÜ ve SKOR FORMÜLÜ idi. Bunlar env'den okunuyordu ve saklanmıyordu,
     yani `OPENAI_MODEL` değiştiği gün bütün geçmiş skorlar sessizce
     kıyaslanamaz hâle geliyordu. Gerekçenin tamamı `citation/protokol.js`ta.
     ⚠️ `motorKunye` taramadan geliyor (yazma anında yeniden türetilmiyor):
        tarama sırasında değişen bir ayar künyeye yanlış yansımasın. */
  const sorguSurumleri = Array.isArray(tenant.queryVersions) ? tenant.queryVersions : [];
  const protokol = olcumProtokolu({
    motorKunye,
    guven: confidence,
    runsPerQuery,
    sorguSeti: {
      /* ⚠️ Arşiv numarası SETİ TANIMLAMIYOR (bkz. `sorguSetiParmakIzi` notu):
         `snapshot()` değişiklikten ÖNCEKİ seti kaydediyor ve baskın yol
         (`refreshTenantTrackedQueries`) `queryVersions`a hiç dokunmuyor.
         Süreklilik için yazılmaya devam ediyor, belirleyici olan parmak izi. */
      surum: sorguSurumleri.length ? (sorguSurumleri[sorguSurumleri.length - 1]?.version ?? null) : null,
      adet: queries.length,
      /* ⚠️⚠️ GERÇEKTEN SORULAN SETTEN türetiliyor, tenant kaydından değil. */
      parmakIzi: sorguSetiParmakIzi(queries),
    },
  });

  const { metric: yazilanMetrik } = await persistCitationMeasurement({
    tenantId,
    protokol,
    protokolSurumu: protokol.surum,
    competitorMentions: competitorTally,
    selfMentions: {
      runs,
      /* ⚠️ Payda `citedPayda`: kaynak veremeyen motorların koşuları dışarıda.
         Hiç ölçülebilir koşu yoksa `null` (ölçemedik), `0` değil. */
      citationRate: citedPayda ? cited / citedPayda : null,
      citationPayda: citedPayda,
      mentionRate: total ? mentioned / total : 0,
      visibilityRate: total ? visible / total : 0,
      totalRuns: total,
      confidence, // { scoreLow, scoreHigh, rate, n, method } — havuzlanmış güven aralığı
      engines: completedEngineIds, // YALNIZ ölçümü tamamlayan motorlar (dürüst kapsam)
      byEngine: completedEngineIds.length === enabledEngineIds.length
        ? byEngine
        : Object.fromEntries(Object.entries(byEngine).filter(([id]) => completedEngineIds.includes(id))),
      sourceCoverage, // kaynak dönen koşu oranı + benzersiz kaynak domain sayısı
      coverage: {
        /* ⚠️⚠️ `complete` ARTIK SABİT DEĞİL (08-17 hata düzeltmesi). Eskiden
           koşulsuz `true` yazılıyor ve `engines`/`byEngine` yalnız tamamlayan
           motorlara daraltılıyordu; böylece "kaç motor ETKİNDİ" bilgisi kayıttan
           TAMAMEN kayboluyordu. `summarizeMetricCoverage` kaydın kendi
           listesinden okuduğu için tanım gereği tutarlı çıkıyor, yani yeni
           yazılan hiçbir metrik `isCompleteMetric === false` olamıyordu ve
           panelin "Son tarama eksik kapsamlıydı" başlığı ÖLÜ KODdu.
           Bu, 2026-06-17'de yaşanan olayın kaynak verisi: bir motorun kotası
           bitince skor düşüyor ama kayıt bunu "tam ölçüm" diye saklıyordu.
           `compareCommonEngines` o turda sonucu kurtarmıştı; kaynak veri hâlâ
           dürüst değildi.
           ⚠️ `enabledEngines` ve `failedEngines` de yazılıyor: sonradan "skor
              neden düştü" sorusu ancak bu iki alanla cevaplanabiliyor. */
        complete: completedEngineIds.length === enabledEngineIds.length,
        expectedRunsPerEngine,
        enabledEngines: enabledEngineIds,
        failedEngines: enabledEngineIds
          .filter((id) => !completedEngineIds.includes(id))
          .map((id) => ({ id, error: byEngine?.[id]?.error || null })),
        completedEngines: completedEngineIds,
        totalEngines: completedEngineIds.length,
        /* ⚠️ SÖZLEŞME (panel + rapor okuyor): ölçümün DERİNLİĞİ. `runsPerQuery`
           motor başına tekrar, `narrowedByPlan` paketin bunu kademe tavanının
           (3) altına çektiğini söyler. Ölçülen bedel: tekrar 3 → 2'de Wilson
           %95 bandı %50 civarında 18 → 21 puana genişliyor, yani skor DAHA
           GÜRÜLTÜLÜ; kullanıcıya "daha dar ölçüm" olduğu söylenmeli.
           ⚠️ Bu alan aynı zamanda KIYASLANABİLİRLİK sinyali: farklı
           `runsPerQuery` ile alınmış iki skoru yan yana koyarken güven bantları
           kullanılmalı (motor-seti tuzağının kardeşi). */
        runsPerQuery,
        planRunsPerQuery: planTavani,
        narrowedByPlan: daraltildi,
        /* ⚠️ AYRI ALAN, `narrowedByPlan`a KATILMIYOR: o alan tekrar sayısının
           daraltıldığını söylüyor, bu ise motor SETİNİN. İkisini tek bayrakta
           birleştirmek, panelde hangi daraltmanın olduğunu söyleyemez hâle
           getirirdi ve kıyaslanabilirlik açısından ikisi farklı şeyler. */
        motorTavani,
        enginesNarrowedByPlan: motorDaraltildi,
      },
    },
    score,
  });

  /* ══════ Prompt projeksiyonu (aşama A) ══════
     Ölçüm prompt bazında SQL'den okunabilsin diye türetilmiş satırlar yazılıyor.
     Kaynak hâlâ yukarıdaki `selfMentions` JSON'u; bu yalnız okuma kolaylığı.

     ⚠️⚠️ HATA YUTULUYOR VE BU BİLİNÇLİ. Ürün bu noktada ZATEN TESLİM EDİLDİ:
        metrik yazıldı, tarama başarılı. Buradan `throw` etmek, hemen altındaki
        kota tüketimini atlatır ve `attempts: 5` yüzünden tüm taramayı 4 kez
        daha koşturur. Tam olarak 08-17'de düzeltilen sınıf (tek istek için 5
        metrik satırı + 5 kat sağlayıcı faturası). Projeksiyon ikincil bir
        okuma kolaylığı; taramanın başarı koşulu değil.
     ⚠️ Eşitleme ÖLÇÜLEN sorgu setinden yapılıyor (`queries`), tenant'ın
        dizisinden değil: projeksiyon her ölçülen promptu bulabilsin. */
  try {
    await syncTenantPrompts(tenantId, queries, { provenance: 'SYNTHETIC', sourceDetail: 'scan' });
    await metrigiProjekteEt(
      { ...yazilanMetrik, selfMentions: { runs } },
      { completedEngineIds },
    );
  } catch (err) {
    logger.warn('[prompts] projeksiyon yazılamadı, tarama etkilenmedi', {
      tenantId, error: err && err.message,
    });
  }

  /* ⚠️⚠️ FIRLATMIYORUZ, ÜRÜN ZATEN TESLİM EDİLDİ (08-17 hata düzeltmesi).
     Eskiden burada `throw` vardı ve kuyruk `attempts: 5`: muhasebe satırı
     yazılamadığı için tüm iş 4 kez daha koşuyordu. Ölçüldü: tek istek
     5 CitationMetric satırı, 5 BenchmarkingResult satırı ve 5 kat sağlayıcı
     faturası üretiyor (gerçek rakamlarla 120 çağrı yerine 600). Yani
     "kullanımı yazamadık" hatası, kullanımı BEŞ KATINA çıkararak
     cezalandırıyordu; hem bize maliyet hem müşterinin skor grafiğine tek
     taramadan beş sahte nokta.
     ⚠️ Gövde `kullanimiKapat`a taşındı (08-19): aynı kural rakip dalında da
        gerekiyordu ve orada YOKTU. */
  await kullanimiKapat(job.data.usageReservationId, { tenantId, is: 'citation-scan' });

  // D4 — düşüş / rakip-geçiş / halüsinasyon alarmı → AnomalyLog (panel + portföy + e-posta).
  // Best-effort + 24sa dedupe (aynı açıklama spam'lenmez); taramayı ASLA bozmaz.
  try {
    /* ⚠️⚠️ MOTOR SETİ DEĞİŞTİYSE DÜŞÜŞ ALARMI ÜRETİLMİYOR (08-17 düzeltmesi).
       `buildVisibilityAlerts` yalnız `latest.score` ile `previous.score`u
       çıkarıyordu; iki tarafın motor setinin farklı olabileceği hiç
       sorulmuyordu. Ölçüldü: geçen hafta Gemini %20 + OpenAI %100 (havuz %60),
       bu hafta OpenAI kota hatasıyla düşüyor ve Gemini BİREBİR AYNI %20 —
       müşteriye "AI görünürlüğü düştü: %60 → %20 (-40 puan)" diye CRITICAL
       alarm gidiyordu. Aynı veriden `comparableScoreSeries` 0 diyor.
       Bu alarm sessiz bir log değil: AnomalyLog → panel uyarı kutusu → portföy
       ekranı → haftalık e-posta. Yani sistem YANLIŞ olayı yükseltip DOĞRU
       olayı (kota bitti) hiç bildirmiyordu. Ürünün dürüst ölçüm iddiasının tam
       tersi: ölçüm arızası müşterinin görünürlük kaybı gibi sunuluyordu.
       ⚠️ Alarm tamamen susturulmuyor: kapsam değişimi AYRI bir anomali olarak
          yazılıyor, çünkü bu da operatörün bilmesi gereken gerçek bir olay. */
    const kapsamKiyasi = priorComplete
      ? compareCommonEngines(priorComplete, { selfMentions: { byEngine } })
      : null;
    const kapsamDegisti = Boolean(kapsamKiyasi && kapsamKiyasi.engineSetChanged);

    const alerts = kapsamDegisti ? [] : buildVisibilityAlerts({
      latest: { score, visibilityRate: total ? visible / total : 0, totalRuns: total, competitorMentions: competitorTally },
      previous: priorComplete,
      factuality: summarizeFactuality(runs),
    });

    if (kapsamDegisti) {
      const dusen = (kapsamKiyasi.dropped || []).map((d) => d.label || d.id).join(', ');
      const eklenen = (kapsamKiyasi.added || []).map((d) => d.label || d.id).join(', ');
      alerts.push({
        severity: 'INFO',
        description: `Ölçüm kapsamı değişti; skor önceki taramayla doğrudan kıyaslanamaz.`
          + (dusen ? ` Düşen motor(lar): ${dusen}.` : '')
          + (eklenen ? ` Eklenen motor(lar): ${eklenen}.` : '')
          + (kapsamKiyasi.comparable ? ` Ortak motorlarda ${kapsamKiyasi.baselineScore} → ${kapsamKiyasi.currentScore}.` : ''),
      });
    }
    for (const a of alerts) {
      const recent = await prisma.anomalyLog.findFirst({
        where: { tenantId, resolved: false, description: a.description, createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
      });
      if (!recent) await prisma.anomalyLog.create({ data: { tenantId, severity: a.severity, description: a.description } });
    }
  } catch (err) {
    logger.warn('[citation] görünürlük alarmı yazılamadı (atlandı)', { tenantId, error: err.message });
  }

  logger.info(`[citation] tarama bitti, skor %${score}`, {
    tenantId,
    score,
    engines: enabledEngineIds,
    // Fatura kalemi: sorgu × tekrar × motor. Daraltma olduysa logdan da okunsun.
    runsPerQuery,
    narrowedByPlan: daraltildi,
    motorTavani,
    enginesNarrowedByPlan: motorDaraltildi,
    saglayiciCagrisi: queries.length * runsPerQuery * enabledEngineIds.length,
    byEngine: Object.fromEntries(Object.entries(byEngine).map(([k, v]) => [k, v.score])),
  });
  return { tenantId, score, byEngine };
}

export default { processCitationScan };
