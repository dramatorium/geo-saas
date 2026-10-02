/**
 * Subscription plan usage accounting.
 *
 * Expensive jobs reserve one unit before enqueue, consume it on success, and
 * release it on failure. FREE has one lifetime manual scan; paid plans reset
 * their manual scan allowance monthly.
 *
 * ⚠️⚠️ DÖRDÜNCÜ DURUM VAR: "ürün çıktı ama tüketim yazılamadı" (08-14 ölçümü).
 *    Tüketim üretimden SONRA koşuyor ve fırlatabiliyor; çağıranlar hatayı
 *    yutuyor (fırlatmak BullMQ `attempts:5` ile aynı LLM'i yeniden yakardı).
 *    Bu durum artık rezervasyonda damgalı (`consumeFailedAt`) ve borç taraması
 *    (`settlePendingConsumptions`) onu RELEASED değil CONSUMED yapıyor.
 *    Yön: üretim tamamlandıysa müşteri ürününü ALIR, kaybedilmemesi gereken şey
 *    MUHASEBE. Tersi ("para alındı ürün yok") daha kötü olurdu; bu yüzden
 *    kapatılamayan borç 72 saat sonra müşteri lehine bırakılıyor.
 */

import prisma from '../db/prisma.js';
import logger from '../logger.js';
import { getPlanLimits, TASLAK_URETIM_BASINA_TAVAN } from '../../config/plans.js';
import { krediFiyati, krediIslemAdi } from '../../config/krediler.js';
import { getWorkspacePlanAccess } from './planLimits.js';
import { krediDus, krediIade, krediDurumu } from './krediCuzdani.js';

/* ⚠️ `UsageReservation.operation` / `UsageEvent.operation` şemada String (enum
   DEĞİL) → yeni bir işlem türü eklemek migration GEREKTİRMEZ. Türü buradan
   silersen eski satırlar öksüz kalır; ekleme serbest, silme değil. */
export const USAGE_OPERATIONS = Object.freeze({
  ONBOARDING: 'ONBOARDING',
  MANUAL_SCAN: 'MANUAL_SCAN',
  COMPARISON: 'COMPARISON',
  SCHEDULED_SCAN: 'SCHEDULED_SCAN',
  // İçerik taslağı ÜRETİMİ (LLM parası). Manuel taramayla AYNI kova DEĞİL:
  // müşterinin satın aldığı tarama hakkını taslak üretimi yemesin.
  // ⚠️ Birim ÜRETİM ÇAĞRISI, taslak değil: bir çağrı `TASLAK_URETIM_BASINA_TAVAN`
  //    kadar taslak yaratır ve para da çağrı başına yanar (1 site çıkarımı + 1 LLM).
  CONTENT_DRAFT: 'CONTENT_DRAFT',
  /* Boost/varlık ÜRETİM KOŞUSU (asset-generation-queue işi). Ölçülen maliyet:
     koşu başına 1 LLM çağrısı (llms.txt) + 9 sayfa çekimi, varyasyonlu re-boost'ta
     2 LLM. AYRI KOVA olmasının nedeni taslakla aynı: müşteri "içerik taslağı"
     hakkını haftalık otomatik Boost'a yedirmesin, faturalandırma ekranında iki
     harcama ayrı okunsun. Tarama kovalarıyla da karışmaz; Boost bir ÖLÇÜM değil,
     ÜRETİM. Kotasız kaynak: ONBOARDING (site slotuyla ölçülüyor). */
  BOOST_RUN: 'BOOST_RUN',
});

const MANUAL_OPERATIONS = [USAGE_OPERATIONS.MANUAL_SCAN, USAGE_OPERATIONS.COMPARISON];

// Bir rezervasyon bu kadar saatten uzun RESERVED kaldıysa orphan (sızmış) kabul
// edilir: işler dakikalar sürer, BullMQ retry+DLQ normal hataları kapatır. Süre
// dolan RESERVED, worker job'u consume/release'siz kaybettiğinde kotayı kalıcı
// yememesi için RELEASED'e çekilir.
const STALE_RESERVATION_HOURS = 6;

/* Damgalı (tüketimi patlamış) bir rezervasyon bu kadar saat boyunca hâlâ
   kapatılamadıysa VAZGEÇİLİR ve müşteri lehine bırakılır.
   ⚠️ NEDEN VALF VAR: damgalı satır toplu bırakma sorgusundan çıkarıldı, yani
      kapatılamayan bir borç sonsuza dek RESERVED kalıp müşterinin kotasından bir
      birim yerdi. "Para alındı ürün yok" yönü, "ürün verildi para alınmadı"
      yönünden daha kötü; 72 saat sonra hata bizim tarafımızdadır. */
const SETTLE_GIVEUP_HOURS = 72;

/* Tek turda kapatılacak en fazla borç.
   ⚠️ İKİ AYRI SINIR: tembel iyileşme HER `reserveUsage` çağrısında koşuyor, yani
      SICAK YOL; her borç ayrı bir Serializable işlem demek ve sınırsız döngü
      isteği bekletirdi. Tek workspace'te 25'ten fazla açık borç zaten patolojik
      (aylık en yüksek kota 300); kalanı haftalık backstop toplar. */
const SETTLE_BATCH = 100;
const SETTLE_HOT_LIMIT = 25;

/* ⚠️⚠️ SICAK YOL GERİ ÇEKİLMESİ (08-15 denetim bulgusu: "borç kapatma sıcak
   yolda, geri çekilme yok").
   ÖLÇÜLEBİLİR AMPLİFİKASYON: `reserveUsage` her çağrıda borç taramasını koşuyor.
   Sağlıklı durumda maliyeti rezervasyon başına BİR `findMany`. Bozuk durumda
   `SETTLE_HOT_LIMIT` (25) borç × `serializable()`ın 3 denemesi = rezervasyon
   başına 75'e kadar Serializable işlem. Bu borçların TİPİK SEBEBİ zaten P2034
   çakışması, yani DB sıkışıkken sistem kendi üstüne yük biniyordu; üst sınır
   vardı ama geri çekilme yoktu.
   TETİK "İLERLEME YOK": tarama bekleyen borç BULDU ama hiçbirini kapatamadı
   (settled=0 ve giveUp=0), ya da listeleme fırlattı. Bir tanesi bile kapandıysa
   geri çekilme YOK; sistem ilerlerken frene basmanın anlamı yok.
   ⚠️ KOTA DOĞRULUĞU BOZULMUYOR (asıl soru buydu): kapatılamayan borç RESERVED
      kalıyor ve RESERVED satırlar `usageCount` içinde kotayı ZATEN tutuyor;
      6 saatlik toplu bırakma da damgalı satırları dışlıyor. Yani geri çekilme
      "bedava üretim" açmıyor, yalnız `UsageEvent` yazımını 60 saniye erteliyor.
      72 saatlik vazgeçme valfi de saat bazlı, bu gecikmeden etkilenmiyor.
   ⚠️ HAFTALIK BACKSTOP (workspaceId YOK) ASLA ATLANMIYOR: geri çekilme yalnız
      istek yolundaki tembel iyileşme için. Aksi hâlde kalıcı bir arıza borçları
      süresiz asılı bırakırdı.
   ⚠️ SÜREÇ-İÇİ: bu bir YÜK valfi, doğruluk kapısı değil; her instance kendi
      adına geri çekilir, dağıtık kilide gerek yok. Aynı tercih
      `controllers/insightsController.js` öneri önbelleğinde de yazılı (Redis'i
      import etmek bu modülü test grafiğinde ioredis'e bağlardı). */
