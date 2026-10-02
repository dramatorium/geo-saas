/**
 * Subscription billing and plan usage status.
 */

import prisma from '../services/db/prisma.js';
import env from '../config/env.js';
/* ⚠️ `getBillingPackage` DE BURADA: teşekkür makbuzu paket adını ve gerçek
   çekim tutarını katalogdan okuyor. (İmport unutmanın bedeli bu dosyada bir
   kez ödendi: `getPaketLimitleri` import edilmeden kullanılıyordu ve
   `billing/status` her çağrıda 500 dönüyordu, bkz. test/billing-checkout.test.js.)
   ⚠️ Bu eksik import bu turda DA oldu ve `iyzicoCallback`i "pending" dalına
      düşürdü; testte yakalandı, ödeme dönüşü sessizce bozulacaktı. */
import {
  getPlanLimits,
  getPaketLimitleri,
  listBillingPackages,
  getBillingPackage,
  getAnyPackage,
  getOneTimePackage,
  ONE_TIME_PACKAGES,
  getTestAbonelikPaketi,
  TEST_PAKETI_ID,
  listKrediPaketleri,
  getKrediPaketi,
} from '../config/plans.js';
import { AppError } from '../middleware/errorHandler.js';
import { getWorkspaceUsage } from '../services/billing/usageService.js';
import {
  createCheckout,
  createOneTimeCheckout,
  createKrediCheckout,
  processIyzicoCallback,
  processOneTimeCallback,
  abonelikIptalEt,
  processIyzicoSubscriptionWebhook,
} from '../services/payments/paymentService.js';
import { tesekkurJetonuUret, tesekkurJetonuTuket } from '../services/payments/tesekkurJetonu.js';
import { isIyzicoConfigured } from '../services/payments/iyzicoClient.js';
import logger from '../services/logger.js';
import { metaOlayiIlet, OLAYLAR, donusumKimligi } from '../services/attribution/metaCapi.js';

/**
 * ⚠️⚠️ SEMBOLİK TEST PAKETİ, YALNIZ `BILLING_TEST_PAKETI` AÇIKKEN.
 *
 * Panelde ödeme başlatabilmek için katalogda GÖRÜNMESİ gerekiyor: `startCheckout`
 * paket kaydını bu listeden buluyor ve bulamazsa ödeme sayfasının özeti boş
 * kalır. Ama normal ürün kartı gibi ÇİZİLMEMELİ, o yüzden `testPaketi: true`
 * damgası taşıyor ve panel onu kart ızgarasından SÜZÜP ayrı bir uyarı bloğunda
 * gösteriyor.
 *
 * ⚠️ `available: true` sabit: bu paket abonelik plan referansı kullanmıyor
 *    (tek çekim), yani normal `available` hesabı onu her zaman kapalı gösterirdi.
 * ⚠️ Bayrak kapalıyken `getOneTimePackage` null döner ve liste hiç uzamaz.
 */
function testPaketiKarti() {
  /* ⚠️ İKİ TEST PAKETİ: tek çekim (banka kartı yolu) ve abonelik (yinelenen
     çekim). İkincisi ayrıca iki plan referansı istiyor; yoksa `null` döner ve
     listeye hiç girmez. */
  return [getOneTimePackage(TEST_PAKETI_ID), getTestAbonelikPaketi()]
    .filter(Boolean)
    .map((pkg) => ({
      ...pkg,
      limits: getPlanLimits(pkg.plan),
      limitler: getPaketLimitleri(pkg.plan, pkg.id),
      /* ⚠️ Normal hesap `iyzicoGirisPlanRefEnv`e bakıyor ve tek çekim paketinde o
         alan hiç yok, yani her zaman kapalı görünürdü. Abonelik testinde
         referanslar zaten `getTestAbonelikPaketi` içinde kontrol edilmiş.
         ⚠️ Yine de anahtar SORULUYOR: iyzico yapılandırılmamışken "alınabilir"
           demek, test paketinde de aynı ölü-valf hatasını üretirdi. */
      available: isIyzicoConfigured(),
      testPaketi: true,
    }));
}

/**
 * TEK ÇEKİM (BANKA KARTI) KARDEŞLERİ.
 *
 * ⚠️⚠️ BUNLAR EKLENMEDEN BANKA KARTLI MÜŞTERİ HİÇ ÖDEYEMİYORDU. Sunucu tarafı
 *    08-17'de yazılmıştı (`/payment/iyzipos/checkoutform` + `oneTimeCheckout`
 *    + `tekCekimTuret`) ama katalog istemciye YALNIZ abonelik paketlerini
 *    gönderiyordu; panel de gönderilmeyen bir paketi seçemez. Yani ürün
 *    hazırdı, yüzeyi yoktu. Bu deponun yedi kez yakaladığı "sunucu üretiyor,
 *    panel göstermiyor" sınıfının bir örneği daha.
 *
 * ⚠️⚠️ `available` ABONELİKTEKİYLE AYNI KURALA BAKAMAZ. Abonelikte bayrak iki
 *    iyzico PLAN REFERANSININ tanımlı olmasına bakıyor; tek çekimde plan
 *    referansı YOK, tutarı biz gönderiyoruz. Aynı kuralı uygulasaydık banka
 *    kartı paketleri her zaman "satın alınamaz" görünürdü ve bu tur hiçbir şey
 *    değiştirmemiş olurdu.
 *
 * ⚠️ YILLIK KARDEŞLER BİLEREK DIŞARIDA. `…-tek-yillik` katalogda duruyor
 *    (₺120.000–₺240.000) ama listelenmiyor: iyzico işlem limiti bugün 20.000 TL
 *    ve o paketler limitin 6–12 katı. Limit yükseltilince buraya eklenir.
 *    Uç onları hâlâ kabul ediyor, yani listelememek bir güvenlik kapısı değil,
 *    bir sunum kararı.
 */
