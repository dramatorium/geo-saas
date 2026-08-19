/**
 * API Gateway — Redis destekli hız sınırlama (express-rate-limit + rate-limit-redis).
 *
 *  - edgeLimiter       : 5000/dk (IP başına; asset/llms-txt okuma uçları, yüksek trafik)
 *  - beaconLimiter     : BEACON_RATE_MAX/dk (TENANT başına; visit/crawl atıf yazımı)
 *  - dashboardLimiter  : 100/dk  (JWT başına)
 *  - onboardingLimiter : 5/dk    (JWT başına; scraping/maliyet sıçramasına karşı sıkı)
 *  - authLimiter       : 10/dk   (public signup/reset uçları)
 *  - googleDonusLimiter: 30/dk   (Google giriş dönüş ayakları; gerekçe tanımında)
 *
 * Sayaçlar Redis'te tutulur; çok-instanslı dağıtımda paylaşılır.
 */

import rateLimit from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import { cacheConnection as connection } from '../services/queue/connection.js';
import logger from '../services/logger.js';
import env from '../config/env.js';
/* 429'u ortak hata yoluna sokmak için; gerekçe `hizSinirIsleyicisi` üstünde. */
import { AppError } from './errorHandler.js';

const SCRIPT_RETRY_SHA = '0'.repeat(40);

function waitForRedisReady(timeoutMs = 2000) {
  if (connection.status === 'ready') return Promise.resolve();

  return new Promise((resolve, reject) => {
    let settled = false;

    const cleanup = () => {
      clearTimeout(timeout);
      connection.off('ready', onReady);
    };

    const onReady = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };

    const timeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(`Redis rate-limit bağlantısı hazır değil: ${connection.status}`));
    }, timeoutMs);

    connection.once('ready', onReady);
  });
}

async function sendRateLimitCommand(...args) {
  await waitForRedisReady();
  return connection.call(...args);
}

function allowScriptReload(promise, prefix, scriptName) {
  return promise.catch((err) => {
    logger.warn('Rate-limit Redis script ilk yüklemesi ertelendi', {
      prefix,
      scriptName,
      redisStatus: connection.status,
      error: err.message,
    });

    return SCRIPT_RETRY_SHA;
  });
}

function makeStore(prefix) {
  const store = new RedisStore({
    prefix,
    sendCommand: sendRateLimitCommand,
  });

  // Redis container API'den birkaç saniye geç hazır olabilir. rate-limit-redis
  // constructor'da Lua script yükleme promise'lerini başlatır; bu promise'ler
  // yakalanmazsa process'i düşürebilir. İlk yükleme ertelenir, ilk gerçek
  // istekte Redis hazırsa store kendi retry mekanizmasıyla script'i yükler.
  store.incrementScriptSha = allowScriptReload(store.incrementScriptSha, prefix, 'increment');
  store.getScriptSha = allowScriptReload(store.getScriptSha, prefix, 'get');

  return store;
}

/* ——— 429 ARTIK SESSİZ DEĞİL (08-15) ———
   ⚠️⚠️ ÖLÇÜLEN KUSUR: `express-rate-limit`in VARSAYILAN işleyicisi `next(err)`
      ÇAĞIRMIYOR, doğrudan `response.send(message)` ile DÜZ METİN yazıyor.
      İki sonucu birden vardı ve ikisi de canımızı yaktı:
        1. 429 `middleware/errorHandler.js`e HİÇ uğramıyor, yani HİÇBİR LOG
           SATIRI üretmiyor. Kullanıcı "Bazı bölümler yüklenemedi" bandını
           bildirdiğinde loglarda o uca ait tek bir hata yoktu; 429 yapısal
           olarak görünmezdi ve teşhis buna takıldı.
        2. Gövde düz metin olduğu için panelin `api()` istemcisi JSON
           ayrıştırmasını yutuyor ve kullanıcıya "İstek başarısız (HTTP 429)"
           diyor. Oysa `api()` `trace.details.retryAfterMinutes` okuyacak
           şekilde YAZILMIŞ; sunucu JSON dönmediği için o yol hiç çalışmıyordu.
   ⚠️ `AppError` üzerinden gidiyoruz ki hem log hem JSON şekli tüm API ile aynı
      olsun; `Retry-After` başlığı da yanıtta duruyor. */
