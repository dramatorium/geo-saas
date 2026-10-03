/**
 * Agent Heartbeat — otonom zamanlanmış görevler (node-cron).
 *
 * Her Pazar 03:00 (Europe/Istanbul):
 *   1. Tüm aktif tenant'lar + rakipleri için citation taraması kuyruğa alınır.
 *   2. Taramaların bitmesi beklenir (sınırlı süre).
 *   3. Her tenant için trend tespiti (anomali + olası re-boost).
 *   4. Her tenant için Türkçe haftalık rapor üretilir.
 *
 * Çoklu worker güvenli: scheduler her worker sürecinde kurulur ama heartbeat
 * Redis dağıtık kilidiyle korunur — kilidi yalnız tek worker alır, diğerleri
 * o tetiklemeyi atlar. Böylece çift kullanım rezervasyonu / çift rapor / çift
 * e-posta olmaz.
 */

import cron from 'node-cron';
import { QueueEvents } from 'bullmq';
import prisma from '../db/prisma.js';
import connection from '../queue/connection.js';
import {
  QUEUE_NAMES,
  enqueueAssetGeneration,
  enqueueCitationScan,
  enqueueSeoCrawl,
} from '../queue/index.js';
import { detectAndAct } from '../analytics/trendEngine.js';
import { refreshTenantSemantics } from '../analytics/pythonBridge.js';
import { monitorTenantContent } from '../boost/contentMonitor.js';
import { refreshTenantFaqs } from '../boost/faqGenerator.js';
import { ajaniKosur } from '../agents/kosum.js';
import { refreshTenantSameAs } from '../boost/sameAs.js';
import { suresiDolanPlanlariDusur } from '../billing/planExpiry.js';
import { aylikKredileriYenile } from '../billing/krediYenileme.js';
import { krediUyarilariniGonder } from '../billing/krediUyarisi.js';
import { yenilemeHatirlatmalariniGonder } from '../billing/yenilemeHatirlatma.js';
import { hosgeldinSupur } from '../email/hosgeldin.js';
import { generateWeeklyReport } from '../notifications/reportGenerator.js';
import { enqueueScheduledCitationScan } from './scheduledCitationScan.js';
import { runDailyScanHeartbeat } from './dailyScanHeartbeat.js';
import { NOBET_ADIMLARI, OLCUM_MODLARI, olcumModu } from './nobetKapisi.js';
import { syncTenantGscIndex } from '../gsc/sync.js';
/* ⚠️ HAM `runTenantBoostVerification` / `sendPilotWeeklyEmail` ÇAĞRILMIYOR,
   BİLEREK: plan/paket kapısı bu sarmalayıcıların içinde ("öncesi ve sonrası"
   Yapay Zeka paketinin vaadi, SEO paketinde kapalı). Statik nöbetçi bu dosyada
   ham çağrıyı yakalar (`test/seo-paketi-olcum.test.js`). */
import { otonomBoostDogrulama, otonomPilotEpostasi } from './otonomAdimlar.js';
import { autoGenerateContentDrafts } from '../content/contentDrafts.js';
import { autoPublishApprovedDrafts } from '../content/wordpressPublisher.js';
import { otonomSerpRankTakibi } from '../seo/serpRank.js';
import { runRetention } from '../maintenance/retention.js';
import { cleanupJunkAccounts } from '../auth/junkCleanup.js';
import { sweepStaleReservations } from '../billing/usageService.js';
import { withLock } from '../queue/distributedLock.js';
import { runStudioHeartbeat } from './studioNobet.js';
import logger from '../logger.js';
import { izlemIle, izlemKimligiUret } from '../observability/izlem.js';
import env from '../../config/env.js';

const WEEKLY_CRON = env.AGENT_CRON;
/* Günlük tarama nöbeti (yalnız paketi GÜNLÜK olan workspace'ler). Haftalık nöbet
   Pazar 03:00'te başlıyor ve ~4 dakika sürebiliyor; günlük 04:00'e alındı ki iki
   nöbet çakışmasın. Aynı gün ikinci tarama zaten dedupe penceresine takılır. */
const DAILY_CRON = env.AGENT_DAILY_CRON;
const TZ = env.AGENT_TZ;
const WAIT_TTL_MS = 15 * 60 * 1000; // taramaların bitmesini en fazla 15 dk bekle
// Çoklu worker tekilleştirme kilidi. Heartbeat WAIT_TTL_MS kadar sürebildiği
// için TTL bolca üstünde tutulur; kilit ayrıca iş boyunca otomatik yenilenir.
const HEARTBEAT_LOCK_KEY = 'geo:lock:weekly-heartbeat';
const HEARTBEAT_LOCK_TTL_MS = WAIT_TTL_MS + 5 * 60 * 1000;
// Günlük nöbet yalnız kuyruğa alıp çıkıyor (beklemiyor) → kısa TTL yeter.
const DAILY_LOCK_KEY = 'geo:lock:daily-scan-heartbeat';
const DAILY_LOCK_TTL_MS = 5 * 60 * 1000;
// Kurulan günlük cron görevi (startScheduler doldurur).
let dailyScanTask = null;

/* Studio nöbeti: etki ölçümü + connector nonce bakımı.
   ⚠️ SAAT 05:00 SEÇİLDİ, bilerek: haftalık nöbet 03:00, günlük tarama 04:00.
      Etki ölçümü TAKİP TARAMASININ SONUCUNU okuyor, yani taramalardan SONRA
      koşmak zorunda; önce koşarsa "takip ölçümü yok" der ve bir gün daha
      bekler.
   ⚠️ Ücretli API harcamıyor, kuyruğa dokunmuyor: yalnız kendi veritabanımız.
      Bu yüzden kilit TTL'si kısa. */