function tekCekimKardesleri() {
  return Object.values(ONE_TIME_PACKAGES)
    .filter((pkg) => pkg.interval === 'AYLIK' && pkg.kaynakPaketId)
    .map((pkg) => ({
      ...pkg,
      limits: getPlanLimits(pkg.plan),
      limitler: getPaketLimitleri(pkg.plan, pkg.id),
      /* ⚠️⚠️ ANAHTAR GERÇEKTEN SORULUYOR, `true` SABİTLENMİYOR (08-20 denetim
         düzeltmesi). Tek çekimde iyzico PLAN REFERANSI gerekmiyor, o doğru; ama
         "referans gerekmiyor"dan "her zaman alınabilir" sonucunu çıkarmak
         sihirbazdaki ÇIKIŞ VALFİNİ ölü koda çevirdi: panel `alinabilir`ı seçili
         paketten hesaplıyor, seçili paket abonelik kapalıyken tek çekime
         geçiyor ve tek çekim koşulsuz `true` olduğu için "Ücretsiz kademeyle
         devam et" düğmesi HİÇBİR durumda basılmıyordu. iyzico hiç
         yapılandırılmamış bir kurulumda (dev/staging/self-host) kullanıcı
         kayıt olup ödeme adımına geliyor, ETKİN bir düğme görüyor, `/odeme`de
         503 alıyor ve geri dönüş yolu bulamıyordu.
         ⚠️ `available` bir ÖLÇÜM olmalı, varsayım değil. */
      available: isIyzicoConfigured(),
    }));
}

function billingPackages() {
  return [...testPaketiKarti(), ...tekCekimKardesleri(), ...listBillingPackages().map((pkg) => ({
    ...pkg,
    limits: getPlanLimits(pkg.plan),
    limitler: getPaketLimitleri(pkg.plan, pkg.id),
    /* ⚠️ Kademeye DEĞİL pakete bak — üç paketin de kademesi PRO; kademeye
       bakan sürüm hepsini aynı iyzico planına eşliyordu (bkz. paymentService
       içindeki not). Referansı girilmemiş paket panelde "satın alınamaz"
       görünür, sessizce yanlış tutar çekmez. */
    /* ⚠️ İKİSİ DE dolu olmalı: yalnız giriş planı varsa müşteri indirimli
       abone olur ama 3. aydan sonra taşınacağı plan yoktur — abonelik
       EXPIRED olup ödeme kesilir. Eksikse paket "satın alınamaz" görünür. */
    available: Boolean(
      pkg.iyzicoGirisPlanRefEnv &&
        env[pkg.iyzicoGirisPlanRefEnv] &&
        pkg.iyzicoListePlanRefEnv &&
        env[pkg.iyzicoListePlanRefEnv],
    ),
  }))];
}

function billingResultRedirect(status) {
  if (!env.BILLING_RESULT_URL) {
    return `${env.AUTH_PUBLIC_BASE_URL.replace(/\/$/, '')}/billing/result/${encodeURIComponent(status)}`;
  }
  try {
    const url = new URL(env.BILLING_RESULT_URL);
    url.searchParams.set('status', status);
    return url.toString();
  } catch {
    logger.warn('[billing] BILLING_RESULT_URL geçersiz, yerel sonuç sayfası gösterilecek');
    return null;
  }
}

/* ══════════ BAŞARILI ÖDEME → TEŞEKKÜR SAYFASI (08-14) ══════════
   ⚠️⚠️ BAŞARILI DAL ARTIK `BILLING_RESULT_URL`in YOLUNU KULLANMIYOR. O değişken
      üretimde `https://www.okamihub.com/dashboard`, yani sipariş sonrası sayfası
      panelin kendisiydi ve Google Ads dönüşüm etiketi orada yaşıyordu. Google'ın
      tarifi "snippet onay sayfasının <head>'inde, sayfa yüklenince ateşlensin";
      panel her açılışta yüklendiği için orada koşulsuz ateşlemek Ads hesabını
      kullanılamaz veriyle doldururdu.
   ⚠️⚠️ ENV'E RAĞMEN: değişkeni değiştiremeyen bir ortamda da doğru çalışsın diye
      `BILLING_RESULT_URL`den YALNIZ ORIGIN alınıyor, yol atılıyor. Yani env
      "hangi host" sorusunu cevaplamaya devam ediyor (canlıda www'li adres),
      "hangi sayfa" sorusunu artık kod cevaplıyor.
   ⚠️⚠️ ENV'İ `/tesekkur`A ÇEVİRME. Gerekmiyor (başarılı dal zaten oraya
      gidiyor) ve ZARARLI: aşağıdaki başarısız/beklemede dalları env'in TAM
      adresini kullanıyor, yani kartı reddedilen kullanıcı da "Ödemen alındı"
      sayfasına düşerdi.
   ⚠️ BAŞARISIZ ve BEKLEMEDE dalları DEĞİŞMEDİ: onlar hâlâ tam
      `BILLING_RESULT_URL`e `?status=` ile gidiyor (panel o parametreyi okuyup
      kullanıcıyı ödeme adımında tutuyor, `public/app.js` → odemeSonucParametresi).
   ⚠️ Son çare GÖRELİ adres: iki env de bozuksa `/tesekkur` döner ve tarayıcı onu
      isteğin geldiği host'a göre çözer. Mutlak adres uydurmaktansa kesin doğru
      olan host'ta kalmak yeğ; iyzico callback'i zaten kendi host'umuza geliyor. */
const TESEKKUR_YOLU = '/tesekkur';

