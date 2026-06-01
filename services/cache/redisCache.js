/**
 * Redis cache yardımcıları (edge API'nin DB'yi korumak için kullandığı katman).
 * BullMQ ile aynı bağlantıyı paylaşır.
 */

import { cacheConnection as connection } from '../queue/connection.js';
import logger from '../logger.js';

export async function cacheGet(key) {
  try {
    const raw = await connection.get(key);
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    logger.warn('cacheGet hata', { key, error: err.message });
    return null;
  }
}

export async function cacheSet(key, value, ttlSeconds) {
  try {
    await connection.set(key, JSON.stringify(value), 'EX', ttlSeconds);
  } catch (err) {
    logger.warn('cacheSet hata', { key, error: err.message });
  }
}

export async function cacheDel(key) {
  try {
    await connection.del(key);
  } catch (err) {
    logger.warn('cacheDel hata', { key, error: err.message });
  }
}

export default { cacheGet, cacheSet, cacheDel };
