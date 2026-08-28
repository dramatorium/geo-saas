/**
 * Operasyon health koruması (#19) — /deep public olmamalı.
 * healthAuth: doğru X-Health-Token geçer; token yok/yanlış + JWT yok → 401.
 *
 * ⚠️⚠️ BU DOSYA KENDİ KÖR NOKTASINI YAZIYORDU: "(ADMIN-JWT yolu zaten
 *    authenticate/checkRole testleriyle kapsanıyor.)" Cümle yanlıştı ve
 *    2026-08-28 mutasyon kampanyasında ölçüldü. `checkRole`u AYRI sınamak,
 *    `healthAuth`ın HANGİ rolü geçirdiğini sınamaz. Mutasyon:
 *      middleware/healthAuth.js:38
 *      -    return checkRole(['ADMIN'])(req, res, next);
 *      +    return checkRole(['ADMIN', 'CLIENT'])(req, res, next);
 *    Süit 3246/3246 YEŞİL kaldı.
 *
 * ⚠️⚠️ NEDEN AĞIR: `GET /api/v1/health/deep` bu kapının arkasında ve DB/Redis
 *    HATA MESAJLARINI, kuyruk derinliklerini, sağlayıcı anahtar durumunu ve
 *    sürümü döndürüyor. Rol genişlerse giriş yapmış HERHANGİ bir müşteri iç
 *    telemetriyi okur. 401/200 ayrımı hiç değişmediği için yukarıdaki üç test
 *    (ve her türlü "public değil" göstergesi) yeşil kalır: kayma SESSİZDİR.
 *    Rol listesini kilitleyen tek yer aşağıdaki iki test.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { healthAuth, checkHealthToken } from '../../middleware/healthAuth.js';
import { signToken } from '../../middleware/auth.js';
import prisma from '../../services/db/prisma.js';

// test/setup.js ile aynı değer.
const TOKEN = 'test-health-check-token-please-change';

function capture() {
  const next = (err) => { next.calls.push(err); };
  next.calls = [];
  return next;
}

test('checkHealthToken sabit-zamanlı eşleşir; boş/uzunluk farkını reddeder', () => {
  assert.equal(checkHealthToken('abc', 'abc'), true);
  assert.equal(checkHealthToken('abc', 'abd'), false);
  assert.equal(checkHealthToken('abc', 'abcd'), false); // uzunluk farkı
  assert.equal(checkHealthToken('', ''), false);         // boş asla geçerli değil
  assert.equal(checkHealthToken(undefined, TOKEN), false);
  assert.equal(checkHealthToken(TOKEN, undefined), false);
});

test('healthAuth doğru X-Health-Token ile hatasız geçer', () => {
  const next = capture();
  healthAuth({ headers: { 'x-health-token': TOKEN } }, {}, next);
  assert.equal(next.calls.length, 1);
  assert.equal(next.calls[0], undefined); // next() — hata yok
});

test('healthAuth yanlış token + JWT yok → 401', () => {
  const next = capture();
  healthAuth({ headers: { 'x-health-token': 'yanlis-token' } }, {}, next);
  assert.equal(next.calls.length, 1);
  assert.ok(next.calls[0] instanceof Error);
  assert.equal(next.calls[0].statusCode, 401);
});

test('healthAuth token yok + JWT yok → 401 (public DEĞİL)', () => {
  const next = capture();
  healthAuth({ headers: {} }, {}, next);
  assert.equal(next.calls.length, 1);
  assert.ok(next.calls[0] instanceof Error);
  assert.equal(next.calls[0].statusCode, 401);
});

/* ── ROL KAPISI: healthAuth HANGİ rolü geçiriyor ──────────────────────────
   ⚠️ Token yolu bilerek KULLANILMIYOR: `X-Health-Token` gönderilirse birinci
      dal geçer ve rol hiç sorulmaz. Rolü ölçmek için token'sız gelmek şart. */

const ADMIN = 'usr-health-admin';
const CLIENT = 'usr-health-client';

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('user', [
    { id: ADMIN, email: 'admin@okami.test', role: 'ADMIN', sessionVersion: 0, emailVerifiedAt: new Date(), workspaceId: null },
    { id: CLIENT, email: 'client@okami.test', role: 'CLIENT', sessionVersion: 0, emailVerifiedAt: new Date(), workspaceId: 'ws-health' },
  ]);
  prisma.__seed('workspace', [{ id: 'ws-health', name: 'Health W', plan: 'PRO' }]);
});

/** `healthAuth` zinciri asenkron (authenticate DB okuyor); next'i bekliyoruz. */
function kapidanGecir(user) {
  const req = { headers: { authorization: `Bearer ${signToken(user)}` } };
  return new Promise((resolve) => { healthAuth(req, {}, (err) => resolve({ err, req })); });
}

test('⚠️⚠️ geçerli CLIENT JWT`si /deep kapısından GEÇEMİYOR (403)', async () => {
  const { err } = await kapidanGecir({
    id: CLIENT, role: 'CLIENT', workspaceId: 'ws-health', email: 'client@okami.test', sessionVersion: 0,
  });

  assert.ok(err instanceof Error, 'CLIENT iç telemetriye erişti: DB/Redis hata mesajları ve kuyruk derinlikleri müşteriye açık');
  assert.equal(err.statusCode, 403,
    '401 değil 403 beklenir: kimlik geçerli, YETKİ yok. 401 gelirse kimlik zinciri kırılmış demektir.');
});

test('⚠️⚠️ geçerli ADMIN JWT`si /deep kapısından GEÇİYOR (aşırı düzeltme yok)', async () => {
  const { err, req } = await kapidanGecir({
    id: ADMIN, role: 'ADMIN', workspaceId: null, email: 'admin@okami.test', sessionVersion: 0,
  });

  assert.equal(err, undefined, 'ADMIN da bloklandı: operatör kendi sağlık ucunu okuyamaz');
  assert.equal(req.user.role, 'ADMIN');
});

test('⚠️ rol kararı JWT`nin İDDİASINA değil VERİTABANINA bakıyor', async () => {
  /* ⚠️ `authenticate` rolü DB`den yeniden okuyor (payload`ı eziyor). Bu iddia
     olmazsa, rolü token`dan okuyan bir gerileme sessizce geçerdi: CLIENT kendi
     token`ında `role: 'ADMIN'` yazdıramaz ama imzalı eski bir token rol
     düşürüldükten sonra da geçerdi. */
  await prisma.user.update({ where: { id: ADMIN }, data: { role: 'CLIENT' } });
  const { err } = await kapidanGecir({
    id: ADMIN, role: 'ADMIN', workspaceId: null, email: 'admin@okami.test', sessionVersion: 0,
  });

  assert.ok(err instanceof Error, 'token ADMIN diyor diye geçirildi; rol veritabanından okunmuyor');
  assert.equal(err.statusCode, 403);
});
