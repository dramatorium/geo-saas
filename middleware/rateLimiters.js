/**
 * API Gateway — Redis destekli hız sınırlama (express-rate-limit + rate-limit-redis).
 *
 *  - edgeLimiter       : 5000/dk (x-edge-secret zaten doğruluyor; yüksek trafik)
 *  - dashboardLimiter  : 100/dk  (JWT başına)
 *  - onboardingLimiter : 5/dk    (scraping/maliyet sıçramasına karşı sıkı)
 *  - authLimiter       : 10/dk   (public signup/reset uçları)
 *
 * Sayaçlar Redis'te tutulur; çok-instanslı dağıtımda paylaşılır.
 */

import rateLimit from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import { cacheConnection as connection } from '../services/queue/connection.js';

function makeStore(prefix) {
  return new RedisStore({
    prefix,
    sendCommand: (...args) => connection.call(...args),
  });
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