const STUDIO_CRON = '0 5 * * *';
const STUDIO_LOCK_KEY = 'geo:lock:studio-heartbeat';
const STUDIO_LOCK_TTL_MS = 10 * 60 * 1000;

/* Hoş geldin mektubu nöbeti (09-15). Beş dakikada bir: mektup kayıttan 60 ile
   65 dakika sonra gidiyor.
   ⚠️ Kilit TTL'i turu SINIRLAMIYOR (09-16 denetimi düzeltmesi): `withLock` süreç
   yaşadıkça kilidi yeniliyor. Turun süresini `hosgeldinSupur` kendisi sınırlıyor
   (`TUR_SURESI_MS`), SMTP bağlantısını da mailer zaman aşımları. TTL yalnız
   süreç ölünce kilidin ne kadar sonra düşeceğini belirliyor.
   Kurallar `services/email/hosgeldin.js`te. */
const HOSGELDIN_CRON = '*/5 * * * *';
const HOSGELDIN_LOCK_KEY = 'geo:lock:hosgeldin-mektubu';
const HOSGELDIN_LOCK_TTL_MS = 4 * 60 * 1000;
let hosgeldinTask = null;
let studioTask = null;

/**
 * Nöbetin bu turda ATLADIĞI otomatik üretimleri toplar.
 *
 * ⚠️⚠️ NEDEN VAR: plan/kota kapıları doğru çalıştığında nöbet HİÇBİR ŞEY
 *    söylemiyordu; FREE plana düşmüş (ya da workspace'e bağlanmış pilot) bir
 *    tenant'ın otomatik üretimi SESSİZCE duruyordu. Bu depoda tekrarlayan hata
 *    sınıfı bu. Kuyruğa giden işler için ayrım `JobQueueTracker`da
 *    (`services/queue/jobSkip.js`), nöbetin İSTEK İÇİNDE koşan adımları için de
 *    burada: tur sonunda tek bir WARN satırı + `runWeeklyHeartbeat`in dönüşü.
 */
function atlamaToplayici() {
  const kayitlar = [];
  return {
    ekle(tenantId, adim, kod, sebep, { sessizDurus = false } = {}) {
      kayitlar.push({ tenantId, adim, kod: kod || null, sebep: sebep || null, sessizDurus });
    },
    get kayitlar() { return kayitlar; },
    ozet() {
      const adimBasina = {};
      for (const k of kayitlar) adimBasina[k.adim] = (adimBasina[k.adim] || 0) + 1;
      return {
        toplam: kayitlar.length,
        adimBasina,
        // Otomatik üretimi plan yüzünden tamamen duran tenant'lar (tekrarsız).
        durduranTenantlar: [...new Set(kayitlar.filter((k) => k.sessizDurus).map((k) => k.tenantId))],
      };
    },
  };
}

/**
 * Sağlayıcı parası harcayan bir nöbet adımını çalıştırır ve ATLAMASINI toplar.
 *
 * ⚠️⚠️ KAPI ARTIK BURADA DEĞİL (08-14, bir sonraki tur). Önceki tur plan kapısını
 *    bu sarmalayıcının içinde tutuyordu; deponun kuralı kapının ÜRETENİN İÇİNDE
 *    olması, ki yeni bir çağıran atlayamasın. Kapı taşındı:
 *      `generateWeeklyReport`      → kendi içinde (tek çağıranı nöbet)
 *      `otonomSerpRankTakibi`      → otonom giriş noktası (`trackTenantSerpRank`
 *                                    ADMIN ucu için kapısız kalıyor)
 *    Bu fonksiyonun kalan işi: (1) üretenin döndürdüğü atlama raporunu nöbet
 *    özetine yazmak, (2) adım patlarsa turu düşürmemek. İkisi de nöbetin kendi
 *    sorumluluğu, üretenin değil.
 *
 * @param {{id:string, workspaceId?:string|null}} tenant
 * @param {{adim:string, calistir:Function, atlamalar?:object}} opts
 * @returns {Promise<{calisti:boolean, atlama:object|null}>}
 */
export async function nobetAdimiCalistir(tenant, { adim, calistir, atlamalar = null } = {}) {
  let sonuc = null;
  try {
    sonuc = await calistir(tenant);
  } catch (err) {
    /* Üretenler zaten kendi içinde yutuyor; bu ikinci emniyet. Tur içinde 25
       tenant dolaşılıyor, tek tenant'ın sağlayıcı hatası kalan 24'ü iptal edemez. */
    logger.error('[agent] nöbet adımı hata', { tenantId: tenant.id, adim, error: err.message });
    return { calisti: true, atlama: null };
  }
  if (sonuc?.atlandi) {
    if (atlamalar) atlamalar.ekle(tenant.id, adim, sonuc.kod, sonuc.sebep, sonuc);
    logger.info('[agent] ücretli nöbet adımı atlandı (plan)', {
      tenantId: tenant.id, adim, sebep: sonuc.sebep,
    });
    return { calisti: false, atlama: sonuc };
  }
  return { calisti: true, atlama: null };
}