const SETTLE_COOLDOWN_MS = 60 * 1000;
const SETTLE_COOLDOWN_MAX = 500;
const settleGeriCekilme = new Map(); // workspaceId -> ne zamana kadar (ms)

function geriCekilmedeMi(workspaceId, now) {
  const sonu = settleGeriCekilme.get(workspaceId);
  if (sonu === undefined) return false;
  if (sonu <= now) { settleGeriCekilme.delete(workspaceId); return false; }
  return true;
}

/** Geri çekilmeyi kurar; süresi geçenleri atar, tavanı aşarsa en eskiyi düşürür. */
function geriCekil(workspaceId, now) {
  for (const [anahtar, sonu] of settleGeriCekilme) {
    if (sonu <= now) settleGeriCekilme.delete(anahtar);
  }
  while (settleGeriCekilme.size >= SETTLE_COOLDOWN_MAX) {
    const ilk = settleGeriCekilme.keys().next();
    if (ilk.done) break;
    settleGeriCekilme.delete(ilk.value);
  }
  settleGeriCekilme.set(workspaceId, now + SETTLE_COOLDOWN_MS);
}

/** Testler için: süreç-içi geri çekilme durumunu sıfırlar (dosyalar arası sızardı). */
export function __settleGeriCekilmeSifirla() {
  settleGeriCekilme.clear();
}

function monthKey(date = new Date()) {
  return date.toISOString().slice(0, 7);
}

/**
 * Dönem anahtarını LİMİTLERDEN türetir (kademe + paket övergüsü sonrası).
 * ⚠️ Rezervasyon ve sayım AYNI limit nesnesinden türemek zorunda: biri kademeye
 *    diğeri etkin limite bakarsa `lifetime` ile `YYYY-MM` karışır ve kota ya
 *    sonsuz olur ya hiç açılmaz.
 */
function periodKeyFromLimits(limits, operation, date = new Date()) {
  if (operation === USAGE_OPERATIONS.ONBOARDING) return 'sites';
  if (MANUAL_OPERATIONS.includes(operation) && limits.manualScanPeriod === 'LIFETIME') {
    return 'lifetime';
  }
  return monthKey(date);
}

/** Kademe-bazlı dönem anahtarı (dışarıya açık, geriye dönük uyumlu imza). */
export function usagePeriodKey(plan, operation, date = new Date()) {
  return periodKeyFromLimits(getPlanLimits(plan), operation, date);
}

function cleanReason(reason) {
  const value = typeof reason === 'string' ? reason.trim() : '';
  return value.slice(0, 300) || 'usage-reservation';
}

function publicReservation(reservation) {
  if (!reservation) return null;
  return {
    id: reservation.id,
    workspaceId: reservation.workspaceId,
    tenantId: reservation.tenantId,
    jobTrackerId: reservation.jobTrackerId,
    queueJobId: reservation.queueJobId,
    operation: reservation.operation,
    periodKey: reservation.periodKey,
    amount: reservation.amount,
    reason: reservation.reason,
    status: reservation.status,
    createdAt: reservation.createdAt,
    consumedAt: reservation.consumedAt,
    releasedAt: reservation.releasedAt,
    releaseReason: reservation.releaseReason,
  };
}

/* Kota SAYI olmak zorunda; sayı değilse 0 (fail-closed).
   ⚠️ NEDEN (08-14 kapanış denetimi): eski `limits.boostRuns || 0` boolean'ı AYNEN
      geçiriyordu. `PLAN_LIMITS`te tek harflik bir yazım hatası (`boostRuns: true`)
      `used + 1 > true` karşılaştırmasını üretir; JS'te `1 > true` false, `2 > true`
      true, yani aylık kota SESSİZCE 1'e düşer ve bunu ancak müşteri "Boost neden
      bir kez çalıştı" diye sorunca fark ederiz. Paket övergüsü tarafı artık
      açılışta fırlatıyor (`config/plans.js` → `kisitlayiciBirlesim`); bu, kademe
      tablosunun kendisinde aynı hata olursa diye ikinci kapı. Yönü fail-closed
      seçtim: 402 "kotanız dolu" gürültülü ve hemen bildirilir, sessizce 1'e düşen
      kota günlerce görünmez. */
function sayisalKota(deger) {
  return typeof deger === 'number' && Number.isFinite(deger) && deger > 0 ? deger : 0;
}

/* ——— KOTA SORUSU 2026-10-02'DE İKİYE AYRILDI ———
 *
 * ⚠️⚠️ ESKİDEN HER İŞİN KENDİ AYLIK KOVASI VARDI (`manualScans`,
 *    `contentDrafts`, `boostRuns`) ve bu fonksiyon hepsini buradan
 *    cevaplıyordu. Kredi sistemine geçişte o üç kova KALKTI: artık o işlerin
 *    kapısı KREDİ BAKİYESİ (`services/billing/krediCuzdani.js`), fiyatları
 *    `config/krediler.js`.
 *
 * ⚠️⚠️ İKİ ŞEY KREDİYE ÇEVRİLMEDİ, BİLEREK:
 *      · SİTE SAYISI (`sites`): kaç site kurabileceğin bir PAKET hakkı, bir
 *        tüketim değil. Krediye çevirmek, kredisi olan ücretsiz hesabın
 *        sınırsız site açması demekti.
 *      · OTOMATİK TARAMA BAYRAĞI (`scheduledScans`): nöbetin bu pakette
 *        dönüp dönmediği evet/hayır sorusu. Kredi "kaç tane" sorusunu
 *        cevaplıyor, "hiç var mı" sorusunu değil.
 *
 * ⚠️ Kredi kapısı olan işler için burası `Number.MAX_SAFE_INTEGER` döndürüyor,
 *    yani sayım kapıyı TUTMUYOR. Sayım yine de koşuyor çünkü `usageEvent`
 *    kayıtları panelin "bu ay ne yaptın" dökümünü besliyor; onları kapatmak
 *    kullanım geçmişini kör ederdi.
 */
