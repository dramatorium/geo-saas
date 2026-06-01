/**
 * Edge API key service.
 *
 * Raw keys are generated once and returned only at creation time. Persistence
 * stores a SHA-256 hash so leaked database rows cannot be used as credentials.
 */

import crypto from 'crypto';
import prisma from './db/prisma.js';
import logger from './logger.js';

const KEY_PREFIX = 'geo_edge_';
const KEY_BYTES = 32;

export function hashEdgeApiKey(rawKey) {
  return crypto.createHash('sha256').update(String(rawKey || ''), 'utf8').digest('hex');
}

function generateRawKey() {
  return `${KEY_PREFIX}${crypto.randomBytes(KEY_BYTES).toString('base64url')}`;
}

function sanitizeLabel(label) {
  const trimmed = typeof label === 'string' ? label.trim() : '';
  return trimmed.slice(0, 120) || 'Edge integration';
}

function publicKey(key) {
  return {
    id: key.id,
    tenantId: key.tenantId,
    label: key.label,
    createdAt: key.createdAt,
    revokedAt: key.revokedAt,
    lastUsedAt: key.lastUsedAt,
  };
}

export async function createEdgeApiKey(tenantId, label) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const rawKey = generateRawKey();
    try {
      const key = await prisma.edgeApiKey.create({
        data: {
          tenantId,
          keyHash: hashEdgeApiKey(rawKey),
          label: sanitizeLabel(label),
        },
      });
      return { rawKey, key: publicKey(key) };
    } catch (err) {
      if (err.code !== 'P2002') throw err;
    }
  }
  throw new Error('edge api key üretilemedi; lütfen tekrar deneyin.');
}

export async function listEdgeApiKeys(tenantId) {
  const keys = await prisma.edgeApiKey.findMany({
    where: { tenantId },
    orderBy: { createdAt: 'desc' },
  });
  return keys.map(publicKey);
}

export async function revokeEdgeApiKey(tenantId, keyId) {
  const existing = await prisma.edgeApiKey.findFirst({
    where: { id: keyId, tenantId },
  });
  if (!existing) return null;
  if (existing.revokedAt) return publicKey(existing);

  const key = await prisma.edgeApiKey.update({
    where: { id: keyId },
    data: { revokedAt: new Date() },
  });
  return publicKey(key);
}

export async function verifyEdgeApiKey(tenantId, rawKey) {
  const key = typeof rawKey === 'string' ? rawKey.trim() : '';
  if (!key) {
    return { ok: false, statusCode: 401, message: 'Edge API anahtarı gerekli.' };
  }

  const record = await prisma.edgeApiKey.findUnique({
    where: { keyHash: hashEdgeApiKey(key) },
    select: { id: true, tenantId: true, revokedAt: true },
  });
  if (!record) {
    return { ok: false, statusCode: 401, message: 'Geçersiz edge API anahtarı.' };
  }
  if (record.revokedAt) {
    return { ok: false, statusCode: 403, message: 'Edge API anahtarı iptal edilmiş.' };
  }
  if (record.tenantId !== tenantId) {
    return { ok: false, statusCode: 403, message: 'Edge API anahtarı bu tenant için geçerli değil.' };
  }

  prisma.edgeApiKey.update({
    where: { id: record.id },
    data: { lastUsedAt: new Date() },
  }).catch((err) => {
    logger.warn('[edge-key] lastUsedAt güncellenemedi', { keyId: record.id, error: err.message });
  });

  return { ok: true, keyId: record.id, tenantId: record.tenantId };
}

export default {
  createEdgeApiKey,
  listEdgeApiKeys,
  revokeEdgeApiKey,
  verifyEdgeApiKey,
  hashEdgeApiKey,
};