function tesekkurOrigin() {
  for (const aday of [env.BILLING_RESULT_URL, env.AUTH_PUBLIC_BASE_URL]) {
    if (!aday) continue;
    try {
      return new URL(aday).origin; // origin sonunda eğik çizgi taşımaz
    } catch {
      logger.warn('[billing] teşekkür adresi için geçersiz taban', { anahtar: aday === env.BILLING_RESULT_URL ? 'BILLING_RESULT_URL' : 'AUTH_PUBLIC_BASE_URL' });
    }
  }
  return '';
}

export function tesekkurAdresi(jeton) {
  const yol = jeton ? `${TESEKKUR_YOLU}?jeton=${encodeURIComponent(jeton)}` : TESEKKUR_YOLU;
  return `${tesekkurOrigin()}${yol}`;
}

/**
 * Ödeme kaydından sayfanın göstereceği makbuz.
 *
 * ⚠️⚠️ TUTAR `payment.amount` DEĞİL. O alan checkout anında `formatTRY(pkg.priceTRY)`
 *    ile, yani LİSTE fiyatıyla yazılıyor (`paymentService.createCheckout`). Oysa
 *    abonelik her zaman GİRİŞ planından başlıyor ve o plan iyzico'da tam olarak
 *    `indirimliTRY` tutarıyla kuruluyor (`scripts/ops/iyzico-plan-kur.js`:
 *    `price: pkg.indirimliTRY`). Müşterinin bugün kartından çekilen tutar bu,
 *    ödeme ekranındaki "Bugün ödenecek" satırı da aynı sayıyı gösteriyor.
 *    Liste fiyatını göndermek Ads'e olduğundan yüksek gelir bildirmek olurdu.
 * ⚠️ KDV EKLENMİYOR: iyzico planının fiyatı KDV'siz kuruluyor, çekilen tutar bu.
 *    (Panelin Faturalandırma özeti KDV'li bir "Toplam" gösteriyor; o satır
 *    tahsil edilen tutarla ayrışıyor, ayrı bir iş.)
 * ⚠️ Katalog tutarı yoksa son çare `payment.amount`: hiç tutar göndermemektense
 *    kayıttaki değer, ama sırası bilerek en sonda.
 */
function makbuzHazirla(payment) {
  if (!payment?.id) return null;
  /* ⚠️ İKİ KATALOGDA DA ARANIYOR: tek çekim paketi `BILLING_PACKAGES`te yok,
     yalnız oraya bakarsak makbuzda paket adı boş ve tutar `payment.amount`a
     düşerdi. Tek çekimde `indirimliTRY` YOK, o yüzden liste fiyatı doğru
     tutardır (giriş indirimi aboneliğin ilk 3 ay kurgusuna bağlı). */
  const pkg = getAnyPackage(payment.packageId);
  /* ⚠️⚠️ ARTIK ÖNCE `payment.amount` (08-18). Eskiden bu alan atlanıyordu ve
     sırası en sondaydı, çünkü checkout LİSTE fiyatını yazıyordu; o yüzden
     tutar katalogtan türetiliyordu. `paymentService.cekilenTutar` ile kayıt
     artık GERÇEKTEN ÇEKİLEN tutarı taşıyor, yani en doğru kaynak o.
     ⚠️ Katalogdan türetme YEDEK olarak duruyor ama sırası değişti: kayıt
        okunamazsa indirimli, o da yoksa liste. */
  const kayitli = Number(payment.amount);
  const indirimli = Number(pkg?.indirimliTRY);
  const liste = Number(pkg?.priceTRY);
  const tutar = [kayitli, indirimli, liste].find((deger) => Number.isFinite(deger) && deger > 0) ?? null;
  return {
    odemeKimligi: payment.id,
    paket: pkg?.name || null,
    paketKimligi: payment.packageId || null,
    tutar,
    paraBirimi: payment.currency || 'TRY',
  };
}

function renderBillingResult(res, { status, title, message }) {
  const redirectUrl = billingResultRedirect(status);
  if (redirectUrl) return res.redirect(303, redirectUrl);
  return res.status(200).type('html').send(`<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${title}</title></head><body><main><h1>${title}</h1><p>${message}</p></main></body></html>`);
}

/**
 * POST /api/v1/billing/subscription/cancel
 *
 * ⚠️⚠️ WORKSPACE JETONDAN, GÖVDEDEN DEĞİL. Gövdeden `workspaceId` alsaydık bir
 *    müşteri başkasının aboneliğini iptal edebilirdi; bu uç bir IDOR için
 *    ideal hedef çünkü sonucu geri alınamaz.
 * ⚠️ Sıkı kimlik (`authenticate`) DEĞİL, rotadaki gevşek kapının arkasında:
 *    abonelik satın alma da aynı kapıda (`routes/billing.js`), yani ödeme
 *    yapabilen müşteri iptal de edebilmeli. Aksi hâlde e-postasını henüz
 *    doğrulamamış bir müşteri ödeyebilir ama iptal edemezdi.
 */
export async function cancelSubscription(req, res) {
  const workspaceId = req.user?.workspaceId;
  const sonuc = await abonelikIptalEt({ workspaceId });

  return res.status(200).json({
    error: false,
    message: sonuc.zatenIptalli
      ? 'Aboneliğiniz zaten iptal edilmiş.'
      : 'Aboneliğiniz iptal edildi. Ödediğiniz dönemin sonuna kadar kullanmaya devam edebilirsiniz.',
    canceled: sonuc.iptalEdildi || sonuc.zatenIptalli,
    endAt: sonuc.endAt,
  });
}