async function refreshChangedSiteSignals({ tenantId, content }) {
  /* ⚠️⚠️ SSS TAZELEME AJAN SÖZLEŞMESİNDEN GEÇİYOR (Faz 1, 09-03). İşin kendisi
     DEĞİŞMEDİ: `refreshTenantFaqs` aynı fonksiyon, aynı argümanlarla çağrılıyor.
     Değişen tek şey ETRAFI: koşum kendi `izlemId`siyle kaydediliyor, harcaması
     `LlmCall` üzerinden toplanıyor, zaman aşımı ve tavan manifestten geliyor
     (`services/agents/manifest.js` -> `sss-tazeleme`).
     ⚠️ Ajan koşumu HATA FIRLATMIYOR: başarısızlık `durum: FAILED` olarak
        kaydına yazılıyor ve `sonuc` null dönüyor. Nöbetin geri kalanı bir SSS
        tazelemesi patladı diye durmamalı; eski davranış da böyleydi
        (`refreshTenantFaqs` kendi içinde yutuyordu). */
  const [sameAsLinks, faqKosum] = await Promise.all([
    refreshTenantSameAs(tenantId),
    ajaniKosur('sss-tazeleme', {
      tenantId,
      girdi: { siteMetniUzunlugu: String(content?.text || '').length },
      calistir: () => refreshTenantFaqs(tenantId, { siteText: content.text }),
    }),
  ]);
  const faqs = faqKosum?.sonuc ?? null;
  return {
    sameAsRefreshed: Array.isArray(sameAsLinks),
    sameAsCount: Array.isArray(sameAsLinks) ? sameAsLinks.length : null,
    faqRefreshed: Array.isArray(faqs),
    faqCount: Array.isArray(faqs) ? faqs.length : null,
  };
}

/**
 * HAFTALIK ÖLÇÜMÜ KUYRUĞA ALIR. Hangi ölçümün koştuğu PAKETE bağlı (08-14 ürün
 * kararı: "Seo paketinde SEO ölçümü olur ai ölçüm yerine"):
 *   AI  → atıf taraması (tenant + HER rakip), kullanım rezervasyonuyla
 *   SEO → teknik SEO taraması (tenant'ın kendi sitesi), rezervasyonsuz
 *   YOK → otonom döngü yok (FREE) ya da workspace okunamadı
 *
 * ⚠️⚠️ AYRI FONKSİYON ÇÜNKÜ TESTTE KOŞUYOR: `runWeeklyHeartbeat` açılışta
 *    `QueueEvents.waitUntilReady()` ile GERÇEK Redis istiyor, yani ağsız testte
 *    çağrılamıyor. Dallanmayı yalnız kaynak metnini okuyan bir nöbetçiyle
 *    doğrulamak bu depoda zayıf bulundu (43. turun denetçi eleştirisi); bu yüzden
 *    karar mantığı enjekte edilebilir bağımlılıklarla ölçülüyor.
 * ⚠️ SEO işleri `jobs` dizisine GİRMİYOR: çağıranın beklemesi trend/rapor
 *    adımlarının TAZE ATIF METRİĞİ görmesi içindir. Teknik taramanın çıktısını bu
 *    turda kimse okumuyor; beklemek turu uzatır, kilit TTL'sini zorlar.
 * ⚠️ Mod TENANT BAŞINA BİR KEZ çözülüyor (N+1 plan okuması olmasın).
 *
 * @param {Array<{id:string, workspaceId:string|null, competitorRecords?:Array}>} tenants
 * @param {{atlamalar?:object, modFn?:Function, enqueueAiFn?:Function, enqueueSeoFn?:Function}} [deps]
 * @returns {Promise<{jobs:Array, seoTaramaSayisi:number, modlar:Map}>}
 */
export async function haftalikOlcumuKuyrugaAl(tenants, {
  atlamalar = null,
  modFn = olcumModu,
  enqueueAiFn = enqueueScheduledCitationScan,
  enqueueSeoFn = enqueueSeoCrawl,
} = {}) {
  const jobs = [];
  const modlar = new Map();
  let seoTaramaSayisi = 0;

  for (const tenant of tenants) {
    let mod;
    try {
      mod = await modFn(tenant);
    } catch (err) {
      /* Plan okunamadı: ÖLÇÜM YAPMA (fail-closed). Sessizce AI'a düşmek,
         satılmamış ölçümü sağlayıcı parasıyla koşturmak olurdu. */
      logger.error('[agent] ölçüm modu çözülemedi, tenant atlandı', {
        tenantId: tenant.id, error: err.message,
      });
      mod = { mod: OLCUM_MODLARI.YOK, sebep: 'plan okunamadı' };
    }
    modlar.set(tenant.id, mod);

    if (mod.mod === OLCUM_MODLARI.YOK) {
      atlamalar?.ekle(tenant.id, 'HAFTALIK_OLCUM', null, mod.sebep, { sessizDurus: true });
      continue;
    }

    /* ⚠️⚠️ İKİ ÖLÇÜM ARTIK BİRLİKTE KOŞABİLİYOR (2026-09-07). Eskiden bu dal
       `continue` ile bitiyordu, yani teknik SEO taraması koşan pakette ATIF
       taraması hiç açılmıyordu ve tersi de geçerliydi. Teknik SEO taraması
       YALNIZ kalkan `seo-danismanlik` paketindeydi; kullanıcı kararıyla
       ("tüm seo şeyleri ai seo paketine geçsin") üst paketler de alıyor. */
    if (mod.mod === OLCUM_MODLARI.SEO || mod.mod === OLCUM_MODLARI.AI_VE_SEO) {
      try {
        await enqueueSeoFn({
          tenantId: tenant.id,
          workspaceId: tenant.workspaceId,
          source: 'WEEKLY_HEARTBEAT',
          context: 'SEO_CRAWL_WEEKLY',
        });
        seoTaramaSayisi += 1;
      } catch (err) {
        logger.error('[agent] teknik SEO taraması kuyruğa alınamadı', {
          tenantId: tenant.id, error: err.message,
        });
      }
    }

    if (mod.mod === OLCUM_MODLARI.SEO) {
      /* ⚠️ ATIF TARAMASI BU DALDA HİÇ AÇILMIYOR (para yakmasın): ölçülen tavan
         tenant için 5 sorgu × 3 tekrar × motor (prod'da 8 → 120 çağrı), her
         rakip için 5 × 1 × motor (40 çağrı). */
      continue;
    }

    const targets = [null, ...(tenant.competitorRecords || []).map((competitor) => competitor.id)];
    for (const competitorId of targets) {
      try {
        const job = await enqueueAiFn({
          tenantId: tenant.id,
          workspaceId: tenant.workspaceId,
          competitorId,
          enqueueScan: enqueueCitationScan,
        });
        if (job) jobs.push(job);
      } catch (err) {
        logger.error('[agent] tarama kuyruğa alınamadı', {
          tenantId: tenant.id,
          competitorId,
          error: err.message,
        });
      }
    }
  }

  return { jobs, seoTaramaSayisi, modlar };
}

