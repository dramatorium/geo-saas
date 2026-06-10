/**
 * Tenant bazlı Boost kilidi. Asset üretimi ve rollback aynı tenant için
 * eşzamanlı çalışmaz; kilit meşgulse kısa aralıklarla beklenir.
 */

import { withLock } from '../queue/distributedLock.js';

const LOCK_TTL_MS = 2 * 60 * 1000;
const DEFAULT_WAIT_MS = 5 * 60 * 1000;
const DEFAULT_POLL_MS = 1000;

export function tenantBoostLockKey(tenantId) {
  if (!tenantId) throw new Error('boost lock: tenantId gerekli.');
  return `geo:lock:boost:${tenantId}`;
}

export async function withTenantBoostLock(tenantId, fn, {
  lockFn = withLock,
  waitMs = DEFAULT_WAIT_MS,
  pollMs = DEFAULT_POLL_MS,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
} = {}) {
  const key = tenantBoostLockKey(tenantId);
  const deadline = Date.now() + waitMs;

  while (true) {
    const locked = await lockFn(key, { ttlMs: LOCK_TTL_MS }, fn);
    if (locked.acquired) return locked.result;
    if (Date.now() >= deadline) {
      const err = new Error(`boost lock: tenant kilidi zaman aşımına uğradı (${tenantId})`);
      err.code = 'BOOST_LOCK_TIMEOUT';
      throw err;
    }
    await sleep(Math.min(pollMs, Math.max(deadline - Date.now(), 0)));
  }
}

export default { tenantBoostLockKey, withTenantBoostLock };