export async function getStatus(req, res) {
  const workspaceId = req.user?.workspaceId;
  if (req.user?.role === 'ADMIN' && !workspaceId) {
    return res.status(200).json({
      error: false,
      admin: true,
      unlimited: true,
      workspace: { id: null, name: 'Platform Admin', plan: 'ADMIN' },
      usage: null,
      recentUsage: [],
      recentReservations: [],
      recentPayments: [],
      packages: billingPackages(),
    });
  }
  if (!workspaceId) throw new AppError('Workspace bulunamadı.', 403);

  const workspace = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    select: {
      id: true,
      name: true,
      plan: true,
      /* ⚠️⚠️ TEK ÇEKİMİN BİTİŞ TARİHİ İSTEMCİYE GİDİYOR (08-20). Banka kartı
         yinelenen çekim için saklanamıyor, yani o müşteride otomatik yenileme
         YOK ve süreyi kendisi takip etmek zorunda. Bu üç alan gönderilmezken
         panelde bitiş tarihi HİÇBİR YERDE yazmıyordu: müşteri 30 gün sonra bir
         sabah panelin kısıtlandığını görüp sebebini kendisi çıkarıyordu.
         ⚠️ `planSource` da şart: aynı tarih abonelikte iyzico'nun yürüttüğü bir
            şey, tek çekimde ise müşterinin elle yenilemesi gereken bir şey.
            Panel ikisine aynı cümleyi yazamaz. */
      planPaidUntil: true,
      planSource: true,
      planPackageId: true,
      billingSubscription: {
        select: {
          packageId: true,
          plan: true,
          status: true,
          startedAt: true,
          endAt: true,
          /* ⚠️ DENEME BİTİŞİ = İLK ÇEKİM ANI (2026-09-19). Panel "deneme, X gün
             kaldı, sonra şu tarihte çekilecek" cümlesini buradan kuruyor.
             Gönderilmezse müşteri kartını verdiği hâlde ne zaman para
             çıkacağını hiçbir yerde göremez; tek çekim bitiş tarihinin 08-20'de
             eklenmesiyle aynı sınıf bir eksiklik. */
          trialEndsAt: true,
          canceledAt: true,
        },
      },
    },
  });
  if (!workspace) throw new AppError('Workspace bulunamadı.', 404);

  const [usage, recentUsage, recentReservations, recentPayments] = await Promise.all([
    getWorkspaceUsage(workspaceId),
    prisma.usageEvent.findMany({ where: { workspaceId }, orderBy: { createdAt: 'desc' }, take: 25 }),
    prisma.usageReservation.findMany({ where: { workspaceId }, orderBy: { createdAt: 'desc' }, take: 25 }),
    prisma.payment.findMany({
      where: { workspaceId },
      orderBy: { createdAt: 'desc' },
      take: 25,
      select: {
        id: true,
        packageId: true,
        amount: true,
        currency: true,
        status: true,
        planGranted: true,
        createdAt: true,
        paidAt: true,
      },
    }),
  ]);

  return res.status(200).json({
    error: false,
    workspace,
    usage,
    recentUsage,
    recentReservations,
    recentPayments,
    packages: billingPackages(),
    /* ⚠️⚠️ EK KREDİ PAKETLERİ AYRI ALANDA, `packages` İÇİNDE DEĞİL (2026-10-02).
       Panel `packages` listesini "plan seç" ekranında basıyor; kredi paketleri
       oraya karışsaydı ₺2.500'lik bir kart planların yanında satılık görünür ve
       müşteri paket aldığını sanırdı. Kredi satışı ayrı bir yüzey.
       ⚠️ `available` kapısı YOK çünkü abonelik plan referansı gerekmiyor: tek
          çekim ürünü, tutarı biz gönderiyoruz. */
    krediPaketleri: listKrediPaketleri(),
  });
}

/**
 * OTOMATİK EK KREDİ AYARI — kredi bitince ne olacağı.
 *
 * ⚠️⚠️ VARSAYILAN KAPALI VE ÖYLE KALMALI (2026-10-02 kullanıcı kararı:
 *    "müşteri izin verirse otomatik kredi çekebilir yoksa dursun"). İzin
 *    alınmadan yapılan çekim iade ve itiraz üretir; mesafeli satış metni de
 *    açık rıza istiyor. Bu ucun varsayılanı AÇMAK değil, müşterinin açtığını
 *    KAYDETMEK.
 *
 * ⚠️ İZİN AÇIKKEN PAKET SEÇİLMEMİŞSE ÇEKİM YAPILMIYOR. "En pahalısını seç"
 *    gibi bir varsayılan, müşterinin seçmediği tutarı çekmek olurdu; kapı
 *    `krediOtomatikPaketId`in dolu olması.
 *
 * ⚠️ AYLIK TAVAN MÜŞTERİNİN: kaçak bir döngü (retry fırtınası) izinli hesapta
 *    arka arkaya çekim açabilirdi. 0 = çekim yok.
 */
