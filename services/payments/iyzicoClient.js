/**
 * Minimal iyzico Subscription Checkout Form client.
 *
 * Uses IYZWSv2 request signing for outbound API calls and validates hosted
 * recurring subscription webhooks with X-IYZ-SIGNATURE-V3 before provisioning.
 */

import crypto from 'crypto';
import env from '../../config/env.js';
import { AppError } from '../../middleware/errorHandler.js';
import { normalizeBillingProfile } from './billingProfile.js';
import logger from '../logger.js';

const SUBSCRIPTION_INITIALIZE_PATH = '/v2/subscription/checkoutform/initialize';
const SUBSCRIPTION_CHECKOUT_PATH = '/v2/subscription/checkoutform';
const SUBSCRIPTION_DETAIL_PATH = '/v2/subscription/subscriptions';

export function isIyzicoConfigured() {
  return Boolean(env.IYZICO_API_KEY && env.IYZICO_SECRET && env.IYZICO_BASE_URL);
}

function requireIyzicoConfig() {
  if (!isIyzicoConfigured()) {
    throw new AppError('Ödeme sağlayıcısı yapılandırılmamış.', 503);
  }
}

function baseUrl() {
  return String(env.IYZICO_BASE_URL || '').replace(/\/$/, '');
}

function callbackUrl() {
  if (env.BILLING_CALLBACK_URL) return env.BILLING_CALLBACK_URL;
  return `${env.AUTH_PUBLIC_BASE_URL.replace(/\/$/, '')}/api/v1/billing/iyzico/callback`;
}

function randomKey() {
  return `${Date.now()}${crypto.randomBytes(8).toString('hex')}`;
}

export function createIyzicoAuthorization(path, bodyString, rnd = randomKey()) {
  requireIyzicoConfig();
  const payload = `${rnd}${path}${bodyString || ''}`;
  const signature = crypto
    .createHmac('sha256', env.IYZICO_SECRET)
    .update(payload)
    .digest('hex');
  const encoded = Buffer.from(
    `apiKey:${env.IYZICO_API_KEY}&randomKey:${rnd}&signature:${signature}`,
    'utf8'
  ).toString('base64');
  return { authorization: `IYZWSv2 ${encoded}`, randomKey: rnd };
}

function billingAddress(profile) {
  return {
    contactName: profile.contactName,
    city: profile.city,
    country: profile.country,
    address: profile.address,
    zipCode: profile.zipCode,
  };
}

/**
 * iyzico abonelik yanıtından DENEME SÜRESİ bilgisini çıkarır.
 *
 * ⚠️⚠️ DENEME iyzico'DAKİ PLANDA TANIMLI, BİZDE DEĞİL. Ödeme planı
 *    (`pricingPlan`) oluşturulurken `trialPeriodDays` veriliyor; kod onu
 *    yalnız OKUYOR. Buraya "7" diye sabit yazma: iyzico'daki plan 14 güne
 *    çekilirse panel yanlış tarih gösterir ve müşteriye yanlış söyleriz.
 *
 * ⚠️ ALAN ADI SÜRÜME GÖRE DEĞİŞEBİLİYOR: iyzico yanıtlarında deneme bitişi
 *    `trialEndDate`, gün sayısı `trialDays` ya da `trialPeriodDays` olarak
 *    geçebiliyor. Üçü de deneniyor; hiçbiri yoksa deneme YOK sayılıyor.
 *    "Yoksa deneme yok" tarafı bilerek: emin olmadığımızda parayı çekilmiş
 *    saymak, çekilmemiş saymaktan daha az zararlı (müşteriye fatura ve onay
 *    gider, ama yetkisi açılır ve kimse mağdur olmaz).
 *
 * @returns {{denemede:boolean, bitis:Date|null, gun:number|null}}
 */
