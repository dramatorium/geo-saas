/**
 * Redis bağlantısı (BullMQ + cache ortak havuzu).
 *
 * BullMQ, blocking komutları için `maxRetriesPerRequest: null` ister.
 * Aynı bağlantı edge cache (services/cache/redisCache.js) tarafından da
 * paylaşılır.
 */

import IORedis from 'ioredis';
import env from '../../config/env.js';

const REDIS_URL = env.REDIS_URL;

export const connection = new IORedis(REDIS_URL, {
  maxRetriesPerRequest: null,
  enableReadyCheck: true,
});

connection.on('error', (err) => {
  // Loglama döngüsünü önlemek için logger'a bağımlı değil.
  /* eslint-disable-next-line no-console */
  console.error('[redis] connection error:', err.message);
});

// Cache + rate-limit için AYRI bağlantı: Redis düşerse komutlar ASILMAZ, hızla
// hata verir (fail-fast). Böylece limiter fail-open olur, cache miss'e düşer —
// istekler asılı kalmaz. (BullMQ'nun maxRetriesPerRequest:null'ı burada uygun değil.)
export const cacheConnection = new IORedis(REDIS_URL, {
  maxRetriesPerRequest: 1,
  enableOfflineQueue: false,
  commandTimeout: 2000,
  enableReadyCheck: true,
});

cacheConnection.on('error', (err) => {
  /* eslint-disable-next-line no-console */
  console.error('[redis:cache] connection error:', err.message);
});

export default connection;
