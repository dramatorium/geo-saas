/**
 * Auth token service.
 *
 * Verification and reset tokens are generated server-side and returned only to
 * the mailer layer. The database stores SHA-256 hashes, with expiry and usedAt
 * enforcing single-use semantics.
 */

import crypto from 'crypto';
import prisma from './db/prisma.js';
import { AppError } from '../middleware/errorHandler.js';

const TOKEN_BYTES = 32;

export const AUTH_TOKEN_TYPES = {
  VERIFY_EMAIL: 'VERIFY_EMAIL',
  RESET_PASSWORD: 'RESET_PASSWORD',
};

export function hashAuthToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken || ''), 'utf8').digest('hex');
}

function generateRawToken() {
  return crypto.randomBytes(TOKEN_BYTES).toString('base64url');
}

function expiresFromNow(ttlMinutes) {
  return new Date(Date.now() + ttlMinutes * 60 * 1000);
}

export async function issueAuthToken(userId, type, ttlMinutes, db = prisma) {
  const rawToken = generateRawToken();
  const token = await db.authToken.create({
    data: {
      userId,
      type,
      tokenHash: hashAuthToken(rawToken),
      expiresAt: expiresFromNow(ttlMinutes),
    },
  });
  return { rawToken, token };
}

export async function consumeAuthToken(rawToken, type) {
  const token = typeof rawToken === 'string' ? rawToken.trim() : '';
  if (!token) throw new AppError('Token gerekli.', 400);

  const record = await prisma.authToken.findUnique({
    where: { tokenHash: hashAuthToken(token) },
    select: { id: true, userId: true, type: true, expiresAt: true, usedAt: true },
  });
  if (!record || record.type !== type) {
    throw new AppError('Geçersiz token.', 400);
  }
  if (record.usedAt) {
    throw new AppError('Token daha önce kullanılmış.', 400);
  }
  if (record.expiresAt <= new Date()) {
    throw new AppError('Token süresi dolmuş.', 400);
  }

  const updated = await prisma.authToken.updateMany({
    where: { id: record.id, usedAt: null, expiresAt: { gt: new Date() } },
    data: { usedAt: new Date() },
  });
  if (updated.count !== 1) {
    throw new AppError('Token artık geçerli değil.', 400);
  }

  return record;
}

export default { AUTH_TOKEN_TYPES, issueAuthToken, consumeAuthToken, hashAuthToken };