export async function runWeeklyHeartbeat() {
  logger.info('[agent] haftalık heartbeat başladı');

  const tenants = await prisma.tenant.findMany({
    where: { isActive: true },
    include: { competitorRecords: true },
  });
  const atlamalar = atlamaToplayici();
  if (!tenants.length) {
    logger.info('[agent] aktif tenant yok, heartbeat atlandı');
    /* ⚠️ Dönüş şekli her dalda AYNI olmalı: `undefined` dönen bir dal, özeti
       okuyan çağıranı (test/ops) sessizce patlatır. */
    return { tenants: 0, atlanan: atlamalar.ozet() };
  }

  const queueEvents = new QueueEvents(QUEUE_NAMES.CITATION, { connection });
  try {
    await queueEvents.waitUntilReady();

    // 1) Haftalık ölçümü kuyruğa al (hangi ölçüm olduğu PAKETE bağlı).
    const { jobs, seoTaramaSayisi } = await haftalikOlcumuKuyrugaAl(tenants, { atlamalar });
    logger.info(
      `[agent] ${jobs.length} atıf taraması + ${seoTaramaSayisi} teknik SEO taraması kuyruğa alındı`,
      { beklenen: jobs.length },
    );

    // 2) Taramaların bitmesini bekle (sınırlı süre; hata/timeout tolere edilir).
    await Promise.allSettled(jobs.map((j) => j.waitUntilFinished(queueEvents, WAIT_TTL_MS)));
    logger.info('[agent] taramalar tamamlandı -> trend + rapor aşaması');

    // 3 + 4) Her tenant için içerik-boşluğu skorunu tazele -> trend tespiti -> Türkçe rapor.
    //    refreshTenantSemantics asla fırlatmaz (Python/scrape kapalıysa fallback).
    for (const tenant of tenants) {
      // GSC index + sorgu/sayfa performansını tazele (bağlı + yapılandırılmışsa; asla fırlatmaz).
      await syncTenantGscIndex(tenant.id);
      // Sitemap destekli içerik hash'i değiştiyse asset Boost kuyruğa alınır.
      // İlk tarama yalnız baz çizgi oluşturur; değişiklik yoksa LLM/Boost çağrısı yoktur.
      // ⚠️⚠️ BOOST'UN PLAN + KOTA KAPISI BURADA DEĞİL (08-14 üçüncü tur): sert kapı
      //    üreten fonksiyonun içinde (`assetGenerationProcessor` → `boostUretimKapisi`),
      //    böylece yeni bir çağıran atlayamıyor. `monitorTenantContent` ve
      //    `strategicReboost` yalnız REZERVASYONSUZ ön kontrol yapıyor (nasılsa
      //    reddedilecek Boost için SSS/stratejist LLM parası yanmasın). Bu döngüye
      //    ÜÇÜNCÜ bir kapı EKLEME: rezervasyonun tek sahibi üretendir.
      const contentChange = await monitorTenantContent(tenant.id, {
        refreshSignals: refreshChangedSiteSignals,
        enqueueBoost: enqueueAssetGeneration,
      });
      if (contentChange?.status === 'plan-blocked') {
        // Sitesi değişti ama planı Boost'u kapsamıyor: tenant satırına zaten
        // yazılıyor (`siteContentBlock*`), nöbet özetinde de görünsün.
        atlamalar.ekle(tenant.id, 'BOOST_URETIMI', null, contentChange.skipped, { sessizDurus: true });
      }
      await refreshTenantSemantics(tenant.id);
      // Önce önceki Boost'un etkisini taze taramayla ölç. Böylece stop-loss ve
      // başarılı strateji genişletmesi aynı heartbeat'te trend kararına girer.
      /* ⚠️⚠️ "ÖNCESİ VE SONRASI" YAPAY ZEKA PAKETİNİN VAADİ (08-14 ürün kararı):
         SEO Paketi'nda kapalı. Kapı `otonomBoostDogrulama`nın içinde, bu
         satırda değil (yeni bir çağıran atlayamasın). SEO paketinde neyi
         kapattığı ölçüldü: kurulumda üretilen tek Boost (ONBOARDING kotadan muaf)
         GENERATED kalıyor ve doğrulama her hafta canlı siteyi çekip "Dağıtılamadı
         · Injector canlıda görünmüyor" yazıyordu; müşterinin satın almadığı bir
         eklenti için kırmızı arıza satırı. */
      await nobetAdimiCalistir(tenant, {
        adim: NOBET_ADIMLARI.BOOST_DOGRULAMA,
        calistir: (t) => otonomBoostDogrulama(t.id),
        atlamalar,
      });
      // İçerik değişikliği zaten Boost kuyruğa aldıysa aynı heartbeat'te trend
      // motorundan ikinci bir asset işi açma; anomali/rapor hesapları devam eder.
      await detectAndAct(tenant.id, { suppressReboost: contentChange.changed });
      // "Autopilot" içerik hattı: onay kuyruğu boşsa taze taramadaki en zayıf
      // sorgular için yeni grounded taslaklar üret — yayın her zaman insan
      // onayından geçer (panel/WP'de tek tık onayla-yayınla). Asla fırlatmaz.
      // ⚠️⚠️ PLAN + KOTA KAPISI `autoGenerateContentDrafts`İN İÇİNDE (08-14 ikinci
      //    tur): bu döngü `findMany({isActive:true})` ile TÜM tenant'ları dolaşıyor
      //    ve buradaki çağrı eskiden ne plana bakıyor ne kota rezerve ediyordu, yani
      //    HTTP ucunda kapatılan "FREE hesap sınırsız LLM üretimi tetikliyor" deliği
      //    nöbet tarafından açık kalmıştı. Kapıyı servise koyduk (buraya değil) ki
      //    yeni bir çağıran (başka bir cron, elle tetikleme) onu atlayamasın.
      //    Buraya tenant döngüsü içinde ikinci bir kapı EKLEME: rezervasyonun tek
      //    sahibi olmalı, yoksa çift rezervasyon/çift bırakma çıkar.
      const taslakSonucu = await autoGenerateContentDrafts(tenant.id);
      if (taslakSonucu?.skipped) {
        /* Taslak kapısı üretenin içinde (yukarıdaki not) ama SONUCU buraya kadar
           gelmiyordu: FREE'ye düşen hesabın autopilot'u sessizce duruyordu. */
        atlamalar.ekle(tenant.id, 'ICERIK_TASLAGI', null, taslakSonucu.skipped, {
          sessizDurus: /plan|kota/i.test(String(taslakSonucu.skipped)),
        });
      }
      // Autopilot yayın: panelde onaylanmış taslakları tenant'ın WP'sine DRAFT
      // olarak bas (WP bağlantısı varsa). İnsan son onayı WP draft'ında verir;
      // bağlantı yoksa sessizce atlanır. Asla fırlatmaz.
      await autoPublishApprovedDrafts(tenant.id);
      // SERP rank takibi (#Faz 3): VARSAYILAN KAPALI (SerpApi ücretli + AI
      // Overviews kotasını paylaşır). Yalnız SERP_RANK_WEEKLY='true' iken ölçer;
      // `otonomSerpRankTakibi` bayrağa da plana da kendisi bakar, asla fırlatmaz.
      /* ⚠️⚠️ ENV BAYRAĞI PLAN KAPISI DEĞİL (08-14 dördüncü tur ölçümü): bayrak
         açıkken bu satır FREE tenant için de izlenen sorgu başına 1 ÜCRETLİ
         SerpApi araması yapıyordu (ölçüldü: 2 sorgu = 2 GET, tavan 8; SerpApi
         free katmanı ayda 100 ve AI Overviews ile aynı kotayı paylaşıyor).
         ⚠️ PLAN KAPISI ARTIK `otonomSerpRankTakibi`NİN İÇİNDE; buradaki `if`
            yalnız gereksiz DB okumasını önlüyor, kapı DEĞİL (fonksiyon bayrağa
            kendisi de bakıyor). */
      if (env.SERP_RANK_WEEKLY === 'true') {
        await nobetAdimiCalistir(tenant, {
          adim: NOBET_ADIMLARI.SERP_RANK,
          calistir: (t) => otonomSerpRankTakibi(t.id),
          atlamalar,
        });
      }
      /* ⚠️⚠️ HAFTALIK RAPOR = 1 LLM ÇAĞRISI, KAPISIZDI (aynı ölçüm):
         `reportGenerator.js` her aktif tenant için, HER HAFTA, FREE dahil
         `generate()` çağırıyordu. Kapı ARTIK `generateWeeklyReport`in İÇİNDE
         (yeni bir çağıran atlayamasın); reddedilince rapor ÜRETİLMİYOR (şablon
         özet de yazılmıyor: FREE'de o hafta yeni ölçüm olmadığı için "bu hafta 0
         tarama yapıldı" satırı ürün değil gürültü) ve fonksiyon atlama raporu
         döndürüyor, nöbet özeti onu topluyor. */
      await nobetAdimiCalistir(tenant, {
        adim: NOBET_ADIMLARI.HAFTALIK_RAPOR,
        calistir: (t) => generateWeeklyReport(t.id),
        atlamalar,
      });
      /* Pilot/Growth: önce/sonra + hedefler + koçluk içeren haftalık e-posta.
         Asla fırlatmaz (mailer fallback + iç try/catch).
         ⚠️ PLAN KAPISI `otonomPilotEpostasi`NİN İÇİNDE: `PILOT_EMAILS_ENABLED`
            VARSAYILAN 'true', yani AI ölçümü satın almamış (SEO Paketi)
            müşteriye her hafta "AI görünürlüğünüz / önce-sonra" e-postası
            gidiyordu. Env bayrağı üretenin içinde, plan kararı sarmalayıcıda. */
      await nobetAdimiCalistir(tenant, {
        adim: NOBET_ADIMLARI.PILOT_EPOSTA,
        calistir: (t) => otonomPilotEpostasi(t.id),
        atlamalar,
      });
    }

    // Retention: zamanla sınırsız büyüyen tabloları kırp (global iş, tenant
    // döngüsü dışı). Beacon + SERP + teknik crawl (yaş) + CitationMetric (en yeni
    // N koru). runRetention her tabloyu ayrı yakalar; asla heartbeat'i bozmaz.
    try {
      // DLQ kuyruğunu dinamik import et (statik import retention/test grafiğine Redis
      // sokup CI'ı asabilir; burada worker bağlamında Redis zaten canlı). Sınırsız
      // büyüyen park kuyruğunu retention kapsar + birikim yüksekse uyarır.
      let dlqQueue = null;
      try { ({ dlqQueue } = await import('../queue/index.js')); } catch { /* kuyruk yoksa atla */ }
      const pruned = await runRetention({
        dlqQueue,
        dlqAlert: ({ remaining, cleaned }) =>
          logger.warn('[agent] DLQ park birikimi yüksek (sağlayıcı kesintisi olabilir)', { remaining, cleaned }),
      });
      logger.info('[agent] retention temizliği', pruned);
    } catch (err) {
      logger.error('[agent] retention temizliği hata', { error: err.message });
    }

    // Sızan (orphan) RESERVED rezervasyonları bırak — global backstop (lazy
    // self-heal reserveUsage'da zaten var; bu, hiç tekrar denemeyen workspace'leri kapsar).
    try {
      const released = await sweepStaleReservations();
      if (released) logger.info('[agent] sızan RESERVED rezervasyon süpürüldü', { released });
    } catch (err) {
      logger.error('[agent] rezervasyon süpürme hata', { error: err.message });
    }

    // Junk-hesap temizliği (güvenlik): doğrulanmamış + disposable + grace'ten eski hesapları
    // sil + domainlerini kara listeye ekle (tekrar kayıt engellenir). Asla heartbeat'i bozmaz.
    if (env.JUNK_ACCOUNT_CLEANUP === 'true') {
      try {
        const junk = await cleanupJunkAccounts({ olderThanDays: env.JUNK_ACCOUNT_GRACE_DAYS });
        if (junk.deleted) logger.warn('[agent] junk hesap temizliği', junk);
      } catch (err) {
        logger.error('[agent] junk hesap temizliği hata', { error: err.message });
      }
    }

    logger.info('[agent] haftalık heartbeat tamamlandı', { tenants: tenants.length });
  } catch (err) {
    logger.error('[agent] heartbeat hata', { error: err.message, stack: err.stack });
  } finally {
    await queueEvents.close().catch(() => {});
  }

  /* ⚠️ ÖZET `finally`DEN SONRA VE HATA DALINDA DA BASILIYOR: yukarıdaki catch
     nöbeti yutuyor (bilerek), yani atlamalar hata olsa da raporlanmalı. WARN
     seviyesi bilinçli: plan kararı hata değil ama "otomatik üretimin sessizce
     durduğu tenant" operatörün GÖRMESİ gereken bir şey (bu depoda tekrarlayan
     hata sınıfı). Sessiz kalmak istenirse seviye düşürülür, satır SİLİNMEZ. */
  const ozet = atlamalar.ozet();
  if (ozet.durduranTenantlar.length) {
    /* ⚠️ WARN YALNIZ "PLAN YÜZÜNDEN DURDU" SINIFI İÇİN. "Aktif taslaklar onay
       bekliyor" gibi sağlıklı atlamalar da toplanıyor ama onlar WARN değil:
       her hafta kırmızı satır basan bir log kimsenin okumadığı bir log olur. */
    logger.warn('[agent] otomatik üretim plan yüzünden durdu (pilot hesabınız bu listedeyse varsayım kırık)', {
      ...ozet,
      ornekler: atlamalar.kayitlar.filter((k) => k.sessizDurus).slice(0, 10),
    });
  } else if (ozet.toplam) {
    logger.info('[agent] atlanan otomatik üretim (beklenen hâller)', ozet);
  }
  return { tenants: tenants.length, atlanan: ozet };
}