function operationQuota(limits, operation) {
  if (operation === USAGE_OPERATIONS.ONBOARDING) return sayisalKota(limits.sites);
  if (operation === USAGE_OPERATIONS.SCHEDULED_SCAN) {
    return limits.scheduledScans === true ? Number.MAX_SAFE_INTEGER : 0;
  }
  /* ——— ÖLÇÜM / KARŞILAŞTIRMA / İÇERİK / İYİLEŞTİRME: KAPI KREDİDE ———
     ⚠️⚠️ AMA "SIFIR" HÂLÂ ANLAMLI VE BU AYRIMI SİLME. Kota sayısı 0 ise o iş
        bu pakette HİÇ YOK (ücretsiz kademede `contentDrafts: 0`,
        `boostRuns: 0`); kredi ne kadar olursa olsun açılmamalı. İlk denemede
        burası koşulsuz `Number.MAX_SAFE_INTEGER` dönüyordu ve ölçüldü: kredisi
        olan ücretsiz hesap içerik taslağı üretebiliyordu, yani ücretli bir
        özellik sessizce açılmıştı.
     ⚠️ İKİ CEVAP İKİ AYRI CÜMLE: 0 -> "bu paket içermiyor" (kapsam dili),
        yetersiz kredi -> "krediniz yetmiyor". Birini ötekinin yerine yazmak
        bu depoda bir kez düzeltilmiş bir kusur ("hiç olmayan hak 'doldu' diye
        anlatılmamalı", `test/seo-paketi-olcum.test.js`).
     ⚠️ POZİTİF SAYI ARTIK TAVAN DEĞİL: 30 ile 300 arasındaki fark krediyle
        anlatılıyor, sayının kendisi yalnız "var mı yok mu" sorusunu
        cevaplıyor. Buraya yeniden gerçek bir tavan koyarsan iki kapı olur ve
        müşteri kredisi dururken "hakkınız doldu" cevabı alır. */
  if (MANUAL_OPERATIONS.includes(operation)) {
    return sayisalKota(limits.manualScans) > 0 ? Number.MAX_SAFE_INTEGER : 0;
  }
  if (operation === USAGE_OPERATIONS.CONTENT_DRAFT) {
    return sayisalKota(limits.contentDrafts) > 0 ? Number.MAX_SAFE_INTEGER : 0;
  }
  if (operation === USAGE_OPERATIONS.BOOST_RUN) {
    return sayisalKota(limits.boostRuns) > 0 ? Number.MAX_SAFE_INTEGER : 0;
  }
  return 0;
}

/**
 * ONBOARDING (site slotu) bu planda ÖMÜR BOYU mu sayılıyor?
 *
 * ⚠️⚠️ YALNIZ FREE. Kademe adı sabit yazılıyor çünkü soru bir limit değil bir ÜRÜN
 *    kararı: `config/plans.js` FREE'yi "ömür boyu 1 kurulum" diye satıyor
 *    (rakip baseline taramasının yorumunda birebir şöyle yazıyor: "FREE'de bu
 *    ömür boyu bir kez olur"), ücretli paketler ise EŞZAMANLI site tavanı satıyor.
 * ⚠️⚠️ ÜCRETLİ PAKETLER BİLEREK KAPSAM DIŞI: ömür boyu sayaç orada müşteriyi
 *    KİLİTLERDİ. AGENCY 25 site demek; bir ajans bir yıl içinde müşteri girip
 *    çıktıkça 25'ten fazla kurulum yapar ve max() kuralı 26. kurulumda kapıyı
 *    kapatırdı. Meşru site silip yeniden ekleme ücretli pakette normal kullanım,
 *    FREE'de ise ödemeden sınırsız sağlayıcı çağrısı üretmenin yolu.
 * ⚠️ KADEME YÜKSELİNCE KİLİT AÇILIYOR: FREE'de biriken ömür boyu sayaç PRO'ya
 *    geçince hiç okunmuyor, yani "önce dene sonra al" yolu kapanmıyor.
 * ⚠️ TERS YÖN (ücretliden FREE'ye düşen ve TÜM sitelerini silen müşteri) FREE
 *    slotunu geri alamaz; nadir ve bilinçli. Reddin log satırı kırılımı
 *    (`canli`/`omurBoyu`) yazıyor ki destek bunu tahminle değil ölçerek görsün.
 * ⚠️ Plan bilinmiyorsa FREE sayılıyor (fail-closed), `sayisalKota` ile aynı duruş.
 */
function onboardingOmurBoyuMu(plan) {
  return String(plan || 'FREE').toUpperCase() === 'FREE';
}

/**
 * Site slotu kullanımı: canlı tenant, ömür boyu kurulum ve bekleyen rezervasyon.
 *
 * ⚠️⚠️ NEDEN ÖMÜR BOYU BİLEŞEN VAR (08-28 denetim bulgusu, ölçülmüş sağlayıcı
 *    maliyeti). Sayım YALNIZ canlı tenant + RESERVED idi; site silme ise SERT
 *    silme (`deleteTenant`). Yani FREE hesap "site ekle -> sil -> tekrar ekle"
 *    döngüsüyle kurulum slotunu SINIRSIZ kez açabiliyordu. Her tur kurulumun
 *    kendi maliyetini yakıyor: rakip başına baseline atıf taraması (5 sorgu ×
 *    3 tekrar × etkin motor ≈ 40 sağlayıcı çağrısı) + yorum/sameAs/SSS için
 *    birkaç LLM çağrısı. Rakip baseline taraması HİÇBİR rezervasyon taşımıyor,
 *    yani o taraf ölçüm kovasıyla da frenlenmiyordu; tek fren site slotuydu ve
 *    slot geri dönüştürülebiliyordu.
 * ⚠️ `UsageEvent` satırı KALICI marker: `operation:'ONBOARDING'` + `periodKey:'sites'`
 *    retention'da bilerek silinmiyor (`services/maintenance/retention.js` →
 *    `PERMANENT_PERIOD_KEYS`). Sayacın taşıyıcısı bu.
 * ⚠️ BÜYÜĞÜ ALINIYOR (toplam DEĞİL): tüketilmiş her kurulumun bir de canlı
 *    tenant'ı var; toplasaydık normal kullanan müşteri kendi sitesi yüzünden iki
 *    kez sayılır ve kapı ilk kurulumdan sonra kapanırdı.
 * ⚠️ RESERVED AYRICA EKLENİYOR: uçuşta olan kurulumun ne canlı tenant'ı ne de
 *    olayı var; eşzamanlı iki kurulum isteğinin ikisinin birden geçmesini
 *    engelleyen tek şey bu.
 * ⚠️ BAŞARISIZ KURULUM SLOTU YAKMIYOR: olay yalnız iş başarıyla bitince
 *    (`consumeUsageReservation`) yazılıyor, yarıda kalan rezervasyon RELEASED
 *    oluyor. Yani "sitem eklenmedi ama hakkım gitti" hâli oluşmuyor.
 */
