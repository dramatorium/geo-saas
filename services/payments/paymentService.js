/**
 * Subscription-only Iyzico payment orchestration.
 *
 * Plan access is granted only after an Iyzico subscription checkout/detail
 * verification or a signed recurring subscription webhook.
 */

import crypto from 'crypto';
import prisma from '../db/prisma.js';
import logger from '../logger.js';
/* ⚠️⚠️ `getAnyPackage`, `getBillingPackage` DEĞİL (2026-08-22 denetim bulgusu).
   `getBillingPackage` yalnız `BILLING_PACKAGES`e bakıyor ve ₺100 sembolik
   ABONELİK test paketi orada DEĞİL (bayrağa bağlı, ayrı üretiliyor). Sonuç:
     · panel katalogda paketi GÖSTERİYOR (`available: true`)
     · `createCheckout` onu bulamayıp 400 "Geçersiz abonelik paketi" diyor
     · yenileme webhook'u 409 fırlatıyor -> `Payment` satırı YAZILMIYOR,
       fatura kaydı AÇILMIYOR
   İkinci ayak daha ağır: iyzico panelinden ELLE kurulmuş bir ₺100 test
   aboneliği her ay çekiyor ve TAHSİL EDİLEN PARANIN DEFTERDE İZİ KALMIYOR.
   `getAnyPackage` iki katalogu da çözüyor; `billingType === 'SUBSCRIPTION'`
   kontrolü zaten her çağrı yerinde duruyor, yani tek çekim paketi bu yollara
   sızamıyor. */
import { getAnyPackage, getOneTimePackage, getKrediPaketi, formatTRY } from '../../config/plans.js';
import env from '../../config/env.js';
import { AppError } from '../../middleware/errorHandler.js';
import {
  initializeIyzicoSubscriptionCheckout,
  initializeIyzicoOneTimeCheckout,
  retrieveIyzicoSubscriptionCheckout,
  retrieveIyzicoOneTimeCheckout,
  retrieveIyzicoSubscriptionDetail,
  cancelIyzicoSubscription,
  verifySubscriptionWebhookSignature,
  abonelikDenemesi,
} from './iyzicoClient.js';
/* ⚠️ `TERMINAL_ABONELIK_DURUMLARI` planLimits'ten geliyor, burada yeniden
   TANIMLANMIYOR: aynı iş kuralı iki yerde yaşarsa biri güncellenip diğeri
   unutulur ve iptal etmiş müşteri tek çekim yapamaz hâle gelir. */
import { TERMINAL_ABONELIK_DURUMLARI } from '../billing/planLimits.js';
import { tekCekimSuresiniUzat, abonelikDevraldi, tekCekimKorumasiVar } from '../billing/planExpiry.js';
/* Paketin kredisi ödeme onaylanınca cüzdana giriyor; iki yol da (tek çekim ve
   abonelik) kendi işleminin içinde çağırıyor. */
import { paketKredisiVer } from '../billing/krediYenileme.js';
/* Ek kredi satışı plana dokunmuyor; gerekçesi `krediSatisi.js` başında. */
import { krediOdemesiniIsle, krediCheckoutKaydiAc, krediPaketiCoz } from './krediSatisi.js';
/* ⚠️ Fatura bilgisi ÖDEMEYE yazılıyor: fatura kesmek için müşterinin unvanı,
   VKN/TCKN'si ve adresi gerekiyor ve bunlar SATIŞ ANINDAKİ hâliyle lazım. */
import { normalizeBillingProfile } from './billingProfile.js';
import { faturaKaydiAc } from '../billing/faturaTakibi.js';
/* ⚠️ Ödeme onayı müşteriye: teşekkür sayfası tek kullanımlık ve 15 dakikalık,
   sekme kapanınca müşterinin elinde yazılı hiçbir şey kalmıyordu. */
import { odemeOnayiGonder, denemeBasladiBildir } from '../billing/odemeBildirimi.js';

const PROVIDER = 'iyzico';

function newPaymentId() {
  return `pay_${crypto.randomUUID()}`;
}

function publicPayment(payment) {
  return {
    id: payment.id,
    provider: payment.provider,
    providerRef: payment.providerRef,
    packageId: payment.packageId,
    billingType: payment.billingType,
    amount: Number(payment.amount),
    currency: payment.currency,
    status: payment.status,
    planGranted: payment.planGranted,
    createdAt: payment.createdAt,
    paidAt: payment.paidAt,
  };
}

/**
 * iyzico abonelik planı referansını PAKETTEN çözer.
 *
 * ⚠️⚠️ ESKİDEN KADEMEYE (`pkg.plan`) BAKIYORDU VE 08-09'da BU BİR HATAYA
 *    DÖNÜŞTÜ: yeni katalogda üç paketin de kademesi `PRO` (SEO ₺10.000 ·
 *    Yapay Zeka ₺15.000 · Kurumsal ₺20.000). Kademeye bakan sürüm üçünü de
 *    AYNI iyzico planına yollardı, yani ₺15.000 ve ₺20.000 seçen müşteriler
 *    ₺10.000 ödeyecekti. Çözüm paketin kendi `iyzicoPlanRefEnv` alanı.
 * ⚠️ Kademeye geri döndürme: kademe bir YETKİ seviyesi, paket ise SATILAN
 *    ŞEY. İkisi bilerek ayrı; birden çok paket aynı kademeyi paylaşabilir.
 */
function pricingPlanReference(pkg) {
  /* ⚠️ ABONELİK HER ZAMAN **GİRİŞ** PLANINDAN BAŞLAR (indirimli, 3 tekrarlı).
     Liste planına geçişi `abonelikYukseltme` yapıyor. Buraya liste planını
     yazarsan müşteri ilan edilen indirimi hiç görmez. */
  const anahtar = pkg?.iyzicoGirisPlanRefEnv;
  if (!anahtar) return null;
  return env[anahtar] || null;
}

/** Girişten sonra geçilecek liste planı referansı. */
export function listePlanReference(pkg) {
  const anahtar = pkg?.iyzicoListePlanRefEnv;
  if (!anahtar) return null;
  return env[anahtar] || null;
}

/**
 * Bu dönemde GERÇEKTEN çekilen tutar.
 *
 * ⚠️⚠️ NEDEN VAR (08-18). `Payment.amount` her yerde `pkg.priceTRY` ile, yani
 *    LİSTE fiyatıyla yazılıyordu. Oysa abonelik her zaman GİRİŞ planından
 *    başlıyor ve o plan iyzico'da `indirimliTRY` tutarıyla kuruluyor
 *    (`scripts/ops/iyzico-plan-kur.js` → `price: pkg.indirimliTRY`). Sonuç:
 *    SEO paketinde karttan ₺9.000 çekilirken deftere ₺10.000 yazılıyordu ve
 *    müşteri panelin ödeme geçmişinde ödemediği bir tutarı görüyordu. İlk üç
 *    dönem boyunca kayıt %10 şişikti.
 *
 * ⚠️ TUTAR SAĞLAYICI YÜKÜNDEN TAHMİN EDİLMİYOR, PLAN REFERANSINDAN
 *    TÜRETİLİYOR. Hangi plandaysa tutar odur: giriş planı → indirimli, liste
 *    planı → liste. Bu deterministik ve webhook gövdesinin alan adlarına
 *    bağımlı değil.
 *
 * ⚠️ Referans çözülemezse LİSTE dönüyor, yani eski davranış. Bilinmeyen bir
 *    durumda indirimli yazmak, tahsil edilenden AZ göstermek olurdu.
 *
 * @param {object} pkg  Katalog paketi
 * @param {string} pricingPlanReferenceCode  Aboneliğin o anki plan referansı
 */
export function cekilenTutar(pkg, pricingPlanReferenceCode) {
  const liste = Number(pkg?.priceTRY);
  const indirimli = Number(pkg?.indirimliTRY);
  if (!Number.isFinite(indirimli) || !Number.isFinite(liste) || indirimli >= liste) return liste;

  const girisRef = pkg?.iyzicoGirisPlanRefEnv ? env[pkg.iyzicoGirisPlanRefEnv] : null;
  const ref = String(pricingPlanReferenceCode || '').trim();
  if (girisRef && ref && ref === girisRef) return indirimli;
  return liste;
}