export async function krediOtomatikAyar(req, res) {
  const workspaceId = req.user?.workspaceId;
  if (!workspaceId) throw new AppError('Workspace bulunamadı.', 403);

  const g = req.body && typeof req.body === 'object' ? req.body : {};
  const data = {};

  if (g.acik !== undefined) data.krediOtomatikAlim = g.acik === true;
  if (g.paketId !== undefined) {
    const ham = String(g.paketId || '').trim();
    if (ham) {
      /* ⚠️ KATALOGDAN DOĞRULANIYOR: istemciden gelen kimliğe güvenmek, olmayan
         bir pakete izin kaydetmek ve çekim anında sessiz bir hata demekti. */
      if (!getKrediPaketi(ham)) throw new AppError('Geçersiz kredi paketi.', 400, { paketId: ham });
      data.krediOtomatikPaketId = ham;
    } else {
      data.krediOtomatikPaketId = null;
    }
  }
  if (g.aylikTavan !== undefined) {
    const n = Number(g.aylikTavan);
    if (!Number.isInteger(n) || n < 0 || n > 10) {
      throw new AppError('Aylık otomatik çekim tavanı 0 ile 10 arasında olmalı.', 400);
    }
    data.krediOtomatikAylikTavan = n;
  }
  if (!Object.keys(data).length) throw new AppError('Değiştirilecek bir ayar gönderilmedi.', 400);

  /* ⚠️ AÇMA İSTEĞİ PAKETSİZ GELEMEZ: izin açık ama paket boşsa çekim hiç
     yapılmaz ve müşteri "açtım ama çalışmıyor" der. Hata, sessiz bir ölü
     ayardan iyidir. */
  if (data.krediOtomatikAlim === true) {
    const mevcut = await prisma.workspace.findUnique({
      where: { id: workspaceId }, select: { krediOtomatikPaketId: true },
    });
    const paketId = data.krediOtomatikPaketId ?? mevcut?.krediOtomatikPaketId;
    if (!paketId) throw new AppError('Otomatik alımı açmadan önce bir kredi paketi seçin.', 400);
  }

  const ws = await prisma.workspace.update({
    where: { id: workspaceId },
    data,
    select: { krediOtomatikAlim: true, krediOtomatikPaketId: true, krediOtomatikAylikTavan: true },
  });
  return res.status(200).json({
    error: false,
    otomatikAlim: {
      acik: ws.krediOtomatikAlim,
      paketId: ws.krediOtomatikPaketId,
      aylikTavan: ws.krediOtomatikAylikTavan,
    },
  });
}

/**
 * Ödeme başlatma. Paketin KENDİ tipine göre doğru sağlayıcı ürününe dallanır.
 *
 * ⚠️⚠️ DALLANMA İSTEMCİDEN DEĞİL KATALOGDAN. Çağıran hangi iyzico ürününün
 *    kullanılacağını bilmek zorunda değil (ve bilmemeli): paket `billingType`
 *    taşıyor, sunucu ona bakıyor. Aynı desen callback'te de var
 *    (`Payment.billingType`). İstemciye bayrak sordurmak, ödeme ürününü
 *    kullanıcının seçebilmesi demek olurdu.
 *
 * ⚠️ SERVİS KATMANI AYRI KALIYOR. `createCheckout` ve `createOneTimeCheckout`
 *    farklı katalog, farklı doğrulama, farklı sağlayıcı ucu kullanıyor;
 *    birleştirilmiyorlar. Birleşen tek şey GİRİŞ NOKTASI, çünkü ödeme sayfası
 *    (`public/odeme.js`) tek uca POST atıyor ve paket tipine göre ikinci bir
 *    adres öğrenmesi için istemciye katalog bilgisi taşımak gerekirdi.
 */
export async function checkout(req, res) {
  const workspaceId = req.user?.workspaceId;
  if (!workspaceId) throw new AppError('Workspace bulunamadı.', 403);

  const packageId = req.body?.packageId;
  const paket = getAnyPackage(packageId);
  const tekCekim = paket?.billingType === 'ONE_TIME';
  /* ⚠️⚠️ ÜÇÜNCÜ YOL: EK KREDİ (2026-10-02). Kredi paketleri de `ONE_TIME` ama
     plan satmıyor; `createOneTimeCheckout`un kapıları (aktif abonelik yasağı,
     paket çakışması) burada YANLIŞ olurdu: kredisi biten müşteri tam olarak
     abone olan müşteri ve o kapı onu ödeme yapmaktan alıkoyardı.
     Ayrımın işareti katalogdaki `krediPaketi` bayrağı, istemciden gelen bir
     alan DEĞİL: ödeme ürününü kullanıcının seçmesi bu dosyanın başındaki
     uyarının tam karşıtı olurdu. */
  const krediSatisi = paket?.krediPaketi === true;

  const akis = krediSatisi ? createKrediCheckout : (tekCekim ? createOneTimeCheckout : createCheckout);
  const result = await akis({
    workspaceId,
    userId: req.user.sub,
    packageId,
    billingProfile: req.body?.billingProfile,
  });
  /* ——— META DÖNÜŞÜMÜ (InitiateCheckout) ———
     ⚠️⚠️ BU BİR SATIŞ DEĞİL, NİYET SİNYALİ. Meta'nın huni optimizasyonu için
        değerli (Purchase'a göre çok daha sık, yani öğrenme aşaması hızlanır)
        ama gelir raporuna karışmamalı: `value` GÖNDERİLMİYOR, yalnız paket adı
        gidiyor. Tutar buraya konsaydı Events Manager'da toplam gelir çekilen
        paranın katı görünürdü (form açılıp vazgeçilen her denemede bir kez).
     ⚠️ Tarayıcı ikizi YOK: bu uç panelden çağrılıyor ve panele piksel
        koyulmuyor (gerekçe `authController` -> kayıt kancasında).
     ⚠️⚠️ `event_id` ÖDEME KAYDININ KENDİ KİMLİĞİNDEN (`result.payment.id`),
        iyzico jetonundan (`providerRef`) DEĞİL. İki sebep:
          1. AYNI KAYIT Purchase'ta da kullanılıyor: `makbuz.odemeKimligi`
             tam olarak bu alan (`makbuzHazirla` -> `payment.id`). Böylece
             ödeme başlatma ile satın alma Meta tarafında aynı ödeme kaydına
             bağlanıyor; önekler (`odeme:` ve önek yok) ikisini ayrı olay
             tutuyor.
          2. `providerRef` sağlayıcıdan dönüyor ve iki akışta iki farklı
             yerden geliyor; `payment.id` bizim ürettiğimiz sabit değer.
        ⚠️ İlk yazımda `result?.providerRef` deneniyordu ve o alan `result`
           kökünde HİÇ YOK (`createCheckout` `{payment, package, checkoutToken,
           checkoutUrl, checkoutFormContent}` dönüyor), yani kimlik hep boş
           gidiyordu. Sessiz kalırdı, çünkü kimlik boşken de olay gönderiliyor.
     ⚠️ Ödeme BAŞLATILDIKTAN sonra: `createCheckout` fırlatırsa bu satıra
        ulaşılmıyor, yani başarısız denemeler dönüşüm yazmıyor. */
  metaOlayiIlet({
    req,
    olay: OLAYLAR.ODEME_BASLADI,
    olayKimligi: donusumKimligi('odeme', result?.payment?.id),
    ozelVeri: {
      content_name: paket?.name || packageId || null,
      content_ids: packageId ? [String(packageId)] : undefined,
      currency: 'TRY',
    },
  }).catch(() => {});

  res.status(201).json({
    error: false,
    message: tekCekim ? 'Ödeme başlatıldı.' : 'Abonelik ödemesi başlatıldı.',
    ...result,
  });
}

