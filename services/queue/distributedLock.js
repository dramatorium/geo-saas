/**
 * Redis tabanlı dağıtık kilit (multi-worker cron tekilleştirme).
 *
 * Sorun: her worker süreci kendi node-cron'unu kurar; N worker varsa
 * zamanlanmış iş aynı anda N kez tetiklenir (çift kullanım rezervasyonu, çift
 * rapor, çift e-posta). Çözüm: işi yalnız kilidi alan TEK worker çalıştırır.
 *
 * Yaklaşım: `SET key token NX PX ttl` ile atomik kilit. Kilit, sahibinin
 * benzersiz token'ına bağlıdır; serbest bırakma/yenileme bir Lua script ile
 * "yalnız kendi token'ım ise" güvencesiyle yapılır (başka instansın kilidini
 * düşürmeyiz). Uzun süren işler için kilit periyodik yenilenir; süreç çökerse
 * TTL ile kendiliğinden serbest kalır (deadlock yok).
 */

import { randomUUID } from 'node:crypto';
import sharedConnection from './connection.js';
import logger from '../logger.js';

// Yalnız token sahibi silsin (compare-and-delete).
const RELEASE_SCRIPT =
  'if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end';
// Yalnız token sahibi TTL'i uzatsın (compare-and-pexpire).
const RENEW_SCRIPT =
  'if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("pexpire", KEYS[1], ARGV[2]) else return 0 end';

/**
 * Kilidi atomik dener. Başarılıysa token döner, başkası tutuyorsa null.
 */
export async function acquireLock(key, ttlMs, client = sharedConnection) {
  const token = randomUUID();
  const res = await client.set(key, token, 'PX', ttlMs, 'NX');
  return res === 'OK' ? token : null;
}

/** Yalnız bizim token'ımızsa kilidi serbest bırakır. */
export async function releaseLock(key, token, client = sharedConnection) {
  if (!token) return;
  try {
    await client.eval(RELEASE_SCRIPT, 1, key, token);
  } catch (err) {
    logger.warn('[lock] serbest bırakma hatası', { key, error: err.message });
  }
}

/** Yalnız bizim token'ımızsa TTL'i uzatır. Hâlâ sahipsek true. */
export async function renewLock(key, token, ttlMs, client = sharedConnection) {
  try {
    const res = await client.eval(RENEW_SCRIPT, 1, key, token, String(ttlMs));
    return res === 1;
  } catch (err) {
    logger.warn('[lock] yenileme hatası', { key, error: err.message });
    return false;
  }
}

/**
 * fn'i dağıtık kilit altında çalıştırır.
 *   - Kilit alınamazsa (başka worker tutuyor) fn HİÇ çalışmaz; { acquired:false }.
 *   - Kilit alınırsa fn süresince TTL otomatik yenilenir, bitince serbest bırakılır.
 *   - Redis erişilemezse kilit alınamamış sayılır (fail-safe: çift çalıştırmaktansa
 *     hiç çalıştırmamak yeğdir; haftalık iş bir sonraki tetiklemede tekrar dener).
 *
 * @returns {Promise<{acquired: boolean, result: any}>}
 */
export async function withLock(key, options, fn) {
  const { ttlMs = 60_000, client = sharedConnection } = options || {};

  let token;
  try {
    token = await acquireLock(key, ttlMs, client);
  } catch (err) {
    logger.error('[lock] alınamadı (redis hatası); iş atlandı', { key, error: err.message });
    return { acquired: false, result: null };
  }
  if (!token) {
    return { acquired: false, result: null };
  }

  // TTL'in ~1/3'ünde yenile; uzun iş boyunca kilit canlı kalsın, çökmede hızlı dönsün.
  const renewEveryMs = Math.max(Math.floor(ttlMs / 3), 1_000);
  const timer = setInterval(() => {
    renewLock(key, token, ttlMs, client).then((stillMine) => {
      if (!stillMine) {
        logger.warn('[lock] kilit yenilenemedi — TTL aşımı / başka instans devralmış olabilir', { key });
      }
    });
  }, renewEveryMs);
  // Event loop'u açık tutmasın (özellikle test ve graceful shutdown).
  if (typeof timer.unref === 'function') timer.unref();

  try {
    const result = await fn();
    return { acquired: true, result };
  } finally {
    clearInterval(timer);
    await releaseLock(key, token, client);
  }
}

export default { acquireLock, releaseLock, renewLock, withLock };