async function onboardingKullanimi(tx, { workspaceId, operation, periodKey, plan }) {
  const omurBoyuSayilir = onboardingOmurBoyuMu(plan);
  const [canli, rezerve, omurBoyu] = await Promise.all([
    tx.tenant.count({ where: { workspaceId, isActive: true } }),
    tx.usageReservation.count({
      where: { workspaceId, operation, periodKey, status: 'RESERVED' },
    }),
    omurBoyuSayilir
      ? tx.usageEvent.count({ where: { workspaceId, operation, periodKey } })
      : Promise.resolve(0),
  ]);
  return {
    kullanilan: Math.max(canli, omurBoyu) + rezerve,
    kirilim: { canli, omurBoyu, rezerve, omurBoyuSayilir },
  };
}

/**
 * Kullanılan hak + kırılımı.
 * ⚠️ Kırılım DÖNÜŞ DEĞERİNDE, ikinci bir sayım turu açmamak için: reddi loglayan
 *    satır "neden dolu" sorusunu ek sorgu atmadan cevaplayabilsin.
 * @returns {Promise<{kullanilan:number, kirilim:object}>}
 */
async function usageCount(tx, { workspaceId, operation, periodKey, plan = null }) {
  if (operation === USAGE_OPERATIONS.ONBOARDING) {
    return onboardingKullanimi(tx, { workspaceId, operation, periodKey, plan });
  }

  const operations = MANUAL_OPERATIONS.includes(operation) ? MANUAL_OPERATIONS : [operation];
  const [consumed, reserved] = await Promise.all([
    tx.usageEvent.count({ where: { workspaceId, operation: { in: operations }, periodKey } }),
    tx.usageReservation.count({
      where: { workspaceId, operation: { in: operations }, periodKey, status: 'RESERVED' },
    }),
  ]);
  return { kullanilan: consumed + reserved, kirilim: { tuketilen: consumed, rezerve: reserved } };
}

async function serializable(fn) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await prisma.$transaction(fn, { isolationLevel: 'Serializable' });
    } catch (err) {
      if (err?.code !== 'P2034' || attempt === 2) throw err;
    }
  }
  return null;
}

export async function reserveUsage({
  workspaceId,
  operation,
  reason,
  tenantId = null,
  amount = 1,
} = {}) {
  if (!workspaceId || !Object.values(USAGE_OPERATIONS).includes(operation) || amount !== 1) return null;
  /* ⚠️⚠️ `amount` HÂLÂ 1 OLMAK ZORUNDA ve bu kredi sisteminden SONRA da geçerli.
     Rezervasyonun birimi İŞ, kredi değil: bir çağrı bir iş rezerve ediyor.
     Kredi fiyatı ayrı hesaplanıp `UsageReservation.amount` alanına yazılıyor
     (aşağıda `krediTutari`). İkisini karıştırıp buraya kredi geçirmek, kota
     sayımını (`usageCount`) "kaç iş" yerine "kaç kredi" sayar hâle getirirdi
     ve panelin kullanım dökümü anlamını kaybederdi. */

  /* Lazy self-heal: bu workspace'in sızmış (orphan) RESERVED rezervasyonlarını önce
     bırak → kota yanlış "dolu" görünmesin. Best-effort; rezervasyonu bloklamaz.
     ⚠️ AYNI ÇAĞRI BEKLEYEN MUHASEBE BORCUNU DA KAPATIYOR ve SAYIMDAN ÖNCE
        koşması ŞART: kapatılmamış borç sayılmazsa, tüketimi patlayan her koşu
        kotayı hiç düşürmeden yenisini açar (ölçüm: 5 ardışık olay = 5 bedava
        üretim, üst sınır yok). Sıra bozulursa o delik geri gelir. */
  await sweepStaleReservations({ workspaceId }).catch((err) =>
    logger.warn('[usage] stale rezervasyon süpürme atlandı', { workspaceId, error: err.message }));

  return serializable(async (tx) => {
    // ETKİN limitler (kademe + satın alınan paketin övergüsü) ve okuma İŞLEMİN
    // İÇİNDE: plan/paket istek sırasında değişirse kota eski değerle açılmasın.
    const access = await getWorkspacePlanAccess(workspaceId, { db: tx });
    if (!access) return null;

    const limits = access.limits;
    const quota = operationQuota(limits, operation);
    const periodKey = periodKeyFromLimits(limits, operation);
    /* ⚠️ `plan` GEÇİLMEK ZORUNDA: ONBOARDING sayımı kademeye göre ömür boyu
       bileşen ekliyor (bkz. `onboardingOmurBoyuMu`). Geçilmezse FREE sayılır,
       yani fail-closed. */
    const { kullanilan: used, kirilim } = await usageCount(tx, {
      workspaceId, operation, periodKey, plan: access.plan,
    });
    if (used + amount > quota) {
      /* ⚠️ KIRILIM DA YAZILIYOR: "site slotu neden kapalı" sorusunun cevabı canlı
         site sayısı mı yoksa ömür boyu sayaç mı, destek tarafında ilk sorulan şey
         bu (silinmiş site listede görünmüyor, müşteri "hiç sitem yok" diyor). */
      logger.warn('[usage] plan limiti dolu', {
        workspaceId, plan: access.plan, packageId: access.packageId, operation, used, quota, ...kirilim,
      });
      return null;
    }

    /* ——— KREDİ DÜŞÜMÜ (2026-10-02) ———
       ⚠️⚠️ SIRA ANLAMLI: önce paket kapısı (yukarıdaki sayım), sonra kredi.
          Ters sırada, paketi bu işe hiç izin vermeyen müşterinin kredisi
          düşer ve iş yine reddedilirdi.
       ⚠️⚠️ KREDİ REZERVE ANINDA DÜŞÜYOR, iş bitince değil. Gerekçe: iş kuyruğa
          giriyor ve dakikalar sürüyor; arada açılan ikinci iş aynı krediyi
          harcayabilirdi. Düşen kredi iş düşerse `releaseUsageReservation`
          üzerinden GERİ VERİLİYOR (`krediIade`, çift iade korumalı).
       ⚠️ FİYATI OLMAYAN İŞ REDDEDİLİYOR (bedava koşmuyor): `krediFiyati` null
          dönerse katalogda o iş tanımsız demektir ve bu depoda "kapısız uç"
          sınıfı dört kez ısırdı. */
    const krediTutari = krediFiyati(operation);
    if (krediTutari === null) {
      logger.error('[usage] iş türünün kredi fiyatı yok, rezervasyon reddedildi', {
        workspaceId, operation,
      });
      return null;
    }
    /* ⚠️ FİYATI 0 OLAN İŞ (kurulum slotu) KREDİYE HİÇ DOKUNMUYOR ve deftere
       satır YAZMIYOR: sıfırlık bir hareket defteri şişirir ve "kredim nereye
       gitti" dökümünü okunmaz kılar. Gerekçesi `config/krediler.js`te. */
    const kredi = krediTutari === 0 ? { bakiye: null, hareketId: null } : await krediDus({
      workspaceId,
      miktar: krediTutari,
      operation,
      tenantId,
      aciklama: `${krediIslemAdi(operation)} (${cleanReason(reason)})`,
      db: tx,
    });
    if (!kredi) {
      logger.warn('[usage] kredi yetmedi', {
        workspaceId, plan: access.plan, packageId: access.packageId, operation, krediTutari,
      });
      return null;
    }

    const reservation = await tx.usageReservation.create({
      data: {
        workspaceId,
        tenantId,
        operation,
        periodKey,
        /* ⚠️ BU ALAN ARTIK KREDİ TUTARI, iş sayısı değil. Sayımlar `count()`
           kullanıyor (satır sayar), `sum(amount)` değil; ikisi karışırsa kota
           dökümü kredi sayar. `test/kredi-rezervasyonu.test.js` bunu kolluyor. */
        amount: krediTutari,
        reason: cleanReason(reason),
      },
    });
    /* Defter satırı rezervasyon kimliğini TAŞIMAK ZORUNDA: iade eşleşmesi ve
       "kredim nereye gitti" dökümü buna bağlı. Rezervasyon kimliği düşümden
       sonra doğduğu için satır burada güncelleniyor; ikisi aynı işlemde. */
    if (kredi.hareketId) {
      await tx.krediHareketi.update({
        where: { id: kredi.hareketId },
        data: { reservationId: reservation.id },
      });
    }
    return publicReservation(reservation);
  });
}