/**
 * Günlük nöbeti çalıştırır (paketi GÜNLÜK olan workspace'ler).
 * ⚠️ Kuyruk bağımlılığı burada bağlanıyor; `dailyScanHeartbeat` Redis'i import
 *    etmiyor (testte ağsız koşabilsin diye).
 */
export async function runDailyScans() {
  /* ⚠️⚠️ SÜRESİ DOLAN TEK ÇEKİM PLANLARI BURADA DÜŞÜYOR (08-17). Abonelikte
     planın bittiğini iyzico webhook'u söylüyor; tek çekimde sağlayıcı bir daha
     aramıyor, yani bu çağrı olmadan bir kez ödeyen müşteri SÜRESİZ erişirdi.
     ⚠️ TARAMADAN ÖNCE ve HATASI YUTULMADAN çalışıyor ama taramayı da
        bloklamıyor: erişim kapatma işi taramaya bağımlı değil, tarama da
        buna. Fırlatsaydı günlük tarama hiç koşmazdı.
     ⚠️ Zaten dağıtık kilit altında (`DAILY_LOCK_KEY`), yani çok worker'da tek
        kez koşuyor; ayrıca kendi kilidine gerek yok. */
  try {
    const { dusurulen } = await suresiDolanPlanlariDusur();
    if (dusurulen) logger.info('[agent] süresi dolan tek çekim planı düşürüldü', { dusurulen });
  } catch (err) {
    logger.error('[agent] plan süre bitirici hata verdi, günlük tarama devam ediyor', { error: err && err.message });
  }
  /* ⚠️⚠️ HATIRLATMA DÜŞÜRMEDEN SONRA KOŞUYOR, BİLEREK. Sıra tersine olsaydı
     süresi o gün dolan müşteriye önce "süren doldu" e-postası gider, plan ise
     birkaç milisaniye sonra düşerdi; kullanıcı e-postayı okuyup panele
     baktığında hâlâ eski planı görüyor olabilirdi. Şimdi mesaj her zaman
     panelin gerçek durumunu anlatıyor.
     ⚠️ Banka kartında otomatik yenileme YOK (kart yinelenen çekim için
        saklanamıyor), yani bu çağrı olmadan müşteri süre bitimini hiç
        öğrenmiyor: plan sessizce FREE'ye düşüyordu. */
  try {
    const { gonderilen } = await yenilemeHatirlatmalariniGonder();
    if (gonderilen) logger.info('[agent] tek çekim yenileme hatırlatması gönderildi', { gonderilen });
  } catch (err) {
    logger.error('[agent] yenileme hatırlatıcı hata verdi, günlük tarama devam ediyor', { error: err && err.message });
  }
  /* ⚠️⚠️ AYLIK KREDİ YENİLEMESİ (2026-10-02). Abonelikte ayın parası iyzico
     tarafında çekiliyor ama KREDİ bizim tarafımızda duruyor: bu çağrı olmadan
     ödeyen müşteri ikinci ayında kredisiz kalırdı.
     ⚠️ PLAN DÜŞÜRÜCÜDEN SONRA, BİLEREK: sıra tersine olsaydı o gün süresi
        dolan müşteriye önce bir aylık kredi yazılır, hemen ardından planı
        FREE'ye düşerdi; yani ödemediği bir dönemin kredisi cüzdanında kalırdı.
     ⚠️ Yenileyici ücretsiz kademeyi HİÇ görmüyor (`krediYenilemeAt` boş);
        gerekçesi `krediYenileme.js` başında.
     ⚠️ Hatası YUTULUYOR ama loglanıyor: kredi yüklemesi patlasa bile günlük
        tarama koşmalı, aynı duruş kardeş çağrılarda da yazılı. */
  try {
    const { yuklenen } = await aylikKredileriYenile();
    if (yuklenen) logger.info('[agent] aylık kredi yüklendi', { yuklenen });
  } catch (err) {
    logger.error('[agent] kredi yenileyici hata verdi, günlük tarama devam ediyor', { error: err && err.message });
  }
  /* ⚠️⚠️ KREDİ AZALDI UYARISI, YENİLEMEDEN SONRA. Sıra ters olsaydı dönemi
     gelen müşteriye önce "krediniz bitti" e-postası gider, kredi birkaç
     milisaniye sonra yüklenirdi; kardeş çağrılarda (plan düşürme ->
     hatırlatma) aynı kural yazılı.
     ⚠️ Kredi bitince işler sessizce duruyordu: müşteri sebebini ancak panele
        girip bakarsa anlıyordu. Bu çağrı o sessizliği kapatıyor. */
  try {
    const { uyarilan } = await krediUyarilariniGonder();
    if (uyarilan) logger.info('[agent] kredi uyarısı gönderildi', { uyarilan });
  } catch (err) {
    logger.error('[agent] kredi uyarıcı hata verdi, günlük tarama devam ediyor', { error: err && err.message });
  }
  return runDailyScanHeartbeat({ enqueueScan: enqueueCitationScan });
}

