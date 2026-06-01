/**
 * Edge Controller — Cloudflare Worker köprüsü.
 *
 * GET /api/edge/assets/:tenantId
 *   - Güvenlik: tenant-scoped x-edge-key; legacy x-edge-secret fallback korunur.
 *   - Hız: önce Redis (TTL 5dk), yoksa Prisma AssetCache.
 *   - Çıktı: Worker'ın HTMLRewriter'ı için scriptBlock (JSON-LD) + llms.txt.
 */

import prisma from '../services/db/prisma.js';
import { cacheGet, cacheSet } from '../services/cache/redisCache.js';
import { AppError } from '../middleware/errorHandler.js';
import env from '../config/env.js';
import { verifyEdgeApiKey } from '../services/edgeApiKeys.js';

const EDGE_CACHE_TTL = 300; // 5 dakika

function headerValue(req, name) {
  const value = req.headers[name];
  return Array.isArray(value) ? value[0] : value;
}

/** Tenant bazlı x-edge-key'i doğrular; yoksa legacy x-edge-secret fallback kullanır. */
async function assertEdgeAccess(req, tenantId) {
  const edgeKey = headerValue(req, 'x-edge-key');
  if (typeof edgeKey === 'string' && edgeKey.trim()) {
    const auth = await verifyEdgeApiKey(tenantId, edgeKey);
    if (!auth.ok) throw new AppError(auth.message, auth.statusCode);
    return auth;
  }

  const expected = env.EDGE_SECRET;
  if (!expected) throw new AppError('EDGE_SECRET yapılandırılmamış.', 500);
  if (headerValue(req, 'x-edge-secret') !== expected) throw new AppError('Yetkisiz edge isteği.', 401);
  return { ok: true, mode: 'legacy-secret', tenantId };
}

export async function edgeAssetsHandler(req, res) {
  const { tenantId } = req.params;
  await assertEdgeAccess(req, tenantId);
  const cacheKey = `edge:assets:${tenantId}`;

  const cached = await cacheGet(cacheKey);
  if (cached) {
    res.setHeader('X-Cache', 'HIT');
    return res.status(200).json(cached);
  }

  const assets = await prisma.assetCache.findMany({
    where: { tenantId },
    select: { assetType: true, content: true, version: true },
  });
  if (!assets.length) {
    throw new AppError(`Bu tenant için varlık bulunamadı: ${tenantId}`, 404);
  }

  const jsonLd = assets.find((a) => a.assetType === 'JSON_LD');
  const llms = assets.find((a) => a.assetType === 'LLMS_TXT');

  const payload = {
    tenantId,
    scriptBlock: jsonLd?.content || '',
    llmsTxt: llms?.content || '',
    version: jsonLd?.version || 0,
  };

  await cacheSet(cacheKey, payload, EDGE_CACHE_TTL);
  res.setHeader('X-Cache', 'MISS');
  return res.status(200).json(payload);
}

/**
 * GET /api/edge/llms-txt/:tenantId
 * AI botları için semantik llms.txt (Markdown). x-edge-secret + Redis (5dk).
 * Önce Tenant.aiKnowledgeBase, yoksa AssetCache LLMS_TXT'e düşer.
 */
export async function edgeLlmsTxtHandler(req, res) {
  const { tenantId } = req.params;
  await assertEdgeAccess(req, tenantId);
  const cacheKey = `edge:llmstxt:${tenantId}`;

  const cached = await cacheGet(cacheKey);
  if (cached && typeof cached.markdown === 'string') {
    res.setHeader('X-Cache', 'HIT');
    return res.type('text/markdown; charset=utf-8').send(cached.markdown);
  }

  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { llmsTxtContent: true },
  });
  const markdown = tenant?.llmsTxtContent || null;
  if (!markdown) {
    // DİREKTİF: içerik yoksa 404.
    throw new AppError(`Bu tenant için llms.txt bulunamadı: ${tenantId}`, 404);
  }

  await cacheSet(cacheKey, { markdown }, EDGE_CACHE_TTL);
  res.setHeader('X-Cache', 'MISS');
  return res.type('text/markdown; charset=utf-8').send(markdown);
}

export default { edgeAssetsHandler, edgeLlmsTxtHandler };