export function abonelikDenemesi(data) {
  const d = data && typeof data === 'object' ? data : {};
  const gunHam = Number(d.trialDays ?? d.trialPeriodDays ?? 0);
  const gun = Number.isFinite(gunHam) && gunHam > 0 ? Math.floor(gunHam) : null;

  let bitis = null;
  const ham = d.trialEndDate ?? d.trialEndsAt ?? null;
  if (ham !== null && ham !== undefined && ham !== '') {
    /* Epoch milisaniye ya da ISO dize; ikisi de görüldü. */
    const n = Number(ham);
    const t = Number.isFinite(n) && n > 0 ? new Date(n) : new Date(String(ham));
    if (!Number.isNaN(t.getTime())) bitis = t;
  }

  /* ⚠️ Bitiş yoksa ama gün sayısı varsa BAŞLANGIÇTAN türetiliyor. Türetme son
     çare: iyzico'nun kendi tarihi her zaman önce gelir. */
  if (!bitis && gun && d.startDate) {
    const n = Number(d.startDate);
    const bas = Number.isFinite(n) && n > 0 ? new Date(n) : new Date(String(d.startDate));
    if (!Number.isNaN(bas.getTime())) bitis = new Date(bas.getTime() + gun * 24 * 60 * 60 * 1000);
  }

  /* ⚠️ GEÇMİŞTE KALAN BİTİŞ DENEME DEĞİLDİR: yenileme webhook'unda da aynı
     detay geliyor ve deneme çoktan bitmiş oluyor. Tarih geçmişse deneme yok. */
  const denemede = Boolean(bitis && bitis.getTime() > Date.now());
  return { denemede, bitis: denemede ? bitis : null, gun: denemede ? gun : null };
}

export function subscriptionCheckoutRequestBody({
  paymentId,
  user,
  billingProfile,
  pricingPlanReferenceCode,
}) {
  const profile = normalizeBillingProfile(billingProfile);
  const address = billingAddress(profile);
  return {
    locale: 'tr',
    callbackUrl: callbackUrl(),
    pricingPlanReferenceCode,
    subscriptionInitialStatus: 'ACTIVE',
    conversationId: paymentId,
    customer: {
      name: profile.name,
      surname: profile.surname,
      email: user.email,
      gsmNumber: profile.gsmNumber,
      identityNumber: profile.identityNumber,
      billingAddress: address,
      shippingAddress: address,
    },
  };
}

async function iyzicoJsonRequest(path, { method = 'POST', body = null } = {}) {
  requireIyzicoConfig();
  const bodyString = body === null ? '' : JSON.stringify(body);
  const auth = createIyzicoAuthorization(path, bodyString);
  let response;
  try {
    response = await fetch(`${baseUrl()}${path}`, {
      method,
      headers: {
        Authorization: auth.authorization,
        'x-iyzi-rnd': auth.randomKey,
        'Content-Type': 'application/json',
      },
      ...(body === null ? {} : { body: bodyString }),
    });
  } catch {
    throw new AppError('Ödeme sağlayıcısına ulaşılamadı.', 502, { provider: 'iyzico' });
  }

  const data = await response.json().catch(() => null);
  if (!response.ok || data?.status !== 'success') {
    /* ⚠️⚠️ İYZİCO'NUN KENDİ HATASINI KAYBETME. Eskiden yalnız genel
       "Ödeme sağlayıcısı isteği başarısız." fırlatılıyordu; iyzico'nun
       `errorCode`/`errorMessage`'ı `details`e konuyordu ama HİÇBİR YERE
       LOGLANMIYORDU. Sonuç: 08-13'te checkout canlıda 502 verdi ve Sentry'de
       yalnız genel mesaj + yığın göründü, SEBEP görünmedi; sorun günlerce
       "form gözükmüyor" diye frontend'de arandı. iyzico'nun hata kodu çok
       spesifiktir (plan referansı yok, abonelik modülü kapalı, TCKN geçersiz
       hepsi ayrı kod) ve teşhisin tamamı odur.
       ⚠️ Anahtar/imza LOGLANMIYOR, yalnız hata kodu + mesaj + host + yol. */
    const providerMessage = [data?.errorCode, data?.errorMessage].filter(Boolean).join(': ') || null;
    logger.error('[iyzico] istek reddedildi', {
      path,
      host: (() => { try { return new URL(baseUrl()).host; } catch { return baseUrl(); } })(),
      httpStatus: response.status,
      iyzicoStatus: data?.status || null,
      errorCode: data?.errorCode || null,
      errorMessage: data?.errorMessage || null,
      errorGroup: data?.errorGroup || null,
      conversationId: data?.conversationId || body?.conversationId || null,
      /* Gövde YOK (müşteri kişisel verisi); yalnız hangi fiyat planına
         gidildiği, çünkü yanlış/başka ortamdan plan referansı en sık sebep. */
      pricingPlanReferenceCode: body?.pricingPlanReferenceCode || null,
      rawBodyYok: data === null,
    });
    throw new AppError('Ödeme sağlayıcısı isteği başarısız.', 502, {
      provider: 'iyzico',
      status: response.status,
      providerMessage,
    });
  }
  return data;
}

