/**
 * `requireTenantAccess` — DAVRANIŞSAL nöbetçi.
 *
 * ⚠️⚠️ NEDEN AYRI DOSYA (2026-08-22 mutasyon kampanyası bulgusu).
 *    `test/tenant-route-guard.test.js` YAPISAL: `:tenantId` alan her rotanın
 *    kapıyı TAKTIĞINI sınıyor. Kapının kendisinin NE YAPTIĞINI sınayan yer
 *    yoktu. Ölçüldü: `req.user?.workspaceId &&` doğruluk kontrolü kaldırıldı ve
 *    SÜİT YEŞİL KALDI.
 *
 * ⚠️⚠️ O KONTROLÜN KAPATTIĞI DELİK SOMUT VE ULAŞILABİLİR. Şemada hem
 *    `User.workspaceId` hem `Tenant.workspaceId` nullable ve ilişki
 *    `onDelete: SetNull`: bir workspace silindiğinde HEM kullanıcı HEM kiracı
 *    `null` kalıyor. Doğruluk kontrolü olmadan `null === null` doğru çıkıyor ve
 *    workspace'i olmayan bir kullanıcı, SAHİPSİZ her kiracının verisine
 *    erişebiliyor. Çok-kiracılı bir üründe en yüksek etkili hata sınıfı bu
 *    (IDOR).
 *
 * ⚠️ `middleware/auth.js` süitte import EDİLEBİLİYOR (Redis'e bağlanmıyor);
 *    ölçüldü. Prisma sahte istemciye bağlı (test/setup.js).
 */
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { requireTenantAccess } from '../middleware/auth.js';

/** Kapıyı çalıştırır; `next`e geçen hatayı (ya da null) döndürür. */
async function kapidanGecir({ tenantId, user }) {
  const req = { params: { id: tenantId }, user };
  const res = {};
  let hata = null;
  let gecti = false;
  await new Promise((coz) => {
    requireTenantAccess((r) => r.params.id)(req, res, (e) => {
      if (e) hata = e; else gecti = true;
      coz();
    });
  });
  return { hata, gecti, req };
}

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('tenant', [
    { id: 'tn-a', name: 'A', url: 'https://a.com', slug: 'a-slug', workspaceId: 'ws-1' },
    { id: 'tn-b', name: 'B', url: 'https://b.com', slug: 'b-slug', workspaceId: 'ws-2' },
    /* ⚠️ SAHİPSİZ kiracı: workspace silinince `onDelete: SetNull` bunu üretiyor. */
    { id: 'tn-sahipsiz', name: 'C', url: 'https://c.com', slug: 'c-slug', workspaceId: null },
  ]);
});

/* ═══════ Asıl bulgu ═══════ */

test('⚠️⚠️ WORKSPACE\'İ OLMAYAN kullanıcı SAHİPSİZ kiracıya erişemiyor', async () => {
  /* Doğruluk kontrolü kaldırılınca `null === null` doğru çıkıyor ve erişim
     AÇILIYOR. Workspace silinmesi ikisini de aynı anda `null` yapabildiği için
     senaryo teorik değil. */
  const r = await kapidanGecir({
    tenantId: 'tn-sahipsiz',
    user: { role: 'CLIENT', workspaceId: null },
  });
  assert.equal(r.gecti, false, 'workspace\'siz kullanıcı sahipsiz kiracıya girdi (IDOR)');
  assert.equal(r.hata?.statusCode, 403);
});

test('⚠️ workspace\'i OLAN kullanıcı SAHİPSİZ kiracıya da erişemiyor', async () => {
  const r = await kapidanGecir({
    tenantId: 'tn-sahipsiz',
    user: { role: 'CLIENT', workspaceId: 'ws-1' },
  });
  assert.equal(r.gecti, false);
  assert.equal(r.hata?.statusCode, 403);
});

test('⚠️ workspace\'siz kullanıcı SAHİPLİ bir kiracıya da erişemiyor', async () => {
  const r = await kapidanGecir({
    tenantId: 'tn-a',
    user: { role: 'CLIENT', workspaceId: null },
  });
  assert.equal(r.gecti, false);
  assert.equal(r.hata?.statusCode, 403);
});

/* ═══════ Aşırı düzeltme kontrolü: meşru erişim çalışmalı ═══════ */

test('kendi workspace\'indeki kiracıya erişim AÇIK', async () => {
  const r = await kapidanGecir({ tenantId: 'tn-a', user: { role: 'CLIENT', workspaceId: 'ws-1' } });
  assert.equal(r.gecti, true, 'meşru erişim kapandı');
  assert.equal(r.req.tenantId, 'tn-a');
});

test('⚠️⚠️ BAŞKA workspace\'in kiracısı 403 (kapının varlık sebebi)', async () => {
  const r = await kapidanGecir({ tenantId: 'tn-b', user: { role: 'CLIENT', workspaceId: 'ws-1' } });
  assert.equal(r.gecti, false, 'çapraz kiracı erişimi açık: IDOR');
  assert.equal(r.hata?.statusCode, 403);
});

test('ADMIN her kiracıya erişebiliyor (bilinçli global yetki)', async () => {
  for (const id of ['tn-a', 'tn-b', 'tn-sahipsiz']) {
    const r = await kapidanGecir({ tenantId: id, user: { role: 'ADMIN', workspaceId: null } });
    assert.equal(r.gecti, true, `ADMIN ${id} kiracısına erişemedi`);
  }
});

/* ═══════ Çözümleme yolu ═══════ */

test('⚠️ SLUG ile gelen istek gerçek id\'ye çevriliyor (şeffaf rewrite)', async () => {
  /* URL ham CUID yerine slug taşıyabiliyor; handler'lar ve alt sorgular GERÇEK
     id kullanmalı, yoksa kapsam filtreleri slug ile eşleşmez. */
  const r = await kapidanGecir({ tenantId: 'a-slug', user: { role: 'CLIENT', workspaceId: 'ws-1' } });
  assert.equal(r.gecti, true);
  assert.equal(r.req.params.id, 'tn-a', 'slug gerçek id\'ye çevrilmedi');
  assert.equal(r.req.params.tenantId, 'tn-a');
  assert.equal(r.req.tenantId, 'tn-a');
});

test('⚠️ SLUG yolu da sahiplik doğruluyor (rewrite kapıyı atlamıyor)', async () => {
  const r = await kapidanGecir({ tenantId: 'b-slug', user: { role: 'CLIENT', workspaceId: 'ws-1' } });
  assert.equal(r.gecti, false, 'slug üzerinden çapraz kiracı erişimi açık');
  assert.equal(r.hata?.statusCode, 403);
});

test('olmayan kiracı 404, 403 değil', async () => {
  const r = await kapidanGecir({ tenantId: 'yok-boyle', user: { role: 'CLIENT', workspaceId: 'ws-1' } });
  assert.equal(r.gecti, false);
  assert.equal(r.hata?.statusCode, 404);
});

test('⚠️ kullanıcı hiç yoksa (kimlik doğrulanmamış) geçiş YOK', async () => {
  const r = await kapidanGecir({ tenantId: 'tn-a', user: undefined });
  assert.equal(r.gecti, false, 'kimliksiz istek kiracı kapısından geçti');
});