/**
 * Nöbet turunu KENDİ izlem bağlamında koşturur.
 *
 * ⚠️⚠️ NEDEN GEREKLİ (2026-08-22 denetim bulgusu). `izlemIle` depoda yalnız iki
 *    yerde kullanılıyordu: HTTP kapısı ve worker. Nöbet/cron yolu bağlam
 *    AÇMIYORDU, yani `createTracker` izleyiciye `izlemId: null` yazıyor ve
 *    worker kendine YENİ bir kimlik üretiyordu. Sonuç: `teshis.js`in panelde
 *    gösterdiği satırdaki kimlik ile logdaki kimlik FARKLI oluyordu ve
 *    "panelde gör, kimliği loga taşı" köprüsü tam da hacmin çoğunu üreten
 *    yolda (haftalık tur, günlük nöbet) hiç kurulmuyordu.
 * ⚠️ Kimlik TUR BAŞINA üretiliyor, iş başına değil: bir turda kuyruğa giren
 *    bütün işler aynı kimliği taşısın ki "bu haftalık turda ne oldu" tek
 *    grep'le çıksın.
 */
function nobetTuru(ad, fn) {
  return izlemIle({ izlemId: izlemKimligiUret(), kaynak: 'cron', is: ad }, fn);
}

/** Cron'ları kaydeder (worker sürecinde çağrılır). */
/**
 * HOŞ GELDİN MEKTUBU NÖBETİ: kayıttan bir saat sonra.
 *
 * ⚠️⚠️ AYRI FONKSİYON ve `startScheduler`in EN BAŞINDA çağrılıyor (09-16
 *    denetimi): haftalık cron ifadesi geçersizse `startScheduler` erken dönüyor;
 *    nöbet onun içinde kalsaydı yeni kullanıcılara mektup sessizce hiç gitmezdi.
 * ⚠️ Kilit şart: worker birden fazla kopya koşarsa iki kopya aynı listeyi
 *    gezerdi. Sahiplenme ikinci gönderimi zaten engelliyor ama boşuna sorgu ve
 *    log üretirdi.
 * ⚠️ `HOSGELDIN_EPOSTASI=false` otomatik gönderimi kapatır (acil durdurma);
 *    toplu betik bundan etkilenmez, onu operatör elle çalıştırıyor.
 * ⚠️ İkinci çağrı yeni görev KURMUYOR: aynı süreçte iki cron her turu iki kez
 *    başlatırdı.
 */