/**
 * Tek çekim (banka kartı) ödemesini başlatır.
 *
 * ⚠️ Abonelik ucundan AYRI: paket kataloğu ayrı, tutar bizden gidiyor ve
 *    aktif aboneliği olan bu uçtan geçemiyor. Ayrımı tek uçta bayrakla
 *    yapmak, iki farklı sağlayıcı ürününü tek gövdede karıştırmak olurdu.
 */
/**
 * ⚠️ AÇIK TEK ÇEKİM UCU. `checkout` zaten paket tipine göre dallanıyor, yani
 *    bu uç ZORUNLU DEĞİL; aynı işi yapan iki uç bırakmamak için buraya
 *    delege ediyor. Ayrı adres, sağlayıcı ürününü bilerek seçmek isteyen
 *    çağıranlar (betikler, elle test) için duruyor.
 * ⚠️ Tip yine KATALOGDAN çözülüyor: bu adrese abonelik paketi gönderilirse
 *    `checkout` onu abonelik olarak işler, "tek çekim" adresi olması onu tek
 *    çekim yapmaz. Adres bir niyet beyanı, yetki değil.
 */
export async function oneTimeCheckout(req, res) {
  return checkout(req, res);
}

/**
 * Tek çekim callback'i. `iyzicoCallback` içinden `billingType`e göre çağrılıyor.
 *
 * ⚠️ Abonelik dalıyla AYNI kullanıcı deneyimi: başarıda teşekkür sayfası,
 *    başarısızlıkta aynı sonuç ekranı. Jeton üretimi ödemeyi bloklamıyor.
 */
async function tekCekimCallback(req, res, token) {
  try {
    const result = await processOneTimeCallback({ token });
    if (result.failed) {
      return renderBillingResult(res, {
        status: 'failure',
        title: 'Ödeme tamamlanamadı',
        message: result.reason || 'Ödeme sağlayıcısı işlemi onaylamadı.',
      });
    }

    /* ⚠️⚠️ "TEKRAR" HER ZAMAN BAŞARI DEĞİL (2026-08-22 denetim bulgusu). Bu dal
       yalnız `result.failed` bayrağına bakıyordu; idempotent tekrar dönüşünde o
       bayrak YOK, yani kayıt `FAILED` olsa bile müşteri "Ödemen alındı"
       ekranını görüyor ve Google Ads dönüşümü tam tutarla ateşleniyordu.
       Ölçüldü: erken/geçersiz bir callback ödemeyi FAILED'e yakıyor (o durum
       TERMİNAL), sonra gerçek callback `alreadyProcessed: true` dönüyor ve
       denetleyici 303 ile teşekkür sayfasına yolluyordu.
       Sonuç üç yerde birden bozuluyordu: müşteri yanlış bilgilendiriliyor,
       reklam gelir raporu şişiyor, defterde ödeme FAILED kalıyor.
       ⚠️ `durum` alanı `processOneTimeCallback`ten geliyor; tekrar dönüşünde
          kaydın GERÇEK durumunu taşıyor. */
    if (result.alreadyProcessed && result.durum && result.durum !== 'PAID') {
      logger.warn('[billing] tekrar callback ama ödeme PAID değil; teşekkür sayfası GÖSTERİLMİYOR', {
        durum: result.durum,
      });
      return renderBillingResult(res, {
        status: 'pending',
        title: 'Ödeme doğrulanıyor',
        message: 'Bu ödeme henüz tamamlanmış görünmüyor. Tutar kartınızdan çekildiyse '
          + 'kısa süre içinde planınız etkinleşir; olmazsa bizimle iletişime geçin.',
      });
    }

    /* ⚠️ Jeton yalnız dönüşüm ölçümü için; üretilemezse ödeme yine geçerli.
       Aynı gerekçe abonelik dalında da yazılı. */
    let jeton = null;
    const makbuz = makbuzHazirla(result.payment);
    try {
      jeton = await tesekkurJetonuUret(makbuz);
    } catch (err) {
      logger.warn('[billing] teşekkür jetonu üretilemedi, jetonsuz yönlendiriliyor', {
        odemeKimligi: makbuz?.odemeKimligi || null, error: err.message,
      });
    }
    logger.info('[billing] tek çekim tamamlandı, teşekkür sayfasına yönlendiriliyor', {
      odemeKimligi: makbuz?.odemeKimligi || null,
      tekrarMi: Boolean(result.alreadyProcessed),
    });
    return res.redirect(303, tesekkurAdresi(jeton));
  } catch (err) {
    logger.warn('[billing] tek çekim callback doğrulanamadı', { statusCode: err.statusCode, error: err.message });
    return renderBillingResult(res, {
      status: 'pending',
      title: 'Ödeme doğrulanıyor',
      message: 'Ödeme onayı ulaştığında planınız otomatik etkinleşir.',
    });
  }
}

