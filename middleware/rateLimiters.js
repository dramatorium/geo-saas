/**
 * API Gateway — Redis destekli hız sınırlama (express-rate-limit + rate-limit-redis).
 *
 *  - edgeLimiter       : 5000/dk (IP başına; asset/llms-txt okuma uçları, yüksek trafik)
 *  - beaconLimiter     : BEACON_RATE_MAX/dk (TENANT başına; visit/crawl atıf yazımı)
 *  - dashboardLimiter  : 100/dk  (JWT başına)
 *  - onboardingLimiter : 5/dk    (scraping/maliyet sıçramasına karşı sıkı)
 *  - authLimiter       : 10/dk   (public signup/reset uçları)
 *
 * Sayaçlar Redis'te tutulur; çok-instanslı dağıtımda paylaşılır.
 */

import rateLimit from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import { cacheConnection as connection } from '../services/queue/connection.js';
import logger from '../services/logger.js';
import env from '../config/env.js';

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

// passOnStoreError: Redis düşerse limiter fail-open olur (istek geçer), API'yi kilitlemez.
const base = { windowMs: 60_000, standardHeaders: true, legacyHeaders: false, passOnStoreError: true };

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

export const dashboardLimiter = rateLimit({
  ...base,
  max: 100,
  store: makeStore('rl:dash:'),
  // authenticate'ten sonra çalışır; JWT konusuna göre anahtar.
  keyGenerator: (req) => req.user?.sub || 'anonymous',
});

export const onboardingLimiter = rateLimit({
  ...base,
  max: 5,
  store: makeStore('rl:onb:'),
});

export const authLimiter = rateLimit({
  ...base,
  max: 10,
  store: makeStore('rl:auth:'),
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

// Tenant yazma uçları (profil/scan/queries…). authenticate'ten sonra çalışır →
// JWT konusuna göre anahtar (paylaşılan IP/NAT bir kullanıcıyı cezalandırmasın).
export const tenantWriteLimiter = rateLimit({
  ...base,
  max: 30,
  store: makeStore('rl:tnw:'),
  keyGenerator: (req) => req.user?.sub || req.ip,
});

export default {
  edgeLimiter,
  beaconLimiter,
  dashboardLimiter,
  onboardingLimiter,
  authLimiter,
  apiWriteLimiter,
  apiReadLimiter,
  makbuzLimiter,
  tenantWriteLimiter,
};