export async function initializeIyzicoSubscriptionCheckout({
  paymentId,
  user,
  billingProfile,
  pricingPlanReferenceCode,
}) {
  const body = subscriptionCheckoutRequestBody({ paymentId, user, billingProfile, pricingPlanReferenceCode });
  const data = await iyzicoJsonRequest(SUBSCRIPTION_INITIALIZE_PATH, { body });
  if (!data.token) throw new AppError('Abonelik başlatılamadı.', 502, { provider: 'iyzico' });
  return {
    providerRef: data.token,
    checkoutToken: data.token,
    checkoutUrl: null,
    checkoutFormContent: data.checkoutFormContent || null,
    raw: data,
  };
}

export async function retrieveIyzicoSubscriptionCheckout({ token }) {
  const cleanToken = encodeURIComponent(String(token || '').trim());
  if (!cleanToken) throw new AppError('Abonelik tokenı eksik.', 400);
  return iyzicoJsonRequest(`${SUBSCRIPTION_CHECKOUT_PATH}/${cleanToken}`, { method: 'GET' });
}

/* ═══════════ TEK ÇEKİM (banka kartı yolu, 08-17) ═══════════
 *
 * ⚠️⚠️ NEDEN AYRI ÜRÜN. Kartın tipini bizim kodumuz seçmiyor; hangi kartın
 *    kabul edildiğini KULLANILAN İYZİCO ÜRÜNÜ belirliyor. Yukarıdaki abonelik
 *    ürünü yinelenen çekim yapıyor, yinelenen çekim de saklanabilir kart
 *    istiyor ve banka kartları bunun için saklanamıyor. Tek çekim formu
 *    (`/payment/iyzipos/checkoutform`) banka kartını kabul eden yol.
 *
 * ⚠️ ABONELİKTEN İKİ FARKI VAR, İKİSİ DE ÖNEMLİ:
 *    1) `price`/`paidPrice` ve `basketItems` GÖNDERİLİYOR. Abonelikte tutar
 *       iyzico tarafındaki plan referansından geliyordu; burada tutarı BİZ
 *       bildiriyoruz, yani katalogla sapması doğrudan yanlış tahsilat demek.
 *       Tutar tek yerden (`config/plans.js`) okunuyor, çağıranda hesaplanmıyor.
 *    2) Dönüş `token` ile geliyor ve doğrulama için `retrieve` çağrısı şart:
 *       callback'e gelen veriye GÜVENİLMEZ, ödeme durumu sağlayıcıdan
 *       yeniden sorulur.
 */
const ONE_TIME_INITIALIZE_PATH = '/payment/iyzipos/checkoutform/initialize/auth/ecom';
const ONE_TIME_RETRIEVE_PATH = '/payment/iyzipos/checkoutform/auth/ecom/detail';

/**
 * Tek çekim ödeme formunu başlatır.
 *
 * ⚠️ `paidPrice` = `price`: taksit/komisyon farkı UYGULANMIYOR. Taksit açılırsa
 *    ikisi ayrışır ve o zaman hangisinin tahsil edildiği ayrıca kaydedilmeli.
 * ⚠️ `enabledInstallments: [1]` — tek çekim; taksit açmak fiyatlandırma
 *    kararıdır ve sessizce açılmamalı.
 */
