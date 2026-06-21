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
import { connection, cacheConnection } from '../services/queue/connection.js';

let server;
let port;

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  port = server.address().port;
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
