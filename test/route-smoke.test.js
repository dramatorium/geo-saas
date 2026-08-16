// Smoke (regresyon koruması): GERÇEK router + middleware zincirini (router.use(authenticate)
// dahil) UÇTAN koşar. Diğer testler mockReq/mockRes ile controller'ı DOĞRUDAN çağırır →
// guard zincirleri (authenticate + plan/rol guard'ları) hiç yüklenmez; bir route guard'sız
// mount edilirse hiçbir test kırılmazdı. Bu smoke o boşluğu kapatır.
//
// NODE_ENV=test olduğundan server.js OTOMATİK listen ETMEZ (import yan-etkisi yok); app'i
// burada efemeral portta dinletiriz. server.js'in eager Redis bağlantıları (queue/connection)
// test ortamında Redis'siz → after()'da disconnect ile event-loop serbest bırakılır (CI-hang yok).
import { before, after, test } from 'node:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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

/* ═══════════ STUDIO ROTALARININ TAMAMI (08-17'de eklendi) ═══════════
   Bu smoke dosyasi tam da "bir rota koruma zinciri olmadan monte edilirse hicbir
   test kirilmaz" bosluguna karsi var. Studio ile birlikte 32 yeni rota geldi ve
   HICBIRI buraya girmemisti: hepsi yalnizca SERVIS seviyesinde test ediliyordu,
   yani `authenticate` + `requireTenantAccess` zinciri hic yuklenmiyordu.

   Rotalar KAYNAKTAN okunuyor, elle listelenmiyor: yarin eklenen bir rota da
   otomatik kapsansin. Elle liste, tam korumak istedigi seyi (yeni rotanin
   unutulmasi) kacirirdi.

   Iki yol da hiz sinirlayiciya ULASMIYOR, cunku sira: authenticate -> tenantAccess
   -> limiter. Kimliksiz istek 401'de, capraz-workspace istegi 403'te kesiliyor. */

const STUDIO_ROTA_KAYNAGI = path.join(
  path.dirname(fileURLToPath(import.meta.url)), '..', 'routes', 'studio.js',
);

function studioRotalari() {
  const src = readFileSync(STUDIO_ROTA_KAYNAGI, 'utf8');
  const liste = [];
  for (const m of src.matchAll(/router\.(get|post|put|patch|delete)\(\s*'([^']+)'/g)) {
    liste.push({ metod: m[1].toUpperCase(), desen: m[2] });
  }
  return liste;
}

/** `:tenantId` hedef tenant"a, diger parametreler zararsiz sahte kimlige baglanir. */
function yolYap(desen, tenantId) {
  return '/api/v1/studio' + desen
    .replace(':tenantId', tenantId)
    .replace(/:[A-Za-z]+/g, 'yok-boyle-bir-kayit');
}

test('STUDIO ROTALARININ TAMAMI token olmadan 401 döner', async () => {
  const rotalar = studioRotalari();
  assert.ok(rotalar.length >= 25, `Studio rotaları okunamadı (${rotalar.length} bulundu); desen değişmiş olabilir`);

  const kacaklar = [];
  for (const { metod, desen } of rotalar) {
    const res = await fetch(`http://127.0.0.1:${port}${yolYap(desen, 'tenant-B')}`, {
      method: metod,
      headers: { 'content-type': 'application/json' },
      body: metod === 'GET' || metod === 'DELETE' ? undefined : '{}',
    });
    if (res.status !== 401) kacaklar.push(`${metod} ${desen} -> ${res.status}`);
  }
  assert.deepEqual(kacaklar, [], 'kimlik kapısı olmayan Studio rotası:\n  ' + kacaklar.join('\n  '));
});

test('STUDIO ROTALARININ TAMAMI çapraz-workspace erişimde 403 döner (IDOR)', async () => {
  /* A workspace"indeki kullanıcı, B workspace"ine ait tenant"ın Studio uçlarına
     GEÇERLİ token"la giriyor. Sahiplik kapısı yoksa 200/404/500 döner ve bir
     müşteri diğerinin içeriğini okur ya da yazar. */
  const kacaklar = [];
  for (const { metod, desen } of studioRotalari()) {
    const res = await fetch(`http://127.0.0.1:${port}${yolYap(desen, 'tenant-B')}`, {
      method: metod,
      headers: { authorization: `Bearer ${tokenA}`, 'content-type': 'application/json' },
      body: metod === 'GET' || metod === 'DELETE' ? undefined : '{}',
    });
    if (res.status !== 403) kacaklar.push(`${metod} ${desen} -> ${res.status}`);
  }
  assert.deepEqual(kacaklar, [], 'sahiplik kapısı olmayan Studio rotası (IDOR):\n  ' + kacaklar.join('\n  '));
});