export async function iyzicoCallback(req, res) {
  const token = req.body?.token || req.query?.token;

  /* ⚠️⚠️ İKİ ÖDEME ÜRÜNÜ DE AYNI CALLBACK ADRESİNE DÖNÜYOR (`callbackUrl()`
     paylaşımlı). Hangi akış olduğunu tokendan değil, KENDİ KAYDIMIZDAN
     çözüyoruz: `Payment.providerRef` benzersiz ve `billingType` taşıyor.
     Sağlayıcının gönderdiği alanlara bakarak ayırmak, kullanıcının elindeki
     veriye göre akış seçmek olurdu. */
  const kayit = token
    ? await prisma.payment.findUnique({ where: { providerRef: String(token).trim() }, select: { billingType: true } })
    : null;
  if (kayit?.billingType === 'ONE_TIME') return tekCekimCallback(req, res, token);

  try {
    const result = await processIyzicoCallback({ token });
    if (result.paymentStatus === 'ACTIVE') {
      /* ⚠️ JETON ÜRETİMİ ÖDEMEYİ BLOKLAMAZ. Para çekildi ve plan açıldı; jeton
         yalnız dönüşüm ölçümü için. Redis kesintisinde kullanıcıya hata
         göstermek yerine jetonsuz yönlendiriyoruz: sayfa açılır, dönüşüm
         sayılmaz. Hata YUTULMUYOR, `tesekkurJetonuUret` içinde loglanıyor;
         buradaki catch yalnız beklenmeyen bir fırlatmaya karşı. */
      let jeton = null;
      const makbuz = makbuzHazirla(result.payment);
      try {
        jeton = await tesekkurJetonuUret(makbuz);
      } catch (err) {
        logger.warn('[billing] teşekkür jetonu üretilemedi, jetonsuz yönlendiriliyor', {
          odemeKimligi: makbuz?.odemeKimligi || null,
          error: err.message,
        });
      }
      logger.info('[billing] abonelik aktif, teşekkür sayfasına yönlendiriliyor', {
        odemeKimligi: makbuz?.odemeKimligi || null,
        jetonVar: Boolean(jeton),
      });
      return res.redirect(303, tesekkurAdresi(jeton));
    }
    return renderBillingResult(res, {
      status: 'failure',
      title: 'Abonelik tamamlanamadı',
      message: 'Abonelik sonucu aktif görünmüyor.',
    });
  } catch (err) {
    logger.warn('[billing] abonelik callback doğrulanamadı', { statusCode: err.statusCode, error: err.message });
    return renderBillingResult(res, {
      status: 'pending',
      title: 'Abonelik doğrulanıyor',
      message: 'Başarılı abonelik bildirimi ulaştığında planınız otomatik etkinleşir.',
    });
  }
}

/**
 * Teşekkür sayfasının makbuz doğrulaması (PUBLIC, tek kullanımlık jeton).
 *
 * ⚠️⚠️ POST, GET DEĞİL. Bu çağrı jetonu TÜKETİYOR, yani durum değiştiriyor.
 *    GET olsaydı (ya da veri sayfanın kendi GET'ine gömülseydi) tarayıcı
 *    ön-yüklemesi, bağlantı tarayan güvenlik yazılımı ya da bir önizleme botu
 *    jetonu kullanıcı adına yakabilir ve dönüşüm sessizce kaybolurdu. Sorgu
 *    parametresi de okunuyor (`req.query`) çünkü sayfa adresteki jetonu
 *    doğrudan iletebilsin; ama yöntem POST.
 * ⚠️⚠️ HATA DALLARINDA DA HTTP 200. "Jeton yok/kullanılmış" bu sayfa için
 *    NORMAL bir akış (kullanıcı sayfayı yeniledi ya da adresi elle yazdı),
 *    istemci hatası değil. Sayfa `y.ok` olmayan yanıtı AĞ HATASI dalına
 *    düşürüyor (`public/tesekkur.js`) ve orada başka bir cümle yazıyor; 4xx
 *    dönersek meşru "jeton yanmış" hâli ağ arızası gibi görünür.
 * ⚠️ İKİ AYRI KOD: `JETON_GECERSIZ` (soruldu, yok/yanmış) ile `DOGRULANAMADI`
 *    (Redis'e sorulamadı) ayrı. Sayfa ikincisinde "ödemen alınmış olabilir"
 *    diyor; tek koda indirirsen altyapı kesintisi, ödemiş kullanıcıya "buraya
 *    doğrudan geldin" dedirtir.
 * ⚠️ Kimlik doğrulama YOK, bilerek: kullanıcı iyzico'dan dönüyor, panel oturumu
 *    o sekmede olmayabilir. Kapı jetonun kendisi.
 */
/**
 * Meta `Purchase` olayı için alıcı bilgisini ödemeden çözer.
 *
 * ⚠️⚠️ MAKBUZ BU VERİYİ TAŞIMIYOR VE TAŞIMAYACAK. `makbuzNormalize` kişisel
 *    veriyi BİLEREK düşürüyor (gerekçe `services/payments/tesekkurJetonu.js`
 *    başında: jeton 15 dakika yaşıyor ve ele geçiren biri makbuzdan kişisel
 *    veri okuyamamalı). Eşleştirme verisini oraya eklemek o kararı bozardı.
 *    Bunun yerine e-posta ve fatura bilgisi BURADA, sunucuda, ödeme
 *    kimliğinden okunuyor; tarayıcıya hiç uğramıyor.
 *
 * ⚠️ `billingSnapshot` SATIŞ ANINDAKİ hâli: ad, soyad, telefon (E.164), şehir,
 *    posta kodu, ülke. Meta'nın eşleştirme alanlarının neredeyse tamamı; canlı
 *    profilden okumaktan da doğru, çünkü müşteri sonradan adresini değiştirmiş
 *    olabilir.
 * ⚠️ E-POSTA ÇALIŞMA ALANININ İLK KULLANICISINDAN: `Workspace` üzerinde ayrı
 *    bir "sahip" alanı yok (roller ADMIN/CLIENT ve çalışma alanı içinde
 *    tanımlı). Kaydı açan ve ödemeyi yapan pratikte ilk kullanıcı.
 * ⚠️ ASLA FIRLATMAZ: veritabanı okunamazsa dönüşüm eşleştirme verisi olmadan
 *    gider (yine de `_fbp`/`_fbc`/IP taşır). Ölçüm, teşekkür sayfasını
 *    düşüremez.
 */