export async function attachUsageReservation(reservationId, data = {}) {
  if (!reservationId) return null;
  const update = {};
  if (typeof data.jobTrackerId === 'string' && data.jobTrackerId) update.jobTrackerId = data.jobTrackerId;
  if (data.queueJobId !== undefined && data.queueJobId !== null) update.queueJobId = String(data.queueJobId);
  if (typeof data.tenantId === 'string' && data.tenantId) update.tenantId = data.tenantId;
  if (!Object.keys(update).length) return null;
  try {
    return publicReservation(await prisma.usageReservation.update({ where: { id: reservationId }, data: update }));
  } catch (err) {
    logger.warn('[usage] rezervasyon job ile ilişkilendirilemedi', { reservationId, error: err.message });
    return null;
  }
}

/**
 * MUHASEBE BORCU DAMGASI: "ürün çıktı ama tüketim yazılamadı".
 *
 * ⚠️⚠️ NEDEN GEREKLİ (ölçüldü, test/kota-tuketim-kaybi.test.js): tüketim üretimden
 *    SONRA koşuyor ve `serializable()` yalnız P2034 için 3 kez deniyor, üçüncüde
 *    fırlatıyor. Çağıranlar (boostKotasiniTuket, middleware/usageSettle.js) hatayı
 *    BİLEREK yutuyor. Damgasız hâlde rezervasyon RESERVED kalıyor, 6 saatlik
 *    süpürme RELEASED yazıyor ve üretim BEDAVA oluyordu; üst sınır da yoktu.
 * ⚠️ İLK HATADA yazılır (`consumeFailedAt: null` koşulu), sonrakiler EZMEZ:
 *    vazgeçme valfinin saati bu damgadan işliyor, her denemede tazelenirse valf
 *    hiç dolmaz ve borç sonsuza dek asılı kalır.
 * ⚠️ Kendi hatası YUTULUR: damga atılamadıysa da asıl (tüketim) hatası yukarı
 *    gitmeli, ikinci hata onu gölgelememeli.
 */
async function damgalaTuketimHatasi(reservationId, err) {
  try {
    const sonuc = await prisma.usageReservation.updateMany({
      where: { id: reservationId, status: 'RESERVED', consumeFailedAt: null },
      data: {
        consumeFailedAt: new Date(),
        consumeFailReason: cleanReason(`${err?.code || 'ERR'}: ${err?.message || 'bilinmeyen'}`),
      },
    });
    /* Sağlayıcı/DB hatasını yutma: kodu ve mesajı olduğu gibi taşı. Tek arama
       terimi: "tüketim borcu". */
    logger.error('[usage] tüketim borcu damgalandı: üretim yapıldı, kullanım YAZILAMADI', {
      reservationId,
      damgalandi: sonuc.count === 1,
      hataKodu: err?.code || null,
      hata: err?.message || null,
      sonrasi: 'borç taraması (settlePendingConsumptions) rezervasyonu CONSUMED yazacak',
    });
  } catch (damgaErr) {
    logger.error('[usage] tüketim borcu damgalanamadı (üretim bedava sayılabilir)', {
      reservationId, hataKodu: damgaErr?.code || null, hata: damgaErr.message,
    });
  }
}

export async function consumeUsageReservation(reservationId, details = {}) {
  if (!reservationId) return { ok: true, skipped: true };
  try {
    return await tuketimIslemi(reservationId, details);
  } catch (err) {
    /* ⚠️ SIRA: önce damga, sonra fırlat. Çağıranların çoğu bu hatayı yutuyor
       (bilerek: `attempts:5` ile aynı LLM'i yeniden yakmamak için), yani borç
       burada kaydedilmezse hiçbir yerde kaydedilmez. */
    await damgalaTuketimHatasi(reservationId, err);
    throw err;
  }
}

async function tuketimIslemi(reservationId, details = {}) {
  return serializable(async (tx) => {
    const reservation = await tx.usageReservation.findUnique({ where: { id: reservationId } });
    if (!reservation) return { ok: false, missing: true };
    if (reservation.status === 'CONSUMED') {
      return { ok: true, reservation: publicReservation(reservation), idempotentReplay: true };
    }
    if (reservation.status === 'RELEASED') {
      return { ok: false, reservation: publicReservation(reservation), released: true };
    }

    const tenantId = typeof details.tenantId === 'string' && details.tenantId
      ? details.tenantId
      : reservation.tenantId;
    const changed = await tx.usageReservation.updateMany({
      where: { id: reservationId, status: 'RESERVED' },
      data: { status: 'CONSUMED', consumedAt: new Date(), ...(tenantId ? { tenantId } : {}) },
    });
    if (changed.count !== 1) return { ok: false };
    await tx.usageEvent.create({
      data: {
        workspaceId: reservation.workspaceId,
        tenantId: tenantId || null,
        reservationId,
        operation: reservation.operation,
        periodKey: reservation.periodKey,
        amount: reservation.amount,
        reason: reservation.reason,
      },
    });
    return {
      ok: true,
      reservation: publicReservation(await tx.usageReservation.findUnique({ where: { id: reservationId } })),
      idempotentReplay: false,
    };
  });
}

