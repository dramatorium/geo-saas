// Hesap-bazlı brute-force kilidi (#3): login(), parola doğrulamadan ÖNCE aynı e-posta
// veya IP için penceredeki başarısız denemeleri (login_failed audit) sayar → eşik aşılınca
// 429. IP-bazlı authLimiter'a EK katman (e-posta hedefli deneme + Redis düşse bile DB-temelli).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { login } from '../controllers/authController.js';
import { mockReq, mockRes } from './helpers/http.js';

const EMAIL = 'victim@example.com';
const IP = '203.0.113.7';

beforeEach(() => prisma.__reset());

function seedFailures(n, { email = EMAIL, ip = IP, action = 'login_failed' } = {}) {
  const rows = [];
  for (let i = 0; i < n; i += 1) {
    rows.push({ id: `af-${action}-${i}-${Math.random().toString(36).slice(2)}`, action, ip, meta: { email }, createdAt: new Date() });
  }
  prisma.__seed('auditLog', rows);
}

test('aynı e-posta için eşik (5) aşılınca login 429 (kilit)', async () => {
  seedFailures(5);
  await assert.rejects(
    login(mockReq({ body: { email: EMAIL, password: 'guess' }, ip: IP }), mockRes()),
    (err) => /başarısız giriş/i.test(err.message),
    'eşik üstü e-posta denemesi 429 ile kilitlenmeli'
  );
});

test('eşik altında kilit YOK → normal kimlik akışı (kullanıcı yok → geçersiz kimlik)', async () => {
  seedFailures(2);
  await assert.rejects(
    login(mockReq({ body: { email: EMAIL, password: 'guess' }, ip: IP }), mockRes()),
    (err) => /geçersiz kimlik/i.test(err.message),
    'eşik altında login parola akışına geçmeli (kilit değil)'
  );
});

test('aynı IP için eşik (20) aşılınca farklı e-postada bile 429', async () => {
  for (let i = 0; i < 20; i += 1) seedFailures(1, { email: `u${i}@spam.com` });
  await assert.rejects(
    login(mockReq({ body: { email: 'fresh@example.com', password: 'x' }, ip: IP }), mockRes()),
    (err) => /başarısız giriş/i.test(err.message),
    'IP eşiği aşılınca yeni e-posta da kilitlenmeli'
  );
});

test('eski denemeler (pencere dışı) sayılmaz → kilit yok', async () => {
  const old = new Date(Date.now() - 60 * 60 * 1000); // 60 dk önce (15 dk pencere dışı)
  const rows = [];
  for (let i = 0; i < 10; i += 1) {
    rows.push({ id: `old-${i}`, action: 'login_failed', ip: IP, meta: { email: EMAIL }, createdAt: old });
  }
  prisma.__seed('auditLog', rows);
  await assert.rejects(
    login(mockReq({ body: { email: EMAIL, password: 'guess' }, ip: IP }), mockRes()),
    (err) => /geçersiz kimlik/i.test(err.message),
    'pencere dışı eski denemeler kilit tetiklememeli'
  );
});