export function hizSinirIsleyicisi(req, res, next) {
  const kalanMs = res.getHeader('RateLimit-Reset');
  const saniye = Number.isFinite(Number(kalanMs)) ? Number(kalanMs) : 60;
  res.set('Retry-After', String(saniye));
  next(new AppError('Çok fazla istek gönderildi. Kısa bir süre sonra tekrar dene.', 429, {
    retryAfterSeconds: saniye,
  }));
}

// passOnStoreError: Redis düşerse limiter fail-open olur (istek geçer), API'yi kilitlemez.
const base = {
  windowMs: 60_000,
  standardHeaders: true,
  legacyHeaders: false,
  passOnStoreError: true,
  handler: hizSinirIsleyicisi,
};

export const edgeLimiter = rateLimit({
  ...base,
  max: 5000,
  store: makeStore('rl:edge:'),
});

// Beacon (POST /edge/visit + /edge/crawl): her geçerli istek bir atıf satırı açar.
// Ele geçen edge-key veya yüksek trafik tek tenant'ın AiReferralHit/AiCrawlHit
// tablosunu şişirmesin diye AYRI + daha düşük + TENANT-SCOPED sınır. Anahtar IP
// değil tenantId: IP rotasyonu per-tenant tavanı aşamaz (asıl şişme koruması).
// Geri kalanı retention temizliği bağlar (pruneOldAttributionHits).
export const beaconLimiter = rateLimit({
  ...base,
  max: env.BEACON_RATE_MAX,
  store: makeStore('rl:beacon:'),
  keyGenerator: (req) => req.params?.tenantId || 'beacon-no-tenant',
});

/* ⚠️⚠️ SINIR PANELİN GERÇEK MALİYETİNE GÖRE AYARLANDI (08-15). Eskiden 100/dk
   idi ve bu rakam panelin bir açılışta kaç istek attığı ÖLÇÜLMEDEN konmuştu.
   Ölçüm (gerçek `public/app.js`, headless Chrome, TEK tenant ve BOŞ veri):
   bir panel açılışı 20 istek atıyor ve bunların 15'i bu kovada. Yani eski
   sınır dakikada 6,7 panel kurulumunda doluyordu.
   Sonuç kullanıcıya şöyle dönüyordu: paneli birkaç kez yenileyen ya da
   ekranlar arasında hızlı gezinen kişi "Bazı bölümler yüklenemedi" bandını
   görüyor, banddaki "Tekrar dene" düğmesine basıyor, o düğme 15 istek daha
   yakıyor ve kova daha da doluyordu. Kendi kendini besleyen bir ceza döngüsü.
   ⚠️ Bu bir "limiti kaldıralım" kararı DEĞİL: kova hâlâ kullanıcı başına ve
      dakikalık. 300, ölçülen maliyetin 20 panel kurulumuna denk geliyor;
      kötüye kullanımı hâlâ sınırlıyor ama normal kullanımı cezalandırmıyor.
   ⚠️ PANELİN İSTEK SAYISI DÜŞERSE BU RAKAMI DA DÜŞÜR. Doğru çözüm sınırı
      büyütmek değil, açılış başına 15 isteği azaltmak; bu ayar o iş yapılana
      kadarki dürüst ara adım. */
export const dashboardLimiter = rateLimit({
  ...base,
  max: 300,
  store: makeStore('rl:dash:'),
  // authenticate'ten sonra çalışır; JWT konusuna göre anahtar.
  keyGenerator: (req) => req.user?.sub || 'anonymous',
});

/* ⚠️⚠️ ANAHTAR JWT KONUSU, IP DEĞİL (08-19). Bu kova `POST /api/tenants`i
   koruyor ve o uç sitenin TÜM kurulumunu kuyruğa alıyor: site çekimi + sınıflama,
   yorum/sameAs/SSS için LLM çağrıları, sorgu üretimi (2 paralel LLM + huni), rakip
   keşfi ve ilk atıf taraması. Yani buradaki her istek onlarca ücretli çağrıya
   dönüşüyor.
   IP anahtarı iki yönde de YANLIŞ ölçüyordu:
     · Ortak IP'de (ajans ofisi, kurumsal NAT, mobil CGNAT) beş FARKLI müşteri
       aynı dakikada kurulum yapamıyordu; kova kişiye değil binaya aitti.
     · Tek bir hesap VPN/mobil veri ile IP değiştirerek kovayı sıfırlıyordu, yani
       asıl korumak istediğimiz maliyet tarafı zaten açıktı.
   ⚠️ `req.user?.sub` var, çünkü rota sırası `authenticateOnboarding` → bu
      limitleyici (routes/tenants.js). Kimlik çözülemezse IP'ye geri dönüyoruz,
      yani kova anahtarsız kalmıyor; aynı desen `tenantWriteLimiter`da yazılı.
   ⚠️ 5/dk DEĞİŞMEDİ: sayı değil ANAHTAR düzeltildi. Asıl kota freni bu değil,
      `usageGuard(ONBOARDING)` (site slotu) ve kurulumun ilk taraması için
      `services/queue/processors/onboardingProcessor.js` içindeki ölçüm hakkı. */