function dateFromEpoch(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? new Date(number) : null;
}

export async function createCheckout({ workspaceId, userId, packageId, billingProfile }) {
  const pkg = getAnyPackage(packageId);
  if (!pkg || pkg.billingType !== 'SUBSCRIPTION' || !pkg.plan) {
    throw new AppError('Geçersiz abonelik paketi.', 400);
  }
  if (!workspaceId) throw new AppError('Workspace bulunamadı.', 403);

  const [workspace, user] = await Promise.all([
    /* ⚠️ `planSource`/`planPaidUntil`/`planPackageId` ŞART: aşağıdaki tek çekim
       kapısı bunlar olmadan karar veremez ve seçilmezlerse `undefined` gelip kapı
       sessizce açılır (aynı ders `planExpiry.tekCekimSuresiniUzat`ta da yazılı). */
    prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: {
        id: true, name: true, plan: true, planSource: true, planPaidUntil: true, planPackageId: true,
      },
    }),
    prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, workspaceId: true } }),
  ]);
  if (!workspace) throw new AppError('Workspace bulunamadı.', 404);
  if (!user || user.workspaceId !== workspaceId) throw new AppError('Kullanıcı workspace ile eşleşmiyor.', 403);

  const existing = await prisma.billingSubscription.findUnique({ where: { workspaceId } });
  if (existing && ['ACTIVE', 'PENDING', 'UNPAID'].includes(existing.status)) {
    throw new AppError('Bu workspace için mevcut bir abonelik var. Plan değişikliği için destekle iletişime geçin.', 409);
  }

  /* ⚠️⚠️ ÖDENMİŞ VE SÜRESİ DEVAM EDEN TEK ÇEKİM PAKETİNİN ÜSTÜNE ABONELİK
     SATILMIYOR (08-28 denetim bulgusu, ölçülmüş süre kaybı). Bu uç yalnız
     `billingSubscription` satırına bakıyordu; kardeş uç `createOneTimeCheckout`
     TERS yönde tam bu kapıyı taşıyor ve simetrisi eksikti.
     Ölçülen sıra:
       1) müşteri ₺120.000 yıllık tek çekim öder -> planPaidUntil = +12 ay
       2) ertesi ay abonelik başlatır
       3) `provisionSubscriptionCheckout` -> `abonelikDevraldi` -> planPaidUntil NULL
     Kalan 11 ay ödenmiş süre kayıtsız siliniyor ve geri dönüş yolu yok:
     `suresiDolanPlanlariDusur` yetkiyi yalnız DARALTIYOR.
     ⚠️ KAPI ÖDEMEDEN ÖNCE, çünkü parayı alıp sonra "kalan süreni sildim" demek
        dürüst değil; aynı gerekçe kardeş kapının yorumunda da yazılı.
     ⚠️ AYNI PAKET DE ENGELLİ (kardeş kapıdan farkı bu): orada süre BİRİKİYOR,
        burada abonelik devri süreyi SIFIRLIYOR, yani "aynı paketin yenilenmesi
        serbest" istisnası bu yönde müşteri lehine değil.
     ⚠️ Süresi DOLMUŞ tek çekim engel değil: `tekCekimKorumasiVar` yalnız ileri
        tarihli `planPaidUntil` için true dönüyor. */
  if (tekCekimKorumasiVar(workspace)) {
    logger.warn('[billing] abonelik checkout reddedildi: ödenmiş tek çekim süresi devam ediyor', {
      workspaceId,
      istenenPaket: pkg.id,
      mevcutPaket: workspace.planPackageId || null,
      planPaidUntil: workspace.planPaidUntil,
    });
    throw new AppError(
      'Ödemesi devam eden tek çekim paketiniz var; abonelik başlatmak kalan sürenizi siler. '
      + 'Süreniz dolmadan geçiş için destekle iletişime geçin.',
      409,
      {
        code: 'ONE_TIME_ACTIVE',
        mevcutPaket: workspace.planPackageId || null,
        istenenPaket: pkg.id,
        bitis: workspace.planPaidUntil,
      },
    );
  }
  const reference = pricingPlanReference(pkg);
  if (!reference) throw new AppError(`${pkg.plan} abonelik fiyat planı Iyzico üzerinde yapılandırılmamış.`, 503);

  const paymentId = newPaymentId();
  const checkout = await initializeIyzicoSubscriptionCheckout({
    paymentId,
    user,
    billingProfile,
    pricingPlanReferenceCode: reference,
  });
  const payment = await prisma.payment.create({
    data: {
      id: paymentId,
      workspaceId,
      provider: PROVIDER,
      providerRef: checkout.providerRef,
      packageId: pkg.id,
      billingType: 'SUBSCRIPTION',
      /* ⚠️⚠️ ÇEKİLEN TUTAR, LİSTE FİYATI DEĞİL. Abonelik her zaman GİRİŞ
         planından başlıyor (`reference` yukarıda o plandan çözülüyor) ve o
         plan iyzico'da `indirimliTRY` ile kurulu. Liste fiyatı yazmak,
         müşterinin ödeme geçmişinde ÖDEMEDİĞİ bir tutarı göstermek demekti. */
      amount: formatTRY(cekilenTutar(pkg, reference)),
      currency: 'TRY',
      status: 'PENDING',
      rawPayload: checkout.raw,
      /* ⚠️⚠️ FATURA BİLGİSİ SATIŞ ANINDA DONDURULUYOR. Bu alan olmadan fatura
         KESİLEMİYOR: profil iyzico'ya iletilip unutuluyordu. Canlı bir profil
         referansı değil anlık görüntü, çünkü müşteri sonradan adresini
         değiştirse bile o satışın faturası eski adrese kesilmiş olmalı.
         ⚠️ `normalizeBillingProfile` zaten yukarıda checkout içinde koştu ve
            geçersizse fırlattı; burada ikinci kez çağırmak yalnız aynı
            normalleşmiş şekli almak için, ek doğrulama değil. */
      billingSnapshot: normalizeBillingProfile(billingProfile),
    },
  });

  logger.info('[billing] abonelik checkout başlatıldı', { paymentId, workspaceId, packageId: pkg.id });
  return {
    payment: publicPayment(payment),
    package: { ...pkg },
    checkoutToken: checkout.checkoutToken,
    checkoutUrl: checkout.checkoutUrl,
    checkoutFormContent: checkout.checkoutFormContent,
  };
}

/* ═══════════ TEK ÇEKİM ÖDEMESİ (banka kartı yolu, 08-17) ═══════════
 *
 * Abonelik yolundan üç yapısal farkı var ve üçü de sessiz hata üretebilir:
 *
 *   1) TUTARI BİZ BİLDİRİYORUZ. Abonelikte tutar iyzico'daki plan
 *      referansından geliyordu; burada `basketItems`/`price` ile biz
 *      gönderiyoruz. Bu yüzden tutar TEK YERDEN (`config/plans.js`) okunuyor,
 *      çağıranda hesaplanmıyor: sapması doğrudan yanlış tahsilat demek.
 *
 *   2) YİNELENME YOK, SÜREYİ BİZ TUTUYORUZ. Sağlayıcı bir daha aramıyor.
 *      Ödeme onaylanınca `tekCekimSuresiniUzat` planı veriyor ve bitiş
 *      tarihini yazıyor; `planExpiry` süresi dolanı FREE'ye çekiyor.
 *
 *   3) MEVCUT ABONELİĞİ BOZMUYOR. Aboneliği olan workspace tek çekimle
 *      ödeyemez: iki yetki kaynağı aynı anda çalışsaydı hangisinin geçerli
 *      olduğu belirsizleşir ve iptal akışı sessizce delinirdi.
 */

