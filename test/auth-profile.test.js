/**
 * Profil sekmesi backend'i: GET /api/auth/me + POST /api/auth/change-password.
 * Not: fakePrisma `select`'i yok sayar (tam satır döner) → password-exclusion
 * gerçek Prisma'nın işi; burada davranış (lookup, re-auth, bump) test edilir.
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import prisma from '../services/db/prisma.js';
import { getMe, changePassword } from '../controllers/authController.js';
import { mockReq, mockRes } from './helpers/http.js';
import env from '../config/env.js';

beforeEach(() => prisma.__reset());

async function seedUser() {
  const password = await bcrypt.hash('current-pass-1', env.BCRYPT_COST);
  prisma.__seed('user', [{
    id: 'u1', email: 'a@b.co', role: 'CLIENT', workspaceId: 'ws1', password,
    emailVerifiedAt: new Date(), sessionVersion: 0, createdAt: new Date('2026-06-01'),
  }]);
}

test('getMe: oturum kullanıcısının profilini döner', async () => {
  await seedUser();
  const res = mockRes();
  await getMe(mockReq({ user: { sub: 'u1' }, method: 'GET' }), res);
  assert.equal(res.body.user.email, 'a@b.co');
  assert.equal(res.body.user.role, 'CLIENT');
});

test('getMe: kullanıcı yoksa 401', async () => {
  await assert.rejects(getMe(mockReq({ user: { sub: 'yok' } }), mockRes()), /Oturum geçersiz/);
});

test('changePassword: doğru mevcut parola → parola + sessionVersion güncellenir, taze token döner', async () => {
  await seedUser();
  const res = mockRes();
  // guvenlik-izin: test parolasi, gercek sir degil
  await changePassword(mockReq({ user: { sub: 'u1' }, body: { currentPassword: 'current-pass-1', newPassword: 'brand-new-pass-2' } }), res);
  assert.equal(res.body.changed, true);
  assert.ok(res.body.token && res.body.refreshToken);
  const u = prisma.user.rows.find((r) => r.id === 'u1');
  assert.ok(await bcrypt.compare('brand-new-pass-2', u.password));
  assert.equal(u.sessionVersion, 1); // diğer oturumlar düşer
});

test('changePassword: yanlış mevcut parola → 401', async () => {
  await seedUser();
  await assert.rejects(
    // guvenlik-izin: test parolasi, gercek sir degil
    changePassword(mockReq({ user: { sub: 'u1' }, body: { currentPassword: 'yanlis', newPassword: 'brand-new-pass-2' } }), mockRes()),
    /Mevcut parola hatalı/,
  );
});

test('changePassword: zayıf yeni parola → 400', async () => {
  await seedUser();
  await assert.rejects(
    changePassword(mockReq({ user: { sub: 'u1' }, body: { currentPassword: 'current-pass-1', newPassword: 'kisa' } }), mockRes()),
    /en az 8/,
  );
});

test('changePassword: yeni parola eskiyle aynıysa → 400', async () => {
  await seedUser();
  await assert.rejects(
    changePassword(mockReq({ user: { sub: 'u1' }, body: { currentPassword: 'current-pass-1', newPassword: 'current-pass-1' } }), mockRes()),
    /farklı olmalı/,
  );
});