export const onboardingLimiter = rateLimit({
  ...base,
  max: 5,
  store: makeStore('rl:onb:'),
  keyGenerator: (req) => req.user?.sub || req.ip,
});

export const authLimiter = rateLimit({
  ...base,
  max: 10,
  store: makeStore('rl:auth:'),
});

/**
 * Google girişinin DÖNÜŞ ayakları (`/google/callback` + `/google/exchange`).
 *
 * ⚠️⚠️ AYRI KOVA OLMAK ZORUNDA, ÖLÇÜLMÜŞ SEBEBİ VAR. Bir Google girişi ÜÇ istek
 *    harcıyor (başlat + callback + takas), parolayla giriş ise BİR. İkisi aynı
 *    `authLimiter` kovasındayken (10/dk, IP başına) ortak IP'nin arkasındaki
 *    üçüncü kullanıcı 429 yiyordu ve bu, hatanın düşebileceği EN KÖTÜ yer:
 *    kullanıcı Google'da onayı çoktan vermiş, geri döndüğünde giriş ekranına
 *    değil hız-sınırı hatasına çarpıyor. Ofis NAT'ı, mobil CGNAT ve ajans
 *    ortamları gerçek. Ayrı kovayla Google girişi kimlik kovasından yalnız
 *    BAŞLATMA isteğini harcıyor, yani parolayla girişle tam eşit maliyet.
 *
 * ⚠️ BU BİR GEVŞETME DEĞİL: pahalı yol (Google'a iki dış çağrı) YALNIZ geçerli
 *    bir `state` JWT'siyle açılıyor ve o JWT'yi sadece `/api/auth/google`
 *    üretiyor — o uç `authLimiter`da (10/dk) kalmaya devam ediyor. Yani asıl
 *    tavan yukarıda; buradaki sayı, üstteki tavanın izin verdiği girişlerin
 *    tamamlanabilmesi için var. Geçersiz state ya da biletsiz takas, ağa hiç
 *    çıkmadan tek JWT doğrulaması / tek Redis okumasıyla reddediliyor.
 */
export const googleDonusLimiter = rateLimit({
  ...base,
  max: 30,
  store: makeStore('rl:goog:'),
});

// Public compute-ağır uçlar (landing audit/boost). IP başına. Eskiden in-memory
// rateLimiter.js'teydi → tek Redis-backed sisteme taşındı (dağıtık + restart-kalıcı).
export const apiWriteLimiter = rateLimit({
  ...base,
  max: 20,
  store: makeStore('rl:apiw:'),
});

export const apiReadLimiter = rateLimit({
  ...base,
  max: 60,
  store: makeStore('rl:apir:'),
});

/**
 * `/mcp` — AI ajanlarına açık, KİMLİKSİZ, tam tarama tetikleyen uç.
 *
 * ⚠️⚠️ NEDEN VAR (08-18 güvenlik denetiminde ölçüldü). Bu uç hiçbir ara katman
 *    olmadan bağlıydı: ne kimlik, ne hız sınırı. `services/mcp/server.js` →
 *    `callAudit` her istekte içeriden `/api/audit`e tam bir site taraması
 *    açıyor; yani her kimliksiz istek dış ağ çekimi, CPU ve motor kotası
 *    harcıyor. İki ayrı sonuç doğuruyordu:
 *
 *      1) MALİYET: kimliksiz biri sınırsız tarama tetikleyip sağlayıcı
 *         kotamızı ve makineyi tüketebiliyordu. (Bu depoda kota tükenmesinin
 *         sahte bir skor düşüşü olarak göründüğü ölçülmüş bir olay var.)
 *      2) SINIR ATLATMA: iç çağrı `127.0.0.1`den geldiği için `/api/audit`in
 *         IP anahtarlı 20/dk sınırı TÜM MCP trafiğini tek kovaya topluyordu.
 *         Yani tek saldırgan, meşru MCP kullanımını herkes için aç bırakıyordu.
 *
 * ⚠️ KİMLİK EKLENMEDİ, BİLEREK: bu uç "agentic web" yüzeyi, dış AI ajanları
 *    keşfedip çağırsın diye public. Çözüm kapıyı kapatmak değil, kovayı
 *    daraltmak.
 *
 * ⚠️ KENDİ ÖN EKİ VAR: `apiWriteLimiter`a bindirseydik landing'in public tarama
 *    formu ile aynı kovayı paylaşırdı ve bir ajan trafiği gerçek ziyaretçiyi
 *    429'a düşürürdü.
 *
 * ⚠️ 10/dk: meşru bir ajan saniyede onlarca tarama açmaz, insan hiç açmaz.
 */
