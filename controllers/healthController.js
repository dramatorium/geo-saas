/**
 * Health Controller.
 *
 * GET /api/v1/health/live  (PUBLIC) — süreç ayakta mı? Bağımlılıklara dokunmaz,
 *   iç bilgi sızdırmaz. Load balancer / uptime monitörü içindir.
 * GET /api/v1/health/deep  (KORUMALI — bkz. middleware/healthAuth.js)
 *   database   : Prisma $queryRaw ile DB bağlantısı
 *   redis      : Redis PING (kuyruk erişilebilirliği)
 *   queueLag   : BullMQ bekleyen iş sayıları
 *   geminiStatus: API anahtarı geçerli/aktif mi (60 sn cache)
 */

import axios from 'axios';
import env from '../config/env.js';
import prisma from '../services/db/prisma.js';
import connection from '../services/queue/connection.js';
import {
  onboardingQueue,
  citationQueue,
  assetQueue,
  comparisonQueue,
} from '../services/queue/index.js';
import { cacheGet, cacheSet } from '../services/cache/redisCache.js';

async function checkDatabase() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return { status: 'ok' };
  } catch (e) {
    return { status: 'down', error: e.message };
  }
}

async function checkRedis() {
  try {
    const pong = await connection.ping();
    return { status: pong === 'PONG' ? 'ok' : 'degraded' };
  } catch (e) {
    return { status: 'down', error: e.message };
  }
}

async function checkQueueLag() {
  try {
    const [onboarding, citation, asset, comparison] = await Promise.all([
      onboardingQueue.getWaitingCount(),
      citationQueue.getWaitingCount(),
      assetQueue.getWaitingCount(),
      comparisonQueue.getWaitingCount(),
    ]);
    return {
      status: 'ok',
      waiting: { onboarding, citation, asset, comparison, total: onboarding + citation + asset + comparison },
    };
  } catch (e) {
    return { status: 'down', error: e.message };
  }
}

async function checkGemini() {
  const key = env.GEMINI_API_KEY;
  if (!key) return { status: 'not_configured' };

  const cached = await cacheGet('health:gemini');
  if (cached) return cached;

  let result;
  try {
    await axios.get(`https://generativelanguage.googleapis.com/v1beta/models?key=${key}`, { timeout: 3000 });
    result = { status: 'ok' };
  } catch (e) {
    const st = e.response?.status;
    result = { status: st === 400 || st === 403 ? 'invalid_key' : 'degraded', code: st || e.code };
  }
  await cacheSet('health:gemini', result, 60);
  return result;
}

const CHECK_TIMEOUT_MS = 3500;

/** Bir kontrolü zaman aşımına karşı korur (deep health asla asılmamalı). */
function withTimeout(promise) {
  return Promise.race([
    promise,
    new Promise((resolve) => setTimeout(() => resolve({ status: 'down', error: 'timeout' }), CHECK_TIMEOUT_MS)),
  ]);
}

/** Public liveness — yalnızca sürecin ayakta olduğunu bildirir (iç bilgi yok). */
export function liveness(req, res) {
  res.status(200).json({ status: 'ok', service: 'geo-saas', timestamp: new Date().toISOString() });
}

export async function deepHealth(req, res) {
  const [database, redis, queueLag, geminiStatus] = await Promise.all([
    withTimeout(checkDatabase()),
    withTimeout(checkRedis()),
    withTimeout(checkQueueLag()),
    withTimeout(checkGemini()),
  ]);

  const healthy = database.status === 'ok' && redis.status === 'ok';
  res.status(healthy ? 200 : 503).json({
    status: healthy ? 'healthy' : 'unhealthy',
    checks: { database, redis, queueLag, geminiStatus },
    timestamp: new Date().toISOString(),
  });
}

export default { deepHealth, liveness };
