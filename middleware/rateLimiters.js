/**
 * API Gateway — Redis destekli hız sınırlama (express-rate-limit + rate-limit-redis).
 *
 *  - edgeLimiter       : 5000/dk (tenant-scoped x-edge-key ayrıca doğrulanır; yüksek trafik)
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

export default { edgeLimiter, dashboardLimiter, onboardingLimiter, authLimiter };