export function startHosgeldinNobeti() {
  if (hosgeldinTask) return hosgeldinTask;
  if (env.HOSGELDIN_EPOSTASI === 'false') {
    logger.info('[agent] hoş geldin mektubu nöbeti KAPALI (HOSGELDIN_EPOSTASI=false)');
    return null;
  }
  hosgeldinTask = cron.schedule(
    HOSGELDIN_CRON,
    () => {
      nobetTuru('hosgeldin-mektubu', () => withLock(HOSGELDIN_LOCK_KEY, { ttlMs: HOSGELDIN_LOCK_TTL_MS }, async () => {
        const { gonderilen, basarisiz, durduruldu } = await hosgeldinSupur();
        if (gonderilen || basarisiz || durduruldu) {
          logger.info('[agent] hoş geldin mektubu turu', { gonderilen, basarisiz, durduruldu });
        }
      }))
        .catch((err) => logger.error('[agent] hoş geldin mektubu nöbeti hata verdi', { error: err.message }));
    },
    { timezone: TZ }
  );
  logger.info(`[agent] hoş geldin mektubu nöbeti kuruldu (cron="${HOSGELDIN_CRON}")`);
  return hosgeldinTask;
}

export function startScheduler() {
  startHosgeldinNobeti();
  if (!cron.validate(WEEKLY_CRON)) {
    logger.error('[agent] geçersiz cron ifadesi, zamanlayıcı başlatılmadı', { WEEKLY_CRON });
    return null;
  }
  const task = cron.schedule(
    WEEKLY_CRON,
    () => {
      // Dağıtık kilit: aynı anda tetiklenen tüm worker'lardan yalnız biri çalışır.
      nobetTuru('haftalik-nobet', () => withLock(HEARTBEAT_LOCK_KEY, { ttlMs: HEARTBEAT_LOCK_TTL_MS }, runWeeklyHeartbeat))
        .then(({ acquired }) => {
          if (!acquired) {
            logger.info('[agent] haftalık heartbeat başka bir worker tarafından yürütülüyor; bu instans atladı');
          }
        })
        .catch((err) => logger.error('[agent] cron çalıştırma hata', { error: err.message }));
    },
    { timezone: TZ }
  );
  logger.info(`[agent] zamanlayıcı kuruldu (cron="${WEEKLY_CRON}" tz=${TZ})`);

  /* Günlük nöbet: geçersiz ifade HAFTALIĞI DÜŞÜRMEZ (ayrı doğrulama + null dönüş).
     Kurumsal paketin sattığı "günlük otomatik tarama" bu cron'la karşılanıyor. */
  if (!cron.validate(DAILY_CRON)) {
    logger.error('[agent] geçersiz günlük cron ifadesi, günlük tarama kurulmadı', { DAILY_CRON });
  } else {
    dailyScanTask = cron.schedule(
      DAILY_CRON,
      () => {
        nobetTuru('gunluk-tarama', () => withLock(DAILY_LOCK_KEY, { ttlMs: DAILY_LOCK_TTL_MS }, runDailyScans))
          .then(({ acquired }) => {
            if (!acquired) {
              logger.info('[agent] günlük tarama başka bir worker tarafından yürütülüyor; bu instans atladı');
            }
          })
          .catch((err) => logger.error('[agent] günlük cron çalıştırma hata', { error: err.message }));
      },
      { timezone: TZ }
    );
    logger.info(`[agent] günlük tarama zamanlayıcısı kuruldu (cron="${DAILY_CRON}" tz=${TZ})`);
  }

  /* Studio nöbeti: geçersiz ifade diğer ikisini DÜŞÜRMEZ (ayrı doğrulama). */
  if (!cron.validate(STUDIO_CRON)) {
    logger.error('[agent] geçersiz studio cron ifadesi, studio nöbeti kurulmadı', { STUDIO_CRON });
  } else {
    studioTask = cron.schedule(
      STUDIO_CRON,
      () => {
        nobetTuru('studio-nobeti', () => withLock(STUDIO_LOCK_KEY, { ttlMs: STUDIO_LOCK_TTL_MS }, runStudioHeartbeat))
          .then(({ acquired }) => {
            if (!acquired) {
              logger.info('[agent] studio nöbeti başka bir worker tarafından yürütülüyor; bu instans atladı');
            }
          })
          .catch((err) => logger.error('[agent] studio cron çalıştırma hata', { error: err.message }));
      },
      { timezone: TZ }
    );
    logger.info(`[agent] studio nöbeti kuruldu (cron="${STUDIO_CRON}" tz=${TZ})`);
  }

  /* Dönüş HAFTALIK görev olarak kalıyor (mevcut sözleşme, worker.js dönüşü
     kullanmıyor). Günlük görev modül kapsamında; durdurmak/denetlemek gerekirse
     `getDailyScanTask()`. node-cron nesnesine alan İLİŞTİRMİYORUZ: ileride donmuş
     bir nesne dönerse ESM strict modda atama fırlatır ve zamanlayıcı hiç kurulmaz. */
  return task;
}

/** Kurulmuş günlük cron görevi (yoksa null). Operasyon/test görünürlüğü için. */
export function getDailyScanTask() {
  return dailyScanTask;
}

/** Kurulmuş studio nöbeti (yoksa null). */
export function getStudioTask() {
  return studioTask;
}

/** Kurulmuş hoş geldin mektubu nöbeti (kapalıysa null). */
export function getHosgeldinTask() {
  return hosgeldinTask;
}

export default {
  startScheduler,
  runWeeklyHeartbeat,
  runDailyScans,
  getDailyScanTask,
  getStudioTask,
  haftalikOlcumuKuyrugaAl,
};