/**
 * Rezervasyonu bırakır (kotayı geri verir).
 * @param {string|null} reservationId
 * @param {string} [releaseReason]
 * @param {{force?: boolean}} [opts] `force` yalnız vazgeçme valfi içindir.
 */
export async function releaseUsageReservation(reservationId, releaseReason = 'job-failed', { force = false } = {}) {
  if (!reservationId) return { ok: true, skipped: true };
  return serializable(async (tx) => {
    const reservation = await tx.usageReservation.findUnique({ where: { id: reservationId } });
    if (!reservation) return { ok: false, missing: true };
    if (reservation.status === 'RELEASED') {
      return { ok: true, reservation: publicReservation(reservation), idempotentReplay: true };
    }
    if (reservation.status === 'CONSUMED') {
      return { ok: true, reservation: publicReservation(reservation), alreadyConsumed: true };
    }
    /* ⚠️⚠️ DAMGALI REZERVASYON BIRAKILMAZ. Damga "ürün ORTAYA ÇIKTI ama tüketim
       yazılamadı" demek; bırakmak, teslim edilmiş bir üretimi bedavaya çevirir.
       Gerçekçi sıra: tüketim P2034 ile patlar (damga), sonra işin geri kalanı
       fırlatır ve worker `releaseJobReservation` çağırır. Borç taraması bunu
       CONSUMED'a çekecek; 72 saat kapatılamazsa valf zaten müşteri lehine
       bırakıyor (aşağıdaki `settlePendingConsumptions`). */
    if (reservation.consumeFailedAt && !force) {
      logger.warn('[usage] bırakma reddedildi: tüketim borcu damgalı (üretim teslim edilmiş)', {
        reservationId, releaseReason: cleanReason(releaseReason),
      });
      return { ok: true, reservation: publicReservation(reservation), settlePending: true };
    }
    const updated = await tx.usageReservation.update({
      where: { id: reservationId },
      data: {
        status: 'RELEASED',
        releasedAt: new Date(),
        releaseReason: cleanReason(releaseReason),
      },
    });
    /* ——— KREDİ İADESİ (2026-10-02) ———
       ⚠️⚠️ İŞ DÜŞTÜYSE KREDİ GERİ VERİLİYOR. Kredi rezervasyon anında düşüyor
          (çift harcamayı engellemek için); bırakma yolu onu geri vermezse
          müşteri hiç koşmamış bir iş için ödemiş olurdu.
       ⚠️ ÜST BLOKLARDAKİ ERKEN DÖNÜŞLER BİLEREK İADESİZ:
            · RELEASED (zaten bırakılmış)  → iade zaten yazıldı
            · CONSUMED (iş teslim edildi)  → iade, teslim edilen işi bedava yapar
            · damgalı (`consumeFailedAt`)  → ürün çıktı, yalnız muhasebe yazılamadı
          Bu üçünde iade yazmak kredi basmak olurdu.
       ⚠️ `krediIade` ÇİFT İADE KORUMALI: bırakma yolu idempotent ve tekrar
          çağrılabiliyor; koruma olmasa her tekrar çağrı bedava kredi yazardı. */
    /* Fiyatı 0 olan iş için düşülen kredi yok, iade de yok (`krediIade`
       zaten 0'ı reddediyor; koşul niyeti okunur kılıyor). */
    if (reservation.amount > 0) await krediIade({
      workspaceId: reservation.workspaceId,
      miktar: reservation.amount,
      operation: reservation.operation,
      reservationId,
      tenantId: reservation.tenantId,
      aciklama: `${krediIslemAdi(reservation.operation)} iadesi (${cleanReason(releaseReason)})`,
      db: tx,
    });
    return { ok: true, reservation: publicReservation(updated), idempotentReplay: false };
  });
}

/**
 * BEKLEYEN MUHASEBE BORÇLARINI KAPATIR: tüketimi patlamış (damgalı) ama hâlâ
 * RESERVED duran rezervasyonları CONSUMED'a çeker ve `UsageEvent`i yazar.
 *
 * ⚠️⚠️ NEDEN YAŞ EŞİĞİ YOK: damga, işin BİTTİĞİ anda atılıyor (üretim tamamlandı,
 *    yalnız muhasebe yazılamadı). Beklemenin bir faydası yok; tersine, `reserveUsage`
 *    bunu ÇAĞIRMADAN ÖNCE saymaya başlarsa "üst sınırsız bedava üretim" sınıfı
 *    kapanmıyordu (ölçüm: 5 ardışık olay = 5 bedava üretim).
 * ⚠️ Tekrar GÜVENLİ: `consumeUsageReservation` idempotent (CONSUMED satırda ikinci
 *    çağrı `idempotentReplay` döner) ve `UsageEvent.reservationId` unique.
 * ⚠️ VAZGEÇME VALFİ: `SETTLE_GIVEUP_HOURS` boyunca kapatılamayan borç müşteri
 *    lehine bırakılır. Damgalı satır toplu bırakmadan muaf olduğu için bu valf
 *    olmasa kapatılamayan bir borç kotayı süresiz yerdi.
 * ⚠️ `db` yalnız LİSTELEME için; kapatma `consumeUsageReservation` üzerinden
 *    singleton istemciyle yapılıyor (tüketim mantığı tek yerde kalsın, kopyası
 *    çıkmasın). Bugün `db` geçen bir çağıran yok; eklenirse bu ayrımı bil.
 *
 * @returns {Promise<{settled:number, giveUp:number, pending:number}>}
 */
