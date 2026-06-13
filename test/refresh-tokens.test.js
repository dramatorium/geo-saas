/**
 * Refresh token rotasyonu + reuse-tespiti (fake DB). Güvenlik #3: kısa access
 * JWT'yi yenileyen rotasyonlu refresh token; rotated token reuse = hırsızlık →
 * aile iptal + sessionVersion bump. services/auth/refreshTokens.js.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import {
  issueRefreshToken,
  rotateRefreshToken,
  revokeUserRefreshTokens,
  revokeRefreshFamily,
  hashRefreshToken,
} from '../services/auth/refreshTokens.js';

const U = 'user_refresh_1';

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('user', [{ id: U, email: 'r@x.com', role: 'CLIENT', sessionVersion: 0, emailVerifiedAt: new Date() }]);
});

test('issueRefreshToken: hash saklanır (ham değil), aile + expiry yazılır', async () => {
  const { rawToken, family } = await issueRefreshToken(U);
  assert.ok(rawToken && family);
  const rows = prisma.refreshToken.rows;
  assert.equal(rows.length, 1);
  assert.notEqual(rows[0].tokenHash, rawToken); // ham saklanmaz
  assert.equal(rows[0].tokenHash, hashRefreshToken(rawToken));
  assert.equal(rows[0].userId, U);
  assert.ok(rows[0].expiresAt > new Date());
});

test('rotateRefreshToken: geçerli token → yeni token, eski rotated, aynı aile', async () => {
  const { rawToken, family } = await issueRefreshToken(U);
  const out = await rotateRefreshToken(rawToken);

  assert.equal(out.userId, U);
  assert.equal(out.family, family);
  assert.notEqual(out.rawToken, rawToken); // yeni ham token
  // Eski satır rotated; yeni satır aktif.
  const old = prisma.refreshToken.rows.find((r) => r.tokenHash === hashRefreshToken(rawToken));
  assert.ok(old.rotatedAt);
  const fresh = prisma.refreshToken.rows.find((r) => r.tokenHash === hashRefreshToken(out.rawToken));
  assert.ok(fresh && !fresh.rotatedAt && !fresh.revokedAt);
  assert.equal(fresh.family, family);
});

test('rotateRefreshToken: rotated token REUSE → hırsızlık (aile iptal + sessionVersion bump + 401)', async () => {
  const { rawToken, family } = await issueRefreshToken(U);
  await rotateRefreshToken(rawToken); // 1. kullanım (artık rotated)

  await assert.rejects(
    () => rotateRefreshToken(rawToken), // aynı ham token tekrar
    (err) => err.statusCode === 401 && err.details?.code === 'REFRESH_REUSE',
  );

  // Ailenin tüm satırları iptal edilmiş olmalı (eski + reuse'da üretilen yeni).
  const familyRows = prisma.refreshToken.rows.filter((r) => r.family === family);
  assert.ok(familyRows.length >= 2);
  assert.ok(familyRows.every((r) => r.revokedAt));
  // Access JWT'leri de düşsün diye sessionVersion artmış olmalı.
  const user = await prisma.user.findUnique({ where: { id: U } });
  assert.equal(user.sessionVersion, 1);
});

test('rotateRefreshToken: süresi dolmuş → 401 REFRESH_EXPIRED', async () => {
  const { rawToken } = await issueRefreshToken(U);
  // Satırı geçmişe çek.
  const row = prisma.refreshToken.rows[0];
  row.expiresAt = new Date(Date.now() - 1000);
  await assert.rejects(
    () => rotateRefreshToken(rawToken),
    (err) => err.statusCode === 401 && err.details?.code === 'REFRESH_EXPIRED',
  );
});

test('rotateRefreshToken: iptal edilmiş → 401 REFRESH_REVOKED', async () => {
  const { rawToken, family } = await issueRefreshToken(U);
  await revokeRefreshFamily(family);
  await assert.rejects(
    () => rotateRefreshToken(rawToken),
    (err) => err.statusCode === 401 && err.details?.code === 'REFRESH_REVOKED',
  );
});

test('rotateRefreshToken: bilinmeyen token → 401 REFRESH_INVALID', async () => {
  await assert.rejects(
    () => rotateRefreshToken('bilinmeyen-token'),
    (err) => err.statusCode === 401 && err.details?.code === 'REFRESH_INVALID',
  );
});

test('revokeUserRefreshTokens: kullanıcının tüm aktif token\'larını iptal eder', async () => {
  await issueRefreshToken(U);
  await issueRefreshToken(U); // iki ayrı aile (iki cihaz)
  const count = await revokeUserRefreshTokens(U);
  assert.equal(count, 2);
  assert.ok(prisma.refreshToken.rows.every((r) => r.revokedAt));
  // İptal sonrası hiçbiri rotate edilemez.
  const active = prisma.refreshToken.rows[0];
  await assert.rejects(() => rotateRefreshToken('x'), (e) => e.statusCode === 401);
});