/** Tek çekim ödemesini başlatır ve iyzico form içeriğini döner. */
export async function createOneTimeCheckout({ workspaceId, userId, packageId, billingProfile }) {
  const pkg = getOneTimePackage(packageId);
  if (!pkg || pkg.billingType !== 'ONE_TIME' || !pkg.plan) {
    throw new AppError('Geçersiz tek çekim paketi.', 400);
  }
  if (!workspaceId) throw new AppError('Workspace bulunamadı.', 403);

  const [workspace, user] = await Promise.all([
    prisma.workspace.findUnique({ where: { id: workspaceId }, select: { id: true, name: true, plan: true } }),
    prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, workspaceId: true } }),
  ]);
  if (!workspace) throw new AppError('Workspace bulunamadı.', 404);
  if (!user || user.workspaceId !== workspaceId) throw new AppError('Kullanıcı workspace ile eşleşmiyor.', 403);

  /* ⚠️⚠️ AKTİF ABONELİĞİ OLAN TEK ÇEKİMLE ÖDEYEMEZ. İki yetki kaynağı aynı anda
     çalışsaydı: abonelik iptal edilince plan düşer ama `planPaidUntil` hâlâ
     ileri bir tarih gösterir, ya da tersi. Hangisinin geçerli olduğu
     belirsizleşir ve iptal akışı sessizce delinir. */
  const abonelik = await prisma.billingSubscription.findUnique({ where: { workspaceId } });
  if (abonelik && !TERMINAL_ABONELIK_DURUMLARI.includes(String(abonelik.status || '').toUpperCase())) {
    throw new AppError('Bu workspace için aktif bir abonelik var; tek çekim ödeme yapılamaz.', 409);
  }

  /* ⚠️⚠️ SÜRESİ DOLMAMIŞ FARKLI PAKETİN ÜSTÜNE İKİNCİ PAKET SATILMIYOR
     (08-18 denetimi, ölçülmüş gelir kaybı). Tek çekimde SÜRE birikiyor ama
     yetkiyi belirleyen `planPackageId` tek bir skaler. Kapı olmadan şu hamle
     mümkündü: `seo-danismanlik-tek-yillik` (₺120.000, 12 ay, kısıtlı) al,
     sonra `kurumsal-danismanlik-tek-aylik` (₺20.000, 1 ay, geniş) al →
     ₺140.000 ödeyip 13 ay boyunca ₺260.000'lık hakkı kullan.

     ⚠️ KAPI ÖDEMEDEN ÖNCE, çünkü parayı alıp sonra "yetkiyi vermiyorum"
        demek dürüst değil. Callback tarafındaki `tekCekimSuresiniUzat` ikinci
        katman olarak duruyor (yarışta buraya uğramadan geçilirse).
     ⚠️ AYNI paketin yenilenmesi SERBEST: erken yenileyen müşteriyi engellemek
        tahsilatı kendi elimizle durdurmak olurdu.
     ⚠️ Süresi DOLMUŞ paket engel değil; çakışma yalnız süre devam ederken var. */
  const ws = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    select: { planPaidUntil: true, planPackageId: true },
  });
  const sureDevam = ws?.planPaidUntil instanceof Date && ws.planPaidUntil.getTime() > Date.now();
  if (sureDevam && ws.planPackageId && ws.planPackageId !== pkg.id) {
    throw new AppError(
      'Mevcut paketinizin süresi dolmadan farklı bir paket alınamaz. Paket değişikliği için destekle iletişime geçin.',
      409,
      { mevcutPaket: ws.planPackageId, istenenPaket: pkg.id, bitis: ws.planPaidUntil },
    );
  }

  const paymentId = newPaymentId();
  const checkout = await initializeIyzicoOneTimeCheckout({ paymentId, user, billingProfile, paket: pkg });

  const payment = await prisma.payment.create({
    data: {
      id: paymentId,
      workspaceId,
      provider: PROVIDER,
      providerRef: checkout.providerRef,
      packageId: pkg.id,
      billingType: 'ONE_TIME',
      /* ⚠️ BURADA `priceTRY` DOĞRU, `cekilenTutar`a GEREK YOK: tek çekimde
         giriş indirimi yok (o indirim aboneliğin ilk 3 ay kurgusuna bağlı) ve
         iyzico'ya tutarı biz gönderiyoruz, tam olarak bu sayıyı. Abonelik
         tarafındaki düzeltmeyi buraya da taşımaya çalışan biri, olmayan bir
         indirimi uygulamış olur. */
      amount: formatTRY(pkg.priceTRY),
      currency: 'TRY',
      /* ⚠️ Abonelik yolundakiyle aynı gerekçe: fatura kesmek için satış
         anındaki müşteri bilgisi gerekiyor. */
      billingSnapshot: normalizeBillingProfile(billingProfile),
      status: 'PENDING',
      rawPayload: checkout.raw,
    },
  });

  logger.info('[billing] tek çekim checkout başlatıldı', { paymentId, workspaceId, packageId: pkg.id });
  return {
    payment: publicPayment(payment),
    package: { ...pkg },
    checkoutToken: checkout.checkoutToken,
    checkoutFormContent: checkout.checkoutFormContent,
  };
}

/**
 * Ek kredi ödemesinin callback tamamlaması.
 *
 * ⚠️⚠️ PLAN SAĞLAMA ZİNCİRİNE HİÇ GİRMİYOR: `planGranted` yazılmıyor,
 *    `tekCekimSuresiniUzat` çağrılmıyor, `planPackageId` değişmiyor. Tek
 *    yaptığı bakiyeye kredi eklemek.
 * ⚠️ YARIŞ KAPISI AYNI DESEN: `updateMany` ile PENDING|FAILED -> PAID tek
 *    yönlü geçiş; kazanan koşu krediyi yazıyor. İki paralel callback'in
 *    ikisinin de kredi yazması, tek çekim tarafında ölçülmüş "her koşu bir ay
 *    daha ekliyor" hatasının kredi ikizi olurdu.
 * ⚠️ TUTAR DOĞRULAMASI ÜST FONKSİYONDA ZATEN YAPILDI (katalog fiyatıyla
 *    karşılaştırma); buraya gelindiyse ödenen tutar doğru.
 */
async function krediCallbackiniTamamla(payment, sonuc, paket) {
  const beklenen = Number(paket.priceTRY);
  const odenen = Number(sonuc?.paidPrice ?? sonuc?.price ?? NaN);
  if (!Number.isFinite(odenen) || odenen + 0.01 < beklenen) {
    logger.error('[billing] kredi ödemesinde tutar eksik, kredi YÜKLENMEDİ', {
      paymentId: payment.id, beklenen, odenen,
    });
    return { payment: publicPayment(payment), failed: true, reason: 'tutar eksik' };
  }

  const islem = await prisma.$transaction(async (tx) => {
    const gecis = await tx.payment.updateMany({
      where: { id: payment.id, status: { in: ['PENDING', 'FAILED'] } },
      data: { status: 'PAID', paidAt: new Date(), rawPayload: sonuc },
    });
    if (gecis.count !== 1) return { kazandi: false };
    const kredi = await krediOdemesiniIsle({ ...payment, id: payment.id }, { db: tx });
    return { kazandi: true, kredi, guncel: await tx.payment.findUnique({ where: { id: payment.id } }) };
  });

  if (!islem.kazandi) {
    const mevcut = await prisma.payment.findUnique({ where: { id: payment.id } });
    return { payment: publicPayment(mevcut), alreadyProcessed: true, krediPaketi: true };
  }
  return {
    payment: publicPayment(islem.guncel),
    krediPaketi: true,
    kredi: islem.kredi?.kredi ?? paket.kredi,
    bakiye: islem.kredi?.bakiye ?? null,
  };
}