export async function settlePendingConsumptions({
  workspaceId = null, now = Date.now(), limit = SETTLE_BATCH, giveUpHours = SETTLE_GIVEUP_HOURS, db = prisma,
} = {}) {
  const where = { status: 'RESERVED', consumeFailedAt: { not: null } };
  if (workspaceId) where.workspaceId = workspaceId;
  const bekleyen = await db.usageReservation.findMany({
    where, orderBy: { consumeFailedAt: 'asc' }, take: limit,
  });
  const ozet = { settled: 0, giveUp: 0, pending: bekleyen.length };
  for (const rez of bekleyen) {
    try {
      // eslint-disable-next-line no-await-in-loop
      const sonuc = await consumeUsageReservation(rez.id, { tenantId: rez.tenantId });
      if (sonuc?.ok) {
        ozet.settled += 1;
        logger.warn('[usage] tüketim borcu kapatıldı (üretim geç faturalandı)', {
          reservationId: rez.id,
          workspaceId: rez.workspaceId,
          operation: rez.operation,
          periodKey: rez.periodKey,
          tekrar: Boolean(sonuc.idempotentReplay),
        });
      }
    } catch (err) {
      const yas = now - new Date(rez.consumeFailedAt).getTime();
      if (yas <= giveUpHours * 60 * 60 * 1000) {
        logger.error('[usage] tüketim borcu kapatılamadı, bir sonraki turda tekrar denenecek', {
          reservationId: rez.id, hataKodu: err?.code || null, hata: err.message,
        });
        // eslint-disable-next-line no-continue
        continue;
      }
      try {
        // eslint-disable-next-line no-await-in-loop
        await releaseUsageReservation(rez.id, 'settle-giveup', { force: true });
        ozet.giveUp += 1;
        // ⚠️ Log YALNIZ bırakma gerçekten olduysa: "vazgeçildi" satırı yanlış
        //    yazılırsa operatör kapanmamış bir borcu kapanmış sanar.
        logger.error('[usage] tüketim borcundan VAZGEÇİLDİ: üretim bedava sayıldı', {
          reservationId: rez.id, workspaceId: rez.workspaceId, saat: Math.round(yas / 3600000),
        });
      } catch (birakErr) {
        logger.error('[usage] vazgeçme valfi de bırakamadı (borç asılı kalıyor)', {
          reservationId: rez.id, hataKodu: birakErr?.code || null, hata: birakErr.message,
        });
      }
    }
  }
  return ozet;
}

/**
 * Sızan (orphan) RESERVED rezervasyonları RELEASED'e çeker. `workspaceId` verilirse
 * yalnız o workspace (lazy self-heal); verilmezse GLOBAL (haftalık backstop).
 * Yalnız `olderThanHours`'tan eski RESERVED'leri etkiler (canlı job'a dokunmaz).
 * `olderThanHours`/`now` test için enjekte edilebilir.
 *
 * ⚠️⚠️ ÖNCE BORÇ KAPATMA, SONRA BIRAKMA. Süpürme eskiden damgalı satırları da
 *    RELEASED yazıyordu; ölçülen sonuç buydu: üretim tamamlanmış (BoostRun yazılmış,
 *    LLM parası yanmış) ama aylık kotadan 0 düşülmüş. Toplu bırakma sorgusundan
 *    damgalı satırlar (`consumeFailedAt: null` koşulu) bilerek çıkarıldı.
 * ⚠️ DÖNÜŞ TİPİ DEĞİŞMEDİ (sayı = bırakılan): `services/scheduler/agentHeartbeat.js`
 *    ve mevcut testler bu sayıyı okuyor. Kapatılan borç sayısı log'a yazılıyor.
 * ⚠️ SICAK YOLDA GERİ ÇEKİLME VAR (`SETTLE_COOLDOWN_MS` bloğu): borç kapatma
 *    ilerlemiyorsa 60 saniye atlanıyor. Bırakma süpürmesi atlanmıyor, global
 *    (haftalık) tur hiç atlanmıyor.
 *
 * @returns {Promise<number>} released
 */
export async function sweepStaleReservations({ olderThanHours = STALE_RESERVATION_HOURS, now = Date.now(), workspaceId = null, db = prisma } = {}) {
  /* ⚠️ SIRA DEĞİŞMEDİ: borç kapatma ÖNCE, toplu bırakma SONRA (gerekçe hemen
     aşağıdaki blokta). Araya yalnız sıcak yol geri çekilmesi girdi. */
  const sicakYol = Boolean(workspaceId);
  if (sicakYol && geriCekilmedeMi(workspaceId, now)) {
    /* Geri çekilme AÇIK: borç taraması bu turda atlanıyor. Bırakma süpürmesi
       (tek UPDATE, ucuz ve müşteri lehine) yine koşuyor. */
    logger.warn('[usage] borç taraması geri çekilmede, bu tur atlandı', {
      workspaceId,
      sonrasi: 'borç RESERVED kalıyor (kotayı tutmaya devam ediyor), bir sonraki turda ya da haftalık backstop\'ta kapatılacak',
    });
  } else {
    const borc = await settlePendingConsumptions({
      workspaceId, now, db, limit: sicakYol ? SETTLE_HOT_LIMIT : SETTLE_BATCH,
    })
      .catch((err) => {
        logger.error('[usage] bekleyen tüketim borçları taranamadı', { workspaceId, hataKodu: err?.code || null, hata: err.message });
        return { settled: 0, giveUp: 0, pending: 0, taramaHatasi: true };
      });
    if (borc.pending) {
      logger.warn('[usage] tüketim borcu taraması', { workspaceId, ...borc });
    }
    if (sicakYol) {
      // İlerleme yok = borç bulundu ama hiçbiri kapanmadı (ya da listeleme patladı).
      const ilerlemeYok = Boolean(borc.taramaHatasi)
        || (borc.pending > 0 && borc.settled === 0 && borc.giveUp === 0);
      if (ilerlemeYok) {
        geriCekil(workspaceId, now);
        logger.warn('[usage] borç kapatma ilerlemedi, sıcak yol geri çekiliyor', {
          workspaceId, pending: borc.pending, saniye: SETTLE_COOLDOWN_MS / 1000,
        });
      } else {
        settleGeriCekilme.delete(workspaceId);
      }
    }
  }

  const parsed = Number(olderThanHours);
  const hours = Number.isFinite(parsed) && parsed > 0 ? parsed : STALE_RESERVATION_HOURS;
  const cutoff = new Date(now - hours * 60 * 60 * 1000);
  // ⚠️ `consumeFailedAt: null`: damgalı borç bırakılmaz, yukarıda kapatılır.
  const where = { status: 'RESERVED', createdAt: { lt: cutoff }, consumeFailedAt: null };
  if (workspaceId) where.workspaceId = workspaceId;
  const res = await db.usageReservation.updateMany({
    where,
    data: { status: 'RELEASED', releasedAt: new Date(now), releaseReason: 'stale-sweep' },
  });
  return res.count;
}