export const mcpLimiter = rateLimit({
  ...base,
  max: 10,
  store: makeStore('rl:mcp:'),
});

/* Teşekkür sayfasının makbuz doğrulaması (public, tek kullanımlık jeton).
   ⚠️ KENDİ ÖN EKİ VAR, `apiWriteLimiter`a BİNDİRİLMEDİ: o kova landing'in
      public audit/boost uçlarıyla paylaşılıyor ve IP başına 20/dk. Aynı
      IP'den birkaç kez tarama yapmış bir ziyaretçi ödeme dönüşünde 429
      yiyebilirdi; ödeme dönüşü kaybedilecek en son istek (sayfa 429'u ağ
      hatası sayıyor ve dönüşümü hiç göndermiyor). Ayrı kova = başka bir ucun
      trafiği bunu aç bırakamaz.
   ⚠️ 60/dk gerçek kullanıcı için fazlasıyla yeterli (sayfa ucu bir kez
      çağırıyor); jetonu kaba kuvvetle bulmak zaten konu dışı (256 bit). */
export const makbuzLimiter = rateLimit({
  ...base,
  max: 60,
  store: makeStore('rl:makbuz:'),
});

/**
 * Ödeme BAŞLATMA (`/billing/checkout` + `/billing/one-time/checkout`).
 *
 * ⚠️⚠️ `dashboardLimiter`DAN (300/dk) ÇIKARILDI, ÇÜNKÜ MALİYETİ AYNI DEĞİL.
 *    O kova bir panel açılışının 15 OKUMA isteğine göre ayarlandı; bu uç ise
 *    her çağrıda İKİ kalıcı yan etki üretiyor: iyzico'ya gerçek bir checkout
 *    isteği ve veritabanında bir `Payment` satırı (`PENDING`, silinmiyor).
 *    Yani tek bir hesap dakikada 300 iyzico isteği ve 300 kalıcı satır
 *    üretebiliyordu; ne kota ne usageGuard bu yolu frenliyor, çünkü henüz
 *    ödeme yapılmamış oluyor.
 *
 * ⚠️ 10/dk gerçek kullanımın çok üstünde: kullanıcı paketi seçip bir kez
 *    tıklıyor, kart reddedilirse birkaç kez tekrar deniyor, paket değiştirip
 *    bir daha deniyor. Ölçülen en yoğun meşru senaryo bile 4-5 istek.
 *
 * ⚠️ ANAHTAR JWT KONUSU, IP DEĞİL: ortak IP'de (ajans ofisi, CGNAT) iki farklı
 *    müşteri aynı dakikada ödeme başlatabilmeli; aynı gerekçe
 *    `onboardingLimiter` başlığında ayrıntılı yazılı. `authenticateOnboarding`
 *    bu limitleyiciden ÖNCE koşuyor (routes/billing.js), yani `req.user` dolu.
 */
export const odemeBaslatmaLimiter = rateLimit({
  ...base,
  max: 10,
  store: makeStore('rl:odm:'),
  keyGenerator: (req) => req.user?.sub || req.ip,
});

// Tenant yazma uçları (profil/scan/queries…). authenticate'ten sonra çalışır →
// JWT konusuna göre anahtar (paylaşılan IP/NAT bir kullanıcıyı cezalandırmasın).
export const tenantWriteLimiter = rateLimit({
  ...base,
  max: 30,
  store: makeStore('rl:tnw:'),
  keyGenerator: (req) => req.user?.sub || req.ip,
});

export default {
  odemeBaslatmaLimiter,
  edgeLimiter,
  beaconLimiter,
  dashboardLimiter,
  onboardingLimiter,
  authLimiter,
  googleDonusLimiter,
  apiWriteLimiter,
  apiReadLimiter,
  makbuzLimiter,
  tenantWriteLimiter,
};