/**
 * EK KREDİ CHECKOUT'U — plan satmayan tek çekim.
 *
 * ⚠️⚠️ `createOneTimeCheckout`TAN AYRI VE AYRI KALMALI. O yolun üç kapısı
 *    (aktif abonelik yasağı, paket çakışması, plan kademesi) kredi satışında
 *    YANLIŞ olurdu: kredisi biten müşteri TAM OLARAK abone olan müşteri ve o
 *    kapı onu ödeme yapmaktan alıkoyardı. Kredi paketi plana hiç dokunmuyor,
 *    yani çakışacak bir şey de yok.
 * ⚠️ Sağlayıcı ucu AYNI (`initializeIyzicoOneTimeCheckout`): iyzico tarafında
 *    bu da tek çekim bir üründür, ayrışan yalnız bizim tarafımızdaki anlamı.
 */
export async function createKrediCheckout({ workspaceId, userId, packageId, billingProfile }) {
  const paket = krediPaketiCoz(packageId);
  if (!workspaceId) throw new AppError('Workspace bulunamadı.', 403);

  const user = await prisma.user.findUnique({
    where: { id: userId }, select: { id: true, email: true, workspaceId: true },
  });
  if (!user || user.workspaceId !== workspaceId) throw new AppError('Kullanıcı workspace ile eşleşmiyor.', 403);

  const paymentId = newPaymentId();
  const checkout = await initializeIyzicoOneTimeCheckout({ paymentId, user, billingProfile, paket });
  const payment = await krediCheckoutKaydiAc({
    paymentId, workspaceId, paket,
    providerRef: checkout.providerRef,
    billingProfile,
    raw: checkout.raw,
  });

  logger.info('[billing] kredi checkout başlatıldı', { paymentId, workspaceId, packageId: paket.id });
  return {
    payment: publicPayment(payment),
    package: { ...paket },
    checkoutToken: checkout.checkoutToken,
    checkoutFormContent: checkout.checkoutFormContent,
  };
}

/**
 * Tek çekim callback'ini işler: sonucu SAĞLAYICIDAN doğrular, planı verir.
 *
 * ⚠️⚠️ CALLBACK GÖVDESİNE GÜVENİLMİYOR. Tarayıcıdan dönen veri kullanıcının
 *    elinde; "ödendi" bilgisini oradan okumak, ödemeden plan almanın yolu
 *    olurdu. Durum daima `retrieveIyzicoOneTimeCheckout` ile sorulur.
 *
 * ⚠️⚠️ İDEMPOTENT. Kullanıcı callback sayfasını yenilerse ya da sağlayıcı aynı
 *    bildirimi tekrar gönderirse süre İKİ KEZ uzamamalı. Kapı `Payment.status`:
 *    zaten `PAID` olan kayıt için hiçbir şey yapılmıyor. `providerRef` benzersiz
 *    olduğu için yarış hâlinde de tek satır var.
 */