export async function getWorkspaceUsage(workspaceId) {
  const access = await getWorkspacePlanAccess(workspaceId);
  if (!access) return null;
  const limits = access.limits;
  const manualPeriodKey = periodKeyFromLimits(limits, USAGE_OPERATIONS.MANUAL_SCAN);
  const draftPeriodKey = periodKeyFromLimits(limits, USAGE_OPERATIONS.CONTENT_DRAFT);
  const boostPeriodKey = periodKeyFromLimits(limits, USAGE_OPERATIONS.BOOST_RUN);
  const [
    siteOlcum, manualUsed, manualReserved, draftUsed, draftReserved, boostUsed, boostReserved,
  ] = await Promise.all([
    /* ⚠️⚠️ KAPIYLA AYNI SAYIM (08-28). Panel eskiden yalnız canlı tenant
       sayıyordu; kapı ömür boyu bileşen alarak reddedince müşteri "0/1 site
       kullandım" görüp 402 alıyor olacaktı. İki sayaca izin vermek, panelin
       yalan söylediği bir hâl üretir; sayan tek yer `onboardingKullanimi`. */
    onboardingKullanimi(prisma, {
      workspaceId,
      operation: USAGE_OPERATIONS.ONBOARDING,
      periodKey: 'sites',
      plan: access.plan,
    }),
    prisma.usageEvent.count({
      where: { workspaceId, operation: { in: MANUAL_OPERATIONS }, periodKey: manualPeriodKey },
    }),
    prisma.usageReservation.count({
      where: { workspaceId, operation: { in: MANUAL_OPERATIONS }, periodKey: manualPeriodKey, status: 'RESERVED' },
    }),
    prisma.usageEvent.count({
      where: { workspaceId, operation: USAGE_OPERATIONS.CONTENT_DRAFT, periodKey: draftPeriodKey },
    }),
    prisma.usageReservation.count({
      where: { workspaceId, operation: USAGE_OPERATIONS.CONTENT_DRAFT, periodKey: draftPeriodKey, status: 'RESERVED' },
    }),
    prisma.usageEvent.count({
      where: { workspaceId, operation: USAGE_OPERATIONS.BOOST_RUN, periodKey: boostPeriodKey },
    }),
    prisma.usageReservation.count({
      where: { workspaceId, operation: USAGE_OPERATIONS.BOOST_RUN, periodKey: boostPeriodKey, status: 'RESERVED' },
    }),
  ]);
  // Kapıyla AYNI süzgeç: panel de rezervasyonla aynı sayıyı görsün (boolean sızarsa 0).
  const draftLimit = sayisalKota(limits.contentDrafts);
  const boostLimit = sayisalKota(limits.boostRuns);
  /* ⚠️⚠️ KOTA SATIRLARI DURUYOR AMA ARTIK KAPI DEĞİL (2026-10-02). Panel bu
     sayıları hâlâ okuyor ("bu ay 12 ölçüm yaptın"), ama işi DURDURAN şey
     kredi bakiyesi. İki sayıyı tek ekranda göstermek "hakkın var ama kredin
     yok" gibi çelişkili bir cümle kurdurabilir; panel bu yüzden kalan hakkı
     DEĞİL yapılan işi yazıyor ve kalan tek sayı kredi.
     ⚠️ `limit` alanları kredi düzeninde `Number.MAX_SAFE_INTEGER` geliyor
        (`operationQuota`); panelde ham basılırsa ekranda 9007199254740991
        çıkar. `kapiKredide: true` tam bunun için: okuyan yüzey sayının
        anlamsız olduğunu bilsin. */
  const kredi = await krediDurumu(workspaceId);
  return {
    plan: access.plan,
    packageId: access.packageId,
    limits,
    /* Tek cüzdan: bakiye, yenileme tarihi, otomatik alım ayarı, son hareketler. */
    kredi,
    sites: {
      /* ⚠️ `used` = canlı site ile ömür boyu kurulumun BÜYÜĞÜ (kapıyla aynı
         kural). Ücretli pakette ömür boyu bileşen 0'dır, yani sayı değişmez. */
      used: Math.max(siteOlcum.kirilim.canli, siteOlcum.kirilim.omurBoyu),
      reserved: siteOlcum.kirilim.rezerve,
      limit: limits.sites,
      remaining: Math.max(0, limits.sites - siteOlcum.kullanilan),
      /* ⚠️ FREE'de dönem ÖMÜR BOYU: `middleware/usageGuard.js` cümleyi buradan
         kuruyor ve alan olmadan "Bu dönemki site ekleme hakkınız doldu" diyordu,
         yani müşteri hakkın bir sonraki ay yenileneceğini sanıyordu. */
      period: siteOlcum.kirilim.omurBoyuSayilir ? 'LIFETIME' : null,
      /* ⚠️ Panel "silinmiş site slotu geri gelmiyor" durumunu açıklayabilsin diye
         canlı site sayısı ayrıca duruyor: `used` ile farkı tam olarak silinmiş
         kurulum sayısıdır. */
      canliSite: siteOlcum.kirilim.canli,
    },
    manualScans: {
      used: manualUsed,
      reserved: manualReserved,
      limit: limits.manualScans,
      remaining: Math.max(0, limits.manualScans - manualUsed - manualReserved),
      periodKey: manualPeriodKey,
      period: limits.manualScanPeriod,
      /* Bu işin kapısı artık kredi; `limit`/`remaining` yalnız geçmiş uyumu için. */
      kapiKredide: true,
    },
    /* İçerik taslağı üretimi ayrı kova (LLM parası). 402 gövdesinde görünür ki
       kullanıcı "neden durdu" sorusunun cevabını panelden okusun.
       ⚠️ BİRİM "ÜRETİM", "TASLAK" DEĞİL (08-14 ikinci tur denetim bulgusu):
          sayaç istek başına 1 artıyor, bir istek ise `draftsPerRun` kadar taslak
          yaratıyor. Panel "10 / 30 taslak" yazıyordu, gerçekte 30 üretim = en
          fazla 90 taslak. Etiketi kodda sabitlemek yerine yanıta koyduk;
          `unitLabel`/`draftsPerRun` sözleşmenin parçası, panel oradan yazsın. */
    contentDrafts: {
      used: draftUsed,
      reserved: draftReserved,
      limit: draftLimit,
      remaining: Math.max(0, draftLimit - draftUsed - draftReserved),
      periodKey: draftPeriodKey,
      period: 'MONTHLY',
      kapiKredide: true,
      unitLabel: 'üretim',
      draftsPerRun: TASLAK_URETIM_BASINA_TAVAN,
    },
    /* Boost/varlık üretim koşusu (JSON-LD + llms.txt + meta yeniden üretimi).
       ⚠️ Birim KOŞU: bir koşu üç varlığı birlikte yazar, para koşu başına yanar.
          Panel "3 varlık" diye çarpmasın; etiket yine yanıttan gelsin.
       ⚠️ Kurulumda (ONBOARDING) üretilen ilk varlık seti bu sayaca GİRMEZ, site
          slotuyla ölçülüyor; yani yeni kullanıcı "1/0 kullandım" görmez. */
    boostRuns: {
      used: boostUsed,
      reserved: boostReserved,
      limit: boostLimit,
      remaining: Math.max(0, boostLimit - boostUsed - boostReserved),
      periodKey: boostPeriodKey,
      period: 'MONTHLY',
      kapiKredide: true,
      unitLabel: 'üretim koşusu',
    },
  };
}

export default {
  USAGE_OPERATIONS,
  usagePeriodKey,
  __settleGeriCekilmeSifirla,
  reserveUsage,
  attachUsageReservation,
  consumeUsageReservation,
  releaseUsageReservation,
  settlePendingConsumptions,
  sweepStaleReservations,
  getWorkspaceUsage,
};