async function metaAliciBilgisi(odemeKimligi) {
  try {
    if (!odemeKimligi) return {};
    const odeme = await prisma.payment.findUnique({
      where: { id: String(odemeKimligi) },
      select: {
        billingSnapshot: true,
        workspace: {
          select: {
            users: { select: { email: true }, orderBy: { createdAt: 'asc' }, take: 1 },
          },
        },
      },
    });
    if (!odeme) return {};
    const fatura = odeme.billingSnapshot && typeof odeme.billingSnapshot === 'object'
      ? odeme.billingSnapshot
      : {};
    return {
      eposta: odeme.workspace?.users?.[0]?.email || null,
      ad: fatura.name || null,
      soyad: fatura.surname || null,
      telefon: fatura.gsmNumber || null,
      sehir: fatura.city || null,
      postaKodu: fatura.zipCode || null,
      ulke: fatura.country || null,
    };
  } catch (err) {
    logger.warn('[meta-capi] alıcı bilgisi okunamadı, dönüşüm eşleştirmesiz gidiyor', {
      odemeKimligi, error: err.message,
    });
    return {};
  }
}

export async function tesekkurDogrula(req, res) {
  const jeton = String(req.body?.jeton || req.query?.jeton || '').trim();
  const sonuc = await tesekkurJetonuTuket(jeton);
  if (sonuc.durum !== 'GECERLI' || !sonuc.makbuz) {
    logger.info('[tesekkur] jeton geçerli değil, dönüşüm gönderilmeyecek', { durum: sonuc.durum });
    return res.status(200).json({
      error: false,
      dogrulandi: false,
      kod: sonuc.durum === 'DOGRULANAMADI' ? 'DOGRULANAMADI' : 'JETON_GECERSIZ',
    });
  }

  /* ——— META DÖNÜŞÜMÜ (Purchase) ———
     ⚠️⚠️ SATIN ALMANIN TEK KANALI BURASI, tarayıcı ikizi YOK. `/tesekkur`
        sayfası `cerez.js`i bilerek hiç yüklemiyor (gerekçe `tesekkur.html`
        başında), yani orada çağrılabilecek bir piksel zaten yok. Sunucu
        kanalı kayıpsız çalışıyor: `_fbp`/`_fbc` bu isteğin çerezlerinde,
        IP ve User-Agent isteğin kendisinde, e-posta ve fatura bilgisi
        veritabanında. İkinci kanal olmadığı için tekilleştirme de gerekmiyor.
     ⚠️⚠️ TEK KULLANIM ZATEN GARANTİ: `tesekkurJetonuTuket` jetonu ATOMİK
        olarak yakıyor (Redis GETDEL). Yenileme, geri tuşu ve ikinci sekme bu
        satıra HİÇ ulaşmıyor. Buraya ayrıca damga koyma; ikinci bir tekillik
        kaynağı ilkiyle ayrışır.
     ⚠️ RIZAYA TABİ, Google etiketinden farklı olarak. Gerekçe
        `services/attribution/metaCapi.js` -> `rizaVarMi`: Google rıza yokken
        çerezsiz sinyal gönderiyor, CAPI'de öyle bir kip yok; buradan giden her
        olay hash'lenmiş e-posta ve ham IP taşıyor.
     ⚠️ `await` YOK: teşekkür sayfasının makbuzu Meta'nın gecikmesini
        beklememeli. */
  const makbuz = sonuc.makbuz;
  metaAliciBilgisi(makbuz.odemeKimligi)
    .then((alici) => metaOlayiIlet({
      req,
      olay: OLAYLAR.SATIN_ALMA,
      /* Google Ads'in `transaction_id` değeriyle AYNI dizge: aynı işlem iki
         reklam platformunda da aynı kimlikle tekilleşiyor. */
      olayKimligi: makbuz.odemeKimligi,
      ...alici,
      ozelVeri: {
        value: makbuz.tutar,
        currency: makbuz.paraBirimi,
        content_name: makbuz.paket,
        content_ids: makbuz.paketKimligi ? [makbuz.paketKimligi] : undefined,
      },
    }))
    .catch(() => {});

  return res.status(200).json({
    error: false,
    dogrulandi: true,
    makbuz: sonuc.makbuz,
  });
}

export async function subscriptionWebhook(req, res) {
  const result = await processIyzicoSubscriptionWebhook({
    payload: req.body || {},
    signature: req.get('x-iyz-signature-v3'),
  });
  res.status(200).json({
    error: false,
    message: result.provisioned ? 'Abonelik yenilemesi işlendi.' : 'Abonelik bildirimi işlendi.',
    provisioned: Boolean(result.provisioned),
    failed: Boolean(result.failed),
    idempotentReplay: Boolean(result.idempotentReplay),
    payment: result.payment,
  });
}

export default {
  getStatus,
  checkout,
  iyzicoCallback,
  tesekkurAdresi,
  tesekkurDogrula,
  subscriptionWebhook,
};