export async function processOneTimeCallback({ token }) {
  const providerRef = String(token || '').trim();
  if (!providerRef) throw new AppError('Ödeme tokenı eksik.', 400);

  const payment = await prisma.payment.findUnique({ where: { providerRef } });
  if (!payment) throw new AppError('Ödeme kaydı bulunamadı.', 404);
  if (payment.billingType !== 'ONE_TIME') throw new AppError('Bu ödeme tek çekim değil.', 409);

  /* İdempotency kapısı: ikinci çağrı hiçbir şey değiştirmiyor. */
  if (payment.status === 'PAID') {
    return { payment: publicPayment(payment), alreadyProcessed: true };
  }

  const sonuc = await retrieveIyzicoOneTimeCheckout({ token: providerRef });
  const basarili = String(sonuc?.paymentStatus || '').toUpperCase() === 'SUCCESS'
    && String(sonuc?.status || '').toLowerCase() === 'success';

  if (!basarili) {
    /* ⚠️⚠️ FAILED YAZIMI DA KOŞULLU (08-28 denetim bulgusu, ölçülmüş para kaybı).
       Bu satır `prisma.payment.update` ile FAILED'i KOŞULSUZ yazıyordu, oysa
       aşağıdaki başarı geçişi yalnız PENDING kabul ediyordu. Callback ucu kimlik
       doğrulamasız (iyzico çağırabilsin diye, bilinçli) ve `checkoutToken`
       istemciye dönüyor; yani ödeme tamamlanmadan tetiklenen TEK bir erken
       callback satırı FAILED'e yakıyordu. Sonra müşteri gerçekten ödüyor, para
       çekiliyor, ikinci callback geliyor ve `updateMany({status:'PENDING'})`
       count 0 dönüyor: plan verilmiyor, fatura açılmıyor, onay e-postası
       gitmiyor. Hiçbir yerde hata görünmüyor, yalnız para gidiyor.
       Kapı artık iki yönlü: FAILED YALNIZ PENDING satıra yazılır (burası),
       başarı geçişi ise FAILED'ten de kabul edilir (aşağıda, ileri yön). */
    const damga = await prisma.payment.updateMany({
      where: { id: payment.id, status: 'PENDING' },
      data: { status: 'FAILED', rawPayload: sonuc },
    });
    /* ⚠️ Sağlayıcı hatasını YUTMA: iyzico'nun kendi kodu ve mesajı log'a düşsün.
       08-13'te `errorCode` hiçbir yere yazılmadığı için checkout arızası
       günlerce yanlış katmanda arandı; Sentry yalnız genel mesajı gösteriyordu. */
    logger.warn('[billing] tek çekim başarısız', {
      paymentId: payment.id,
      paymentStatus: sonuc?.paymentStatus,
      errorCode: sonuc?.errorCode,
      errorMessage: sonuc?.errorMessage || null,
      damgalandi: damga.count === 1,
    });
    if (damga.count !== 1) {
      /* Satır PENDING değildi. İki hâl var ve ikisi de "başarısız" DEĞİL:
         ya paralel bir koşu PAID yaptı (bu yanıtın müşteriye ödemesi başarısız
         demesi yanlış olurdu), ya da satır zaten FAILED (tekrar). */
      const mevcut = await prisma.payment.findUnique({ where: { id: payment.id } });
      if (mevcut?.status === 'PAID') {
        logger.warn('[billing] başarısız callback PAID satırı bozmadı', { paymentId: payment.id });
        return { payment: publicPayment(mevcut), alreadyProcessed: true };
      }
    }
    return { payment: null, failed: true, reason: sonuc?.errorMessage || null };
  }

  /* ⚠️⚠️ EK KREDİ ÖDEMESİ BU YOLDAN AYRILIYOR (2026-10-02). Kredi paketleri de
     `ONE_TIME` ve aynı callback'e düşüyor, ama `getOneTimePackage` onları
     tanımıyor (ayrı katalog) ve aşağıdaki plan sağlama zinciri onlara
     UYGULANMAMALI: kredi paketinin kademesi yok, süresi yok, paket kimliği
     yazılmamalı. Ayrım burada yapılmazsa ya 409 "katalogda yok" dönerdi ya da
     ₺2.500 ödeyen müşteri PRO kademesine çıkardı. */
  const krediPaketi = getKrediPaketi(payment.packageId);
  if (krediPaketi) return krediCallbackiniTamamla(payment, sonuc, krediPaketi);

  const pkg = getOneTimePackage(payment.packageId);
  if (!pkg) throw new AppError('Ödeme paketi katalogda yok.', 409, { packageId: payment.packageId });

  /* ⚠️ TAHSİL EDİLEN TUTAR KATALOGLA KARŞILAŞTIRILIYOR. Sağlayıcıdan dönen
     `paidPrice` beklenenden düşükse plan VERİLMİYOR: tutarı istemci tarafından
     değiştirilebilen bir akışta bu tek savunma. */
  const beklenen = Number(pkg.priceTRY);
  const odenen = Number(sonuc?.paidPrice ?? sonuc?.price ?? NaN);
  if (!Number.isFinite(odenen) || odenen + 0.01 < beklenen) {
    /* ⚠️ Yukarıdaki FAILED yazımıyla AYNI koşullu kapı ve aynı gerekçe: PAID bir
       satır geriye çevrilmiyor, PENDING olmayan satıra dokunulmuyor.
       ⚠️ TUTAR DOĞRULAMASI GEVŞETİLMEDİ: eksik ödemede plan yine VERİLMİYOR ve
          409 fırlıyor; değişen tek şey hangi satıra damga vurulduğu. */
    const damga = await prisma.payment.updateMany({
      where: { id: payment.id, status: 'PENDING' },
      data: { status: 'FAILED', rawPayload: sonuc },
    });
    logger.error('[billing] tek çekim TUTAR UYUŞMUYOR, plan verilmedi', {
      paymentId: payment.id, beklenen, odenen, damgalandi: damga.count === 1,
    });
    throw new AppError('Ödeme tutarı beklenenle uyuşmuyor.', 409);
  }

  /* ⚠️⚠️ KOŞULLU GEÇİŞ, KOŞULSUZ `update` DEĞİL (08-18, ölçülmüş para kaybı).
     Yukarıdaki `status === 'PAID'` kapısı TEK BAŞINA YETMİYOR: okuma ile yazma
     arasında sağlayıcıya bir HTTP turu var ve yarış penceresi o kadar geniş.
     Ölçülen: aynı jetonla 5 paralel callback → 5 AY eklendi. Uç kimlik
     kapısının üstünde (iyzico çağırabilsin diye) ve `checkoutToken` istemciye
     dönüyor, yani müşteri bunu kendisi tetikleyebiliyordu; kötü niyet bile
     gerekmiyor, sağlayıcının callback'i tekrar göndermesi yeterli.

     Kapı `updateMany` + `count === 1`: PENDING'den PAID'e geçişi yalnız BİR
     koşu kazanıyor, plan uzatması yalnız o dalda çağrılıyor. Aynı desen
     abonelik kardeşinde (`provisionSubscriptionCheckout`) zaten vardı; tek
     çekim yolu eklenirken alınmamıştı. */
  /* ⚠️⚠️ DURUM GEÇİŞİ VE PLAN VERME TEK İŞLEMDE (2026-08-22 denetim bulgusu).
     İkisi AYRI yazmaydı ve arada işlem yoktu. İlki commit olup ikincisi
     patlarsa (P2034 write conflict, bağlantı kopması, deploy sırasında
     konteynerin yeniden başlaması) kayıt KURTARILAMAZ duruma kilitleniyordu:
       Payment  : PAID, ₺10.000, planGranted PRO, paidAt dolu
       Workspace: plan FREE, planPaidUntil null
       tekrar callback -> `alreadyProcessed: true` (idempotency kapısı erken
       döndüğü için tekrar denemek YAPISAL OLARAK İMKÂNSIZ)
       fatura kaydı: 0  (yani "bekleyen faturalar" listesinde bile görünmüyor)
     P2034 bu üründe düzenli: `usageService` onu belgeliyor ve üç kez deniyor.
     Abonelik kardeşi (`provisionSubscriptionCheckout`) her şeyi zaten
     `$transaction` içine alıyordu; asimetri buradaydı.
     ⚠️ Fatura ve e-posta İŞLEMİN DIŞINDA kalıyor (aşağıda): ikisi de ağ işi ve
        işlemi uzatmaları kilit süresini büyütürdü; hataları zaten yutuluyor. */
  const islem = await prisma.$transaction(async (tx) => {
    /* ⚠️⚠️ `FAILED` DE KABUL EDİLİYOR, YALNIZ `PENDING` DEĞİL (08-28 bulgusu).
       Erken/geçersiz bir callback satırı FAILED'e yakmış olabiliyordu ve o
       satırdan geri dönüş yolu yoktu: müşteri sonra gerçekten ödese bile geçiş
       count 0 döner, plan verilmez, fatura açılmaz, e-posta gitmez. Ödenmiş
       paranın plana dönüşmesi FAILED'ten de mümkün olmalı.
       ⚠️ İDEMPOTENCY KAPISI YİNE `PAID`: listede PAID YOK, yani plan ikinci kez
          verilemez ve süre iki kez uzayamaz (08-18'de ölçülen 5 paralel callback
          = 5 ay hatası açılmıyor). Geçiş TEK YÖNLÜ: PENDING|FAILED -> PAID. */
    const gecis = await tx.payment.updateMany({
      where: { id: payment.id, status: { in: ['PENDING', 'FAILED'] } },
      data: { status: 'PAID', paidAt: new Date(), planGranted: pkg.plan, rawPayload: sonuc },
    });
    if (gecis.count !== 1) return { kazandi: false };
    /* ⚠️ YALNIZ YARIŞI KAZANAN DALDA. Yukarıdaki `count !== 1` erken dönüşü
       olmasaydı bu satır her paralel koşuda çalışır ve her biri bir ay daha
       eklerdi; ölçülen hatanın kaynağı tam olarak buydu.
       ⚠️⚠️ `packageId` İLETİLMEK ZORUNDA (birleştirmede kaybolmasın). Yalnız plan
          ve süre yazsaydık müşteri kademenin TAMAMINI alırdı; paket kısıtı
          (`limitler`) yetki hesabına ancak bu kimlik üzerinden giriyor. İki ayrı
          dalda ölçülmüş iki ayrı hata burada BİRLEŞİYOR: yarış kapısı "kaç kez"
          sorusunu, paket kimliği "hangi yetkiyle" sorusunu çözüyor. */
    await tekCekimSuresiniUzat(payment.workspaceId, {
      plan: pkg.plan, ayAdedi: pkg.ayAdedi, packageId: pkg.id,
    }, { db: tx });
    /* ⚠️⚠️ KREDİ DE AYNI YARIŞ KAPISININ İÇİNDE (2026-10-02). Dışarı alınsaydı
       paralel callback'lerin her biri bir kez daha kredi yazardı; süre
       tarafında ölçülmüş hatanın (her koşu bir ay daha ekliyor) kredi
       ikizi. `ayAdedi` geçiliyor: 12 aylık tek çekim 12 aylık krediyi PEŞİN
       alıyor, çünkü tek çekimde ay başlarını yürütecek bir sinyal yok
       (gerekçenin tamamı `krediYenileme.js` içinde). */
    await paketKredisiVer(payment.workspaceId, {
      plan: pkg.plan, packageId: pkg.id, ayAdedi: pkg.ayAdedi, paymentId: payment.id,
    }, { db: tx });
    const taze = await tx.payment.findUnique({ where: { id: payment.id } });
    return { kazandi: true, guncel: taze };
  });

  if (!islem.kazandi) {
    /* Yarışı başka bir koşu kazandı. Plan zaten verildi; burada HİÇBİR ŞEY
       yapılmıyor ve çağıran için sonuç idempotent tekrar. */
    const mevcut = await prisma.payment.findUnique({ where: { id: payment.id } });
    logger.info('[billing] tek çekim callback yarışı kaybedildi, plan tekrar verilmedi', {
      paymentId: payment.id, durum: mevcut?.status,
    });
    return { payment: mevcut ? publicPayment(mevcut) : null, alreadyProcessed: true, durum: mevcut?.status || null };
  }

  const guncel = islem.guncel;
  /* ⚠️ Fatura kaydı planı verdikten SONRA ve hatası yutuluyor: fatura takibi
     ödeme akışını bozmamalı. Para alındı, plan verildi; burada bir sorun
     olursa operatör eksik faturayı bekleyenler listesinde görür. */
  await faturaKaydiAc(guncel);
  /* ⚠️ Fatura kaydıyla AYNI kural: hatası yutuluyor, ödeme akışı etkilenmiyor. */
  await odemeOnayiGonder(guncel);

  logger.info('[billing] tek çekim tamamlandı, plan verildi', {
    paymentId: payment.id, workspaceId: payment.workspaceId,
    plan: pkg.plan, ayAdedi: pkg.ayAdedi, packageId: pkg.id,
  });
  return { payment: publicPayment(guncel), alreadyProcessed: false };
}

