/**
 * Circuit Breaker — tenant başına Redis-tabanlı.
 *
 * Bir tenant 3 kez ARDIŞIK olarak ETIMEDOUT / 5xx (altyapı) hatası alırsa
 * devre AÇILIR ve 1 saat boyunca o tenant için iş işlenmez (DLQ'ya park edilir).
 * Böylece çökmüş bir müşteri sitesi veya Gemini kesintisi Redis/rate-limit
 * kaynaklarını boşa harcamaz.
 */

import connection from './connection.js';

export const THRESHOLD = 3;
export const OPEN_TTL_SECONDS = 3600; // 1 saat

const failKey = (t) => `cb:fails:${t}`;
const openKey = (t) => `cb:open:${t}`;

/** Hata altyapısal mı? (ETIMEDOUT / bağlantı / 5xx) */
export function isInfraError(err) {
  if (!err) return false;
  const code = err.code || '';
  if (['ETIMEDOUT', 'ECONNABORTED', 'ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN'].includes(code)) {
    return true;
  }
  const status = err.response?.status ?? err.status;
  return typeof status === 'number' && status >= 500 && status <= 599;
}

/** Devre bu tenant için açık mı? */
export async function isOpen(tenantId) {
  if (!tenantId) return false;
  try {
    return (await connection.exists(openKey(tenantId))) === 1;
  } catch {
    return false;
  }
}

/**
 * Ardışık bir başarısızlık kaydeder; eşiğe ulaşılırsa devreyi açar.
 * @returns {Promise<boolean>} devre yeni açıldıysa true
 */
export async function recordFailure(tenantId) {
  if (!tenantId) return false;
  try {
    const count = await connection.incr(failKey(tenantId));
    if (count === 1) await connection.expire(failKey(tenantId), OPEN_TTL_SECONDS);
    if (count >= THRESHOLD) {
      await connection.set(openKey(tenantId), '1', 'EX', OPEN_TTL_SECONDS);
      await connection.del(failKey(tenantId));
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/** Başarı: ardışık sayaç sıfırlanır. */
export async function recordSuccess(tenantId) {
  if (!tenantId) return;
  try {
    await connection.del(failKey(tenantId));
  } catch {
    /* yoksay */
  }
}

/** Manuel sıfırlama (ör. ops müdahalesi). */
export async function reset(tenantId) {
  try {
    await connection.del(failKey(tenantId), openKey(tenantId));
  } catch {
    /* yoksay */
  }
}

export default { THRESHOLD, OPEN_TTL_SECONDS, isInfraError, isOpen, recordFailure, recordSuccess, reset };