export async function initializeIyzicoOneTimeCheckout({
  paymentId,
  user,
  billingProfile,
  paket,
}) {
  const profile = normalizeBillingProfile(billingProfile);
  const address = billingAddress(profile);
  const tutar = Number(paket?.priceTRY);
  if (!Number.isFinite(tutar) || tutar <= 0) {
    throw new AppError('Geçersiz paket tutarı.', 500, { packageId: paket?.id });
  }
  const fiyat = tutar.toFixed(2);

  const body = {
    locale: 'tr',
    conversationId: paymentId,
    price: fiyat,
    paidPrice: fiyat,
    currency: 'TRY',
    basketId: paymentId,
    paymentGroup: 'SUBSCRIPTION',
    callbackUrl: callbackUrl(),
    enabledInstallments: [1],
    buyer: {
      id: user.id,
      name: profile.name,
      surname: profile.surname,
      gsmNumber: profile.gsmNumber,
      email: user.email,
      identityNumber: profile.identityNumber,
      registrationAddress: address.address,
      city: address.city,
      country: address.country,
    },
    billingAddress: address,
    shippingAddress: address,
    basketItems: [{
      id: paket.id,
      name: paket.name,
      category1: 'Abonelik',
      itemType: 'VIRTUAL',
      price: fiyat,
    }],
  };

  const data = await iyzicoJsonRequest(ONE_TIME_INITIALIZE_PATH, { body });
  if (!data.token) throw new AppError('Ödeme başlatılamadı.', 502, { provider: 'iyzico' });
  return {
    providerRef: data.token,
    checkoutToken: data.token,
    checkoutFormContent: data.checkoutFormContent || null,
    raw: data,
  };
}

/**
 * Tek çekim ödemesinin SONUCUNU sağlayıcıdan sorar.
 *
 * ⚠️⚠️ CALLBACK GÖVDESİNE GÜVENİLMEZ. Tarayıcıdan dönen veri kullanıcının
 *    elinde; ödeme durumunu ondan okumak, ödemeden plan almanın yolu olurdu.
 *    Durum DAİMA buradan, sağlayıcıdan sorulur.
 */
export async function retrieveIyzicoOneTimeCheckout({ token }) {
  const temiz = String(token || '').trim();
  if (!temiz) throw new AppError('Ödeme tokenı eksik.', 400);
  return iyzicoJsonRequest(ONE_TIME_RETRIEVE_PATH, { body: { locale: 'tr', token: temiz } });
}

export async function retrieveIyzicoSubscriptionDetail({ subscriptionReferenceCode }) {
  const cleanReference = encodeURIComponent(String(subscriptionReferenceCode || '').trim());
  if (!cleanReference) throw new AppError('Abonelik referansı eksik.', 400);
  return iyzicoJsonRequest(`${SUBSCRIPTION_DETAIL_PATH}/${cleanReference}`, { method: 'GET' });
}

/**
 * Aboneliği BAŞKA BİR FİYAT PLANINA geçirir (indirimli dönem → liste fiyatı).
 *
 * ⚠️⚠️ İNDİRİM MODELİNİN KALBİ BURASI. Landing "ilk 3 ay %10 indirim" satıyor
 *    ama iyzico abonelik planı sabit tutarlı — tek planla yapılamıyor. Kurgu:
 *      · indirimli plan `recurrenceCount: 3` ile 3 kez çeker ve BİTER
 *      · 3. ödemeden sonra bu çağrı aboneliği liste planına taşır
 *    İki plan AYNI ÜRÜNÜN altında olmak zorunda; iyzico ürünler arası
 *    geçişe izin vermiyor. Fatura aralığı da aynı kalmalı (ikisi de MONTHLY).
 *
 * ⚠️⚠️ `resetRecurrenceCount: true` ŞART, VARSAYILANA BIRAKMA. `false` ise
 *    abonelik indirimli planın BİTİŞ TARİHİNİ devralıyor — yani liste
 *    planına geçse bile 3 ay sonra `EXPIRED` olup ödeme almayı bırakıyor.
 *    Sessiz gelir kaybı: panelde abonelik "yükseltildi" görünür, para gelmez.
 *
 * ⚠️ `upgradePeriod: 'NEXT_PERIOD'` bilerek: müşteri indirimli dönemin
 *    hakkını sonuna kadar kullansın. `NOW` dersek 3. ayın ortasında zam
 *    yapmış oluruz ve ilan ettiğimiz "ilk 3 ay" sözünü bozarız.
 */
export async function upgradeIyzicoSubscription({
  subscriptionReferenceCode,
  newPricingPlanReferenceCode,
  upgradePeriod = 'NEXT_PERIOD',
}) {
  const cleanReference = encodeURIComponent(String(subscriptionReferenceCode || '').trim());
  if (!cleanReference) throw new AppError('Abonelik referansı eksik.', 400);
  const cleanPlan = String(newPricingPlanReferenceCode || '').trim();
  if (!cleanPlan) throw new AppError('Hedef fiyat planı referansı eksik.', 400);

  return iyzicoJsonRequest(`${SUBSCRIPTION_DETAIL_PATH}/${cleanReference}/upgrade`, {
    method: 'POST',
    body: {
      newPricingPlanReferenceCode: cleanPlan,
      upgradePeriod,
      useTrial: false,
      resetRecurrenceCount: true,
    },
  });
}