async function provisionSubscriptionCheckout(providerRef, result) {
  return prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({ where: { providerRef } });
    if (!payment) throw new AppError('Ödeme kaydı bulunamadı.', 404);
    if (payment.status === 'PAID') return { payment, provisioned: false, idempotentReplay: true };
    if (payment.status === 'FAILED') throw new AppError('Başarısız abonelik sonradan işlenemez.', 409);

    const pkg = getAnyPackage(payment.packageId);
    const data = result?.data;
    if (!pkg || pkg.billingType !== 'SUBSCRIPTION' || !data?.referenceCode) {
      throw new AppError('Abonelik sonucu ödeme paketiyle eşleşmiyor.', 409);
    }
    if (result.conversationId && result.conversationId !== payment.id) {
      throw new AppError('Abonelik sonucu ödeme kaydıyla eşleşmiyor.', 400);
    }
    if (data.subscriptionStatus !== 'ACTIVE') {
      throw new AppError(`Abonelik aktif değil (${data.subscriptionStatus || 'UNKNOWN'}).`, 409);
    }

    /* ——— DENEME SÜRESİ (2026-09-19) ———
       ⚠️⚠️ DENEMEDE PARA ÇEKİLMİYOR AMA ABONELİK ACTIVE OLUYOR. iyzico, planda
          `trialPeriodDays` varsa aboneliği hemen ACTIVE yapıyor ve ilk siparişi
          deneme bitince oluşturuyor. Bu satırdan önceki kod, ACTIVE gördüğü an
          ödemeyi KOŞULSUZ `PAID` yazıyordu; deneme açıldığında bunun anlamı
          şuydu: hiç çekilmemiş bir tutar için ödeme kaydı, ÜSTÜNE fatura kaydı
          ve "ödemeniz alındı" e-postası. Yani müşteriye almadığımız paranın
          faturası.
       ⚠️ Plan erişimi YİNE AÇILIYOR (aşağıdaki `abonelikDevraldi` değişmedi):
          deneme zaten ürünü kullandırmak için var.
       ⚠️ İLK GERÇEK ÇEKİM AYRI BİR SATIR olacak: deneme bitince iyzico
          `subscription.order.success` gönderiyor ve o yol `orderReferenceCode`
          ile YENİ bir Payment açıp PAID yazıyor, faturayı orada kesiyoruz.
          Bu satırı sonradan PAID'e çevirmeye çalışma, iki ayrı olay. */
    const deneme = abonelikDenemesi(data);
    const yeniDurum = deneme.denemede ? 'TRIAL' : 'PAID';

    const transition = await tx.payment.updateMany({
      where: { id: payment.id, status: 'PENDING' },
      data: {
        status: yeniDurum,
        planGranted: pkg.plan,
        rawPayload: result,
        /* ⚠️ `paidAt` DENEMEDE NULL: ödeme anı yok. Doldurulursa ciro
           raporları ve fatura bekleyenler listesi bu satırı ödenmiş sayar. */
        paidAt: deneme.denemede ? null : new Date(),
      },
    });
    if (transition.count !== 1) {
      const current = await tx.payment.findUnique({ where: { id: payment.id } });
      return { payment: current, provisioned: false, idempotentReplay: current?.status === 'PAID' };
    }

    const subscriptionData = {
      provider: PROVIDER,
      packageId: pkg.id,
      plan: pkg.plan,
      status: data.subscriptionStatus,
      subscriptionReferenceCode: data.referenceCode,
      customerReferenceCode: data.customerReferenceCode || null,
      pricingPlanReferenceCode: data.pricingPlanReferenceCode || pricingPlanReference(pkg),
      rawPayload: result,
      startedAt: dateFromEpoch(data.startDate),
      endAt: dateFromEpoch(data.endDate),
      /* Deneme bitişi = ilk çekim anı. Deneme yoksa null (bugünkü abonelikler). */
      trialEndsAt: deneme.bitis,
      canceledAt: null,
    };
    const existing = await tx.billingSubscription.findUnique({ where: { workspaceId: payment.workspaceId } });
    if (existing) await tx.billingSubscription.update({ where: { workspaceId: payment.workspaceId }, data: subscriptionData });
    else await tx.billingSubscription.create({ data: { workspaceId: payment.workspaceId, ...subscriptionData } });

    /* ⚠️ Yalnız `plan` yazmak YETMİYOR: önce tek çekim yapmış müşteride
       `planSource`/`planPaidUntil` geride kalıyor ve süre bitirici ödeyen
       aboneyi FREE'ye düşürüyordu. Alan listesi tek yerde (`planExpiry`). */
    const workspace = await abonelikDevraldi(payment.workspaceId, { plan: pkg.plan }, { db: tx });
    /* ⚠️⚠️ ABONELİKTE DE KREDİ YÜKLENİYOR, aynı işlemde. Yüklenmezse abone
       olan müşteri ödediği ayın kredisini alamaz ve ilk ölçümünü yapamaz.
       ⚠️ DENEMEDE DE YÜKLENİYOR ve bu bilinçli: 7 günlük denemenin amacı
          ürünü çalıştırmak, kredisiz bir deneme hiçbir şey göstermiyor. Para
          çekilmeden verilen kredi bir maliyet; tavanı paketin aylık kredisi,
          yani en fazla bir aylık. */
    await paketKredisiVer(payment.workspaceId, {
      plan: pkg.plan, packageId: pkg.id, ayAdedi: 1, paymentId: payment.id,
    }, { db: tx });
    return {
      payment: await tx.payment.findUnique({ where: { id: payment.id } }),
      workspace,
      provisioned: true,
      /* Çağıran bu bayrağa bakıp fatura + "ödemeniz alındı" e-postasını
         ATLIYOR. Deneme için ayrı bir bilgilendirme gidiyor. */
      trial: deneme.denemede,
      trialEndsAt: deneme.bitis,
      idempotentReplay: false,
    };
  });
}

export async function processIyzicoCallback({ token }) {
  const cleanToken = String(token || '').trim();
  if (!cleanToken) throw new AppError('Abonelik tokenı eksik.', 400);
  const payment = await prisma.payment.findUnique({ where: { providerRef: cleanToken } });
  if (!payment) throw new AppError('Ödeme kaydı bulunamadı.', 404);
  const pkg = getAnyPackage(payment.packageId);
  if (!pkg || pkg.billingType !== 'SUBSCRIPTION') throw new AppError('Geçersiz abonelik ödemesi.', 409);

  const result = await retrieveIyzicoSubscriptionCheckout({ token: cleanToken });
  const provisioned = await provisionSubscriptionCheckout(cleanToken, result);
  /* ⚠️ İŞLEMİN (transaction) DIŞINDA, bilerek. `faturaKaydiAc` hatasını
     yutuyor ve bu ancak işlem dışında anlamlı: içeride yutulan bir hata bile
     işlemi kirletebilir, üstelik fatura kaydı ödeme sağlamasının parçası
     değil. Kayıt açılamazsa ödeme yine geçerli, operatör eksik faturayı
     bekleyenler listesinde görür. */
  /* ⚠️⚠️ DENEMEDE FATURA YOK, "ÖDEMENİZ ALINDI" E-POSTASI YOK (2026-09-19).
     Para çekilmedi; fatura kesmek yasal olarak yanlış, onay e-postası ise
     düpedüz yalan olurdu. İkisi de ilk gerçek çekimde (deneme bitişi
     webhook'u) kendiliğinden oluyor, çünkü o yol AYRI bir Payment satırını
     PAID yapıyor.
     ⚠️ Bunun yerine denemenin başladığını ve İLK ÇEKİMİN NE ZAMAN olacağını
        söyleyen bir bilgilendirme gidiyor: müşteri kartını verdi, ne zaman
        para çıkacağını bilmek hakkı. */
  if (provisioned?.provisioned && provisioned.payment) {
    if (provisioned.trial) {
      await denemeBasladiBildir(provisioned.payment, provisioned.trialEndsAt);
    } else {
      await faturaKaydiAc(provisioned.payment);
      await odemeOnayiGonder(provisioned.payment);
    }
  }
  return {
    ...provisioned,
    payment: provisioned.payment ? publicPayment(provisioned.payment) : null,
    paymentStatus: result.data?.subscriptionStatus || 'UNKNOWN',
    verifiedByRetrieve: true,
  };
}

