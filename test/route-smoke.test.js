// Smoke (regresyon koruması): GERÇEK router + middleware zincirini (router.use(authenticate)
// dahil) UÇTAN koşar. Diğer testler mockReq/mockRes ile controller'ı DOĞRUDAN çağırır →
// guard zincirleri (authenticate + plan/rol guard'ları) hiç yüklenmez; bir route guard'sız
// mount edilirse hiçbir test kırılmazdı. Bu smoke o boşluğu kapatır.
//
// NODE_ENV=test olduğundan server.js OTOMATİK listen ETMEZ (import yan-etkisi yok); app'i
// burada efemeral portta dinletiriz. server.js'in eager Redis bağlantıları (queue/connection)
// test ortamında Redis'siz → after()'da disconnect ile event-loop serbest bırakılır (CI-hang yok).
import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import app from '../server.js';
import prisma from '../services/db/prisma.js';
import { signToken } from '../middleware/auth.js';
import { connection, cacheConnection } from '../services/queue/connection.js';

let server;
let port;
let tokenA; // workspace A'daki CLIENT kullanıcının geçerli JWT'si

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  port = server.address().port;

  // Çapraz-workspace izolasyon (requireTenantAccess) smoke'u için minimal fixture:
  // A workspace'inde doğrulanmış bir CLIENT + B workspace'ine ait bir tenant.
  prisma.__seed('workspace', [
    { id: 'ws-A', name: 'A', plan: 'PRO' },
    { id: 'ws-B', name: 'B', plan: 'PRO' },
  ]);
  prisma.__seed('user', [
    { id: 'user-A', email: 'a@x.co', role: 'CLIENT', workspaceId: 'ws-A', sessionVersion: 0, emailVerifiedAt: new Date() },
  ]);
  prisma.__seed('tenant', [
    { id: 'tenant-B', workspaceId: 'ws-B', name: 'B tenant', websiteUrl: 'https://b.example' },
  ]);
  tokenA = signToken({ id: 'user-A', email: 'a@x.co', role: 'CLIENT', workspaceId: 'ws-A', sessionVersion: 0 });
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  connection.disconnect();
  cacheConnection.disconnect();
  await prisma.$disconnect?.();
});

test('korumalı route token olmadan 401 döner (authenticate zinciri gerçekten yüklü)', async () => {
  const res = await fetch(`http://127.0.0.1:${port}/api/tenants`, { method: 'GET' });
  assert.equal(res.status, 401, '/api/tenants router.use(authenticate) ile korunmalı');
});

test('public health route 200 döner (router montajı + handler zinciri çalışıyor)', async () => {
  const res = await fetch(`http://127.0.0.1:${port}/api/health`);
  assert.equal(res.status, 200);
});

test('çapraz-workspace tenant erişimi 403 (requireTenantAccess izolasyonu — IDOR koruması)', async () => {
  // A workspace'indeki CLIENT, B workspace'ine ait tenant'a geçerli token'la erişmeye çalışır.
  const res = await fetch(`http://127.0.0.1:${port}/api/tenants/tenant-B`, {
    headers: { authorization: `Bearer ${tokenA}` },
  });
  assert.equal(res.status, 403, 'başka workspace tenant\'ı 403 ile reddedilmeli');
});

test('kimlikli kullanıcı + var olmayan tenant 404 (guard zinciri authed koşuyor; blanket-403 değil)', async () => {
  // Geçerli token + var olmayan tenant → 404 (403 değil): guard'ın authed kullanıcıyı
  // körlemesine reddetmediğini, 403'ün ÖZELLİKLE sahiplik kontrolü olduğunu doğrular.
  const res = await fetch(`http://127.0.0.1:${port}/api/tenants/tenant-MISSING`, {
    headers: { authorization: `Bearer ${tokenA}` },
  });
  assert.equal(res.status, 404);
});