/**
 * Aboneliği sağlayıcı tarafında iptal eder.
 *
 * ⚠️⚠️ TAHSİLATI DURDURAN TEK ÇAĞRI BU. Bizim tarafta `BillingSubscription`
 *    satırını CANCELED yapmak yalnız kaydı değiştirir; iyzico o kaydı bilmez
 *    ve bir sonraki dönemde parayı yine çeker. Aynı tuzak
 *    `services/billing/planLimits.js` operatör notunda da yazılı: "plan
 *    düşürmek TAHSİLATI DURDURMAZ". Panelden gelen iptal ÖNCE buraya uğramalı;
 *    çağrı başarısızsa yerel kayıt DEĞİŞMEMELİ, yoksa müşteri iptal ettiğini
 *    sanırken ödemeye devam eder ve bunu ancak ekstresinde görür.
 *
 * ⚠️ ERİŞİMİ ANINDA KESMİYOR. iyzico aboneliği dönem sonuna kadar aktif
 *    tutuyor ve bitişte durum değişikliğini webhook ile bildiriyor
 *    (`processIyzicoSubscriptionWebhook` planı o zaman düşürüyor). Ödediği
 *    günleri geri almak, iptal eden müşteriye yapılabilecek en kötü şey.
 */
export async function cancelIyzicoSubscription({ subscriptionReferenceCode }) {
  const ham = String(subscriptionReferenceCode || '').trim();
  if (!ham) throw new AppError('Abonelik referansı eksik.', 400);

  /* ⚠️⚠️ REFERANS HEM ADRESTE HEM GÖVDEDE. Sağlayıcının dokümanı ikisini de
     gösteriyor ve gövdesiz göndermek İKİ ayrı şeyi birden bozabilir: isteğin
     kendisini ve KİMLİK DOĞRULAMASINI, çünkü `iyzicoJsonRequest` imzayı gövde
     dizesi üzerinden hesaplıyor (boş gövde = farklı imza). İlk yazımda gövde
     yoktu; adres desenini `upgrade` çağrısından türetmiştim ve gövdeyi
     atlamıştım, dokümana bakınca çıktı.
     ⚠️ `upgrade` de aynı kalıpta (adres + gövde); tutarlı. */
  return iyzicoJsonRequest(`${SUBSCRIPTION_DETAIL_PATH}/${encodeURIComponent(ham)}/cancel`, {
    method: 'POST',
    body: { subscriptionReferenceCode: ham },
  });
}

export function createSubscriptionWebhookSignature(
  payload,
  merchantId = env.IYZICO_MERCHANT_ID,
  secret = env.IYZICO_SECRET
) {
  const message = [
    merchantId,
    secret,
    payload?.iyziEventType,
    payload?.subscriptionReferenceCode,
    payload?.orderReferenceCode,
    payload?.customerReferenceCode,
  ].map((value) => String(value ?? '')).join('');
  return crypto.createHmac('sha256', secret).update(message).digest('hex');
}

export function verifySubscriptionWebhookSignature(payload, signature) {
  if (!env.IYZICO_MERCHANT_ID || !env.IYZICO_SECRET || typeof signature !== 'string') return false;
  const required = [
    'iyziEventType',
    'subscriptionReferenceCode',
    'orderReferenceCode',
    'customerReferenceCode',
  ];
  if (!required.every((key) => payload?.[key])) return false;
  const expected = createSubscriptionWebhookSignature(payload);
  const provided = signature.trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(provided)) return false;
  return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(provided, 'hex'));
}

export default {
  upgradeIyzicoSubscription,
  isIyzicoConfigured,
  createIyzicoAuthorization,
  subscriptionCheckoutRequestBody,
  initializeIyzicoSubscriptionCheckout,
  retrieveIyzicoSubscriptionCheckout,
  retrieveIyzicoSubscriptionDetail,
  createSubscriptionWebhookSignature,
  verifySubscriptionWebhookSignature,
  abonelikDenemesi,
};