/** Erişim KAYBETTİREN (terminal) Iyzico abonelik durumları. */
export const TERMINAL_SUBSCRIPTION_STATUSES = new Set(['CANCELED', 'UNPAID', 'EXPIRED']);

/**
 * Workspace planını ABONELİĞİN durumuna göre çözer — tek bir order event'inin
 * başarı/başarısızlığına DEĞİL. Iyzico bir yenileme ödemesi takılınca aboneliği bir
 * süre `ACTIVE` tutar (otomatik retry / dunning); bu grace penceresinde
 * `subscription.order.failure` gelse bile müşteri planını KAYBETMEMELİDİR.
 * - `ACTIVE`                       → paket planı (ver/koru)
 * - `CANCELED`/`UNPAID`/`EXPIRED`  → `'FREE'` (terminal → erişim iptal)
 * - `PENDING`/boş/bilinmeyen        → `null` = planı DEĞİŞTİRME (mevcut erişim korunur)
 * @param {string} subscriptionStatus  Iyzico `detail.subscriptionStatus`
 * @param {string} packagePlan         katalog paketinin planı (PRO/AGENCY)
 * @returns {string|null}  yeni plan veya null (dokunma)
 */
export function resolveSubscriptionPlan(subscriptionStatus, packagePlan) {
  const status = String(subscriptionStatus || '').toUpperCase();
  if (status === 'ACTIVE') return packagePlan;
  if (TERMINAL_SUBSCRIPTION_STATUSES.has(status)) return 'FREE';
  return null;
}

export async function processIyzicoSubscriptionWebhook({ payload, signature }) {
  if (!verifySubscriptionWebhookSignature(payload, signature)) {
    throw new AppError('Geçersiz abonelik bildirimi imzası.', 401);
  }
  const eventType = String(payload.iyziEventType || '');
  if (!['subscription.order.success', 'subscription.order.failure'].includes(eventType)) {
    throw new AppError('Desteklenmeyen abonelik bildirimi.', 400);
  }

  const subscription = await prisma.billingSubscription.findUnique({
    where: { subscriptionReferenceCode: payload.subscriptionReferenceCode },
  });
  if (!subscription) throw new AppError('Abonelik kaydı bulunamadı.', 404);

  const detailResult = await retrieveIyzicoSubscriptionDetail({
    subscriptionReferenceCode: payload.subscriptionReferenceCode,
  });
  const detail = detailResult?.data || {};
  const success = eventType === 'subscription.order.success' && detail.subscriptionStatus === 'ACTIVE';

  const sonuc = await prisma.$transaction(async (tx) => {
    const existingPayment = await tx.payment.findUnique({ where: { providerRef: payload.orderReferenceCode } });
    /* ⚠️⚠️ İDEMPOTENCY ANAHTARI ARTIK SONUCU DA AYIRIYOR (08-28 bulgusu; CONTEXT
       kaydında (b) şıkkı olarak açık bırakılmıştı). Eski hâl `existingPayment`
       bulunca KOŞULSUZ erken dönüyordu, yani aynı `orderReferenceCode` için gelen
       İKİNCİ olay her zaman yutuluyordu. iyzico dunning'de tam bunu yapıyor:
       önce `subscription.order.failure`, retry tahsil edince AYNI sipariş için
       `subscription.order.success`. Ölçülen sonuç: Payment FAILED kalıyor,
       `billingSubscription` güncellenmiyor, plan yazılmıyor, fatura AÇILMIYOR,
       onay e-postası GİTMİYOR ve `FAILED_PAYMENT_SPIKE` monitörü şişiyor.
       Yeni kural: kapı `PAID`de kapalı (plan/fatura ikinci kez üretilmesin),
       FAILED satır ise İLERİ geçişe açık. */
    if (existingPayment?.status === 'PAID') {
      return { payment: existingPayment, provisioned: false, idempotentReplay: true };
    }
    if (existingPayment && !success) {
      /* Başarısız olayın tekrarı: satır zaten FAILED, değişecek bir şey yok.
         ⚠️ Abonelik durumunu burada GÜNCELLEMİYORUZ; ilk olay zaten yazdı ve
            aynı bildirimin tekrarı yeni bilgi taşımıyor. */
      return {
        payment: existingPayment, provisioned: false, failed: true, idempotentReplay: true,
      };
    }
    const pkg = getAnyPackage(subscription.packageId);
    if (!pkg || pkg.billingType !== 'SUBSCRIPTION') throw new AppError('Abonelik paketi katalogda bulunamadı.', 409);

    /* ⚠️⚠️ ÇEKİLEN TUTAR. Yenileme dönemlerinde abonelik giriş planında da
       olabilir liste planında da (`abonelikYukseltme` 3. aydan sonra taşıyor);
       hangisindeyse tutar odur. Sabit `priceTRY` yazmak, ilk üç dönemde deftere
       ödenmemiş bir tutar yazmaktı.
       ⚠️ Referans önce sağlayıcının döndürdüğü detaydan, yoksa bizim
          sakladığımız abonelik satırından okunuyor. */
    const tutar = formatTRY(cekilenTutar(
      pkg,
      detail.pricingPlanReferenceCode || subscription.pricingPlanReferenceCode,
    ));

    /* ⚠️⚠️ İLERİ GEÇİŞ YALNIZ BU ABONELİĞE AİT SATIRDA. `Payment.providerRef`
       TÜM ödemelerde tekil (tek çekim jetonu da aynı kolonda duruyor), yani
       kuramsal bir çakışmada bu yol bir TEK ÇEKİM satırını abonelik ödemesine
       çevirebilirdi. Tek çekim kardeşi de aynı kapıyı taşıyor
       (`billingType !== 'ONE_TIME'` -> 409). Eşleşmiyorsa DOKUNMUYORUZ. */
    const ileriGecisUygun = Boolean(existingPayment)
      && existingPayment.billingType === 'SUBSCRIPTION'
      && existingPayment.workspaceId === subscription.workspaceId;
    if (existingPayment && !ileriGecisUygun) {
      logger.error('[billing] yenileme sipariş referansı BAŞKA bir ödemeye ait, dokunulmadı', {
        providerRef: payload.orderReferenceCode,
        satirTuru: existingPayment.billingType,
        satirWorkspace: existingPayment.workspaceId,
        abonelikWorkspace: subscription.workspaceId,
      });
      return { payment: existingPayment, provisioned: false, idempotentReplay: true };
    }

    let payment;
    if (existingPayment) {
      /* FAILED -> PAID İLERİ GEÇİŞİ (dunning retry tahsil etti).
         ⚠️ KOŞULLU `updateMany`, koşulsuz `update` DEĞİL: iki webhook aynı anda
            düşerse yalnız bir koşu kazanmalı, yoksa fatura ve onay e-postası
            ikilenir (aynı desen tek çekim callback'inde de var).
         ⚠️ Tutar da yeniden yazılıyor: başarısız dönemle başarılı dönem arasında
            abonelik giriş planından liste planına taşınmış olabilir; deftere
            gerçekten çekilen tutar yazılmalı. */
      const gecis = await tx.payment.updateMany({
        where: { id: existingPayment.id, status: { in: ['PENDING', 'FAILED'] } },
        data: {
          status: 'PAID',
          planGranted: pkg.plan,
          amount: tutar,
          rawPayload: { webhook: payload, detail: detailResult },
          paidAt: new Date(),
        },
      });
      if (gecis.count !== 1) {
        const guncel = await tx.payment.findUnique({ where: { id: existingPayment.id } });
        logger.warn('[billing] yenileme ileri geçişi yarışı kaybedildi', {
          providerRef: payload.orderReferenceCode, durum: guncel?.status || null,
        });
        return { payment: guncel, provisioned: false, idempotentReplay: true };
      }
      payment = await tx.payment.findUnique({ where: { id: existingPayment.id } });
      logger.warn('[billing] başarısız yenileme SONRADAN tahsil edildi, ödeme PAID yapıldı', {
        providerRef: payload.orderReferenceCode,
        workspaceId: subscription.workspaceId,
        packageId: pkg.id,
      });
    } else {
      payment = await tx.payment.create({
        data: {
          id: newPaymentId(),
          workspaceId: subscription.workspaceId,
          provider: PROVIDER,
          providerRef: payload.orderReferenceCode,
          packageId: pkg.id,
          billingType: 'SUBSCRIPTION',
          amount: tutar,
          currency: 'TRY',
          status: success ? 'PAID' : 'FAILED',
          planGranted: success ? pkg.plan : null,
          rawPayload: { webhook: payload, detail: detailResult },
          paidAt: success ? new Date() : null,
        },
      });
    }
    await tx.billingSubscription.update({
      where: { subscriptionReferenceCode: payload.subscriptionReferenceCode },
      data: {
        status: detail.subscriptionStatus || (success ? 'ACTIVE' : 'UNPAID'),
        rawPayload: detailResult,
        endAt: dateFromEpoch(detail.endDate),
        canceledAt: detail.subscriptionStatus === 'CANCELED' ? new Date() : null,
      },
    });
    // Plan erişimi aboneliğin GERÇEK durumuna bağlıdır (grace/dunning) — tek order
    // event'ine değil. Yenileme takılıp abonelik hâlâ ACTIVE ise plan KORUNUR; yalnız
    // terminal durumda (CANCELED/UNPAID/EXPIRED) FREE'ye düşülür. Payment yine FAILED.
    const nextPlan = resolveSubscriptionPlan(detail.subscriptionStatus, pkg.plan);
    /* ⚠️⚠️ GEÇERLİ TEK ÇEKİM ÖDEMESİ PLANI KORUR (2026-08-22 denetim bulgusu).
       Bu satır planı KOŞULSUZ yazıyordu ve ölçülen sonuç "para alındı, yetki
       geri alındı" idi:
         1) müşteri aboneliği iptal eder (kart abonelikte geçmiyor)
         2) aynı gün ₺10.000 tek çekim öder  -> plan PRO, planSource ONE_TIME
         3) terminal aboneliğin dönem sonu webhook'u gelir -> plan FREE
       `Payment` satırı `ONE_TIME / PAID` olarak durur ve geri dönüş yolu YOK:
       `suresiDolanPlanlariDusur` yetkiyi genişletmiyor. Müşteri ödediği ay
       boyunca FREE kalıyordu ve delik, tek çekim yolunun VAR OLMA SEBEBİ olan
       müşteri profilinin tam ortasındaydı.
       Aynı sınıfın ters yönü 08-18'de `abonelikDevraldi` ile kapatılmıştı; bu
       onun eksik kalan simetrisi. */
    const mevcut = await tx.workspace.findUnique({ where: { id: subscription.workspaceId } });
    const korumali = tekCekimKorumasiVar(mevcut);
    if (korumali && nextPlan !== mevcut?.plan) {
      logger.warn('[billing] abonelik webhook planı YAZMADI: geçerli tek çekim ödemesi var', {
        workspaceId: subscription.workspaceId,
        abonelikDurumu: detail.subscriptionStatus,
        yazilacakti: nextPlan,
        korunanPlan: mevcut?.plan,
        planPaidUntil: mevcut?.planPaidUntil,
      });
    }
    const workspace = (nextPlan && !korumali)
      ? await tx.workspace.update({
          where: { id: subscription.workspaceId },
          data: { plan: nextPlan },
        })
      : mevcut;
    return { payment, workspace, provisioned: success, failed: !success, idempotentReplay: false };
  });

  /* ⚠️ İŞLEMİN DIŞINDA (checkout yolundakiyle aynı gerekçe). Yenileme
     dönemlerinin de faturası kesilmeli; yalnız ilk ödemeye fatura kaydı
     açsaydık 2. aydan itibaren her tahsilat sessizce faturasız kalırdı. */
  if (sonuc?.provisioned && sonuc.payment) {
    await faturaKaydiAc(sonuc.payment);
    /* ⚠️⚠️ `yenileme: true`: aboneliğini unutmuş müşteriye yalnız "ödemeniz
       alındı" demek yetmiyor, paranın NEDEN çekildiğini söylemek gerekiyor.
       Söylemezsek itiraz ve iade talebi üretir. */
    await odemeOnayiGonder(sonuc.payment, { yenileme: true });
  }
  return sonuc;
}

/* ═══════════ ABONELİK İPTALİ (08-18) ═══════════ */

/** İptal edilebilir sayılan abonelik durumları. */
const IPTAL_EDILEBILIR_DURUMLAR = new Set(['ACTIVE', 'PENDING', 'UNPAID']);

/**
 * Müşterinin kendi aboneliğini iptal etmesi.
 *
 * ⚠️⚠️ SIRA KRİTİK VE TERSİ ÇEVRİLEMEZ: ÖNCE SAĞLAYICI, SONRA YEREL KAYIT.
 *    Yerel satırı önce CANCELED yapsaydık ve iyzico çağrısı patlasaydı,
 *    müşteri panelde "iptal edildi" görürken kartından çekim devam ederdi ve
 *    bunu ancak ekstresinde fark ederdi. Bu, üründe yapılabilecek en sinsi
 *    hatalardan biri: hiçbir yerde hata görünmüyor, yalnız para gidiyor.
 *    Aynı ders `services/billing/planLimits.js` operatör notunda da yazılı
 *    ("plan düşürmek TAHSİLATI DURDURMAZ").
 *
 * ⚠️⚠️ PLAN BURADA DÜŞÜRÜLMÜYOR. Müşteri ödediği dönemi sonuna kadar
 *    kullanmalı; iyzico aboneliği dönem sonuna kadar aktif tutuyor ve bitişte
 *    durumu webhook ile bildiriyor (`processIyzicoSubscriptionWebhook` planı o
 *    zaman FREE'ye çekiyor). Burada planı düşürmek, parasını aldığımız günleri
 *    geri almak olurdu.
 *
 * ⚠️ İDEMPOTENT: zaten terminal durumdaki abonelik için sağlayıcıya HİÇ
 *    gitmiyor ve hata da vermiyor. İki kez "İptal et" diyen müşteri ikinci
 *    seferde korkutucu bir hata görmemeli.
 *
 * @returns {{iptalEdildi:boolean, zatenIptalli:boolean, endAt:Date|null}}
 */
export async function abonelikIptalEt({ workspaceId }) {
  if (!workspaceId) throw new AppError('Workspace bulunamadı.', 403);

  const abonelik = await prisma.billingSubscription.findUnique({ where: { workspaceId } });
  if (!abonelik) throw new AppError('Bu workspace için abonelik bulunamadı.', 404);

  const durum = String(abonelik.status || '').toUpperCase();
  if (!IPTAL_EDILEBILIR_DURUMLAR.has(durum)) {
    /* Zaten iptal/süresi dolmuş: sağlayıcıya gitmeye gerek yok. */
    return { iptalEdildi: false, zatenIptalli: true, endAt: abonelik.endAt || null };
  }

  /* ⚠️ SAĞLAYICI ÇAĞRISI ÖNCE. Hata fırlarsa yerel kayıt DEĞİŞMEDEN kalıyor
     ve müşteri gerçeği görüyor: iptal edilemedi. */
  await cancelIyzicoSubscription({ subscriptionReferenceCode: abonelik.subscriptionReferenceCode });

  const guncel = await prisma.billingSubscription.update({
    where: { workspaceId },
    data: { status: 'CANCELED', canceledAt: new Date() },
  });

  logger.info('[billing] abonelik iptal edildi', {
    workspaceId,
    packageId: abonelik.packageId,
    referans: abonelik.subscriptionReferenceCode,
    endAt: guncel.endAt,
  });

  return { iptalEdildi: true, zatenIptalli: false, endAt: guncel.endAt || null };
}

export default { createCheckout, processIyzicoCallback, processIyzicoSubscriptionWebhook };
