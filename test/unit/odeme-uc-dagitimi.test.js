/**
 * Ödeme başlatma ucunun paket tipine göre dallanması.
 *
 * ⚠️⚠️ NEDEN VAR. Ödeme sayfası (`public/odeme.js`) TEK uca POST atıyor:
 *    `/api/v1/billing/checkout`. Tek çekim paketleri eklendiğinde o uç yalnız
 *    abonelik kataloğuna bakıyordu, yani banka kartı paketiyle gelen istek
 *    "Geçersiz abonelik paketi" ile 400 alıyordu ve sayfa ödeme yapamıyordu.
 *    Dallanma İSTEMCİDEN değil KATALOGDAN: paket kendi `billingType`ını
 *    taşıyor, sunucu ona bakıyor. Aksi hâlde ödeme ürününü kullanıcı seçerdi.
 */

import { afterEach, beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../../services/db/prisma.js';
import { checkout, oneTimeCheckout } from '../../controllers/billingController.js';

const WS = 'ws-dagitim';
const USER = 'u-dagitim';

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'W', plan: 'FREE', planSource: 'MANUAL', planPaidUntil: null }]);
  prisma.__seed('user', [{ id: USER, email: 'a@b.com', workspaceId: WS }]);
  mock.method(globalThis, 'fetch', async () => ({
    ok: true, status: 200,
    json: async () => ({ status: 'success', token: 'tok-x', checkoutFormContent: '<x>' }),
  }));
});
afterEach(() => mock.restoreAll());

const PROFIL = {
  contactName: 'Ad Soyad', gsmNumber: '+905551112233', identityNumber: '11111111111',
  address: 'Adres Mahallesi 1', city: 'İstanbul', country: 'Türkiye', zipCode: '34000',
};

function sahteYanit() {
  const y = { kod: null, govde: null };
  return {
    yanit: {
      status(k) { y.kod = k; return this; },
      json(g) { y.govde = g; return this; },
    },
    y,
  };
}

function istek(packageId) {
  return { user: { workspaceId: WS, sub: USER }, body: { packageId, billingProfile: PROFIL } };
}

test('DAGITIM: TEK CEKIM paketi tek cekim akisina gidiyor', async () => {
  const { yanit, y } = sahteYanit();
  await checkout(istek('yapay-zeka-danismanlik-tek-aylik'), yanit);

  assert.equal(y.kod, 201);
  assert.equal(y.govde.message, 'Ödeme başlatıldı.');
  const kayit = await prisma.payment.findUnique({ where: { providerRef: 'tok-x' } });
  assert.equal(kayit.billingType, 'ONE_TIME', 'tek cekim paketi abonelik olarak islendi');
});

test('DAGITIM: ABONELIK paketi eski akista kaliyor', async () => {
  /* Regresyon kapisi: dallanma eklenirken mevcut yol bozulmamali. */
  const { yanit, y } = sahteYanit();
  await checkout(istek('yapay-zeka-danismanlik'), yanit);

  assert.equal(y.kod, 201);
  assert.equal(y.govde.message, 'Abonelik ödemesi başlatıldı.');
  const kayit = await prisma.payment.findUnique({ where: { providerRef: 'tok-x' } });
  assert.equal(kayit.billingType, 'SUBSCRIPTION');
});

test('DAGITIM: BILINMEYEN paket abonelik dalina dusup hata veriyor', async () => {
  /* Katalogda olmayan paket tek cekim SAYILMAMALI; abonelik dogrulamasina
     dusup anlamli hata vermeli. */
  const { yanit } = sahteYanit();
  await assert.rejects(() => checkout(istek('olmayan-paket'), yanit), /paket/i);
});

test('⚠️ DAGITIM: adres TIP BELIRLEMIYOR, katalog belirliyor', async () => {
  /* `/one-time/checkout` adresine ABONELIK paketi gonderilirse abonelik olarak
     islenmeli. Adres bir niyet beyani, yetki degil; aksi halde istemci adres
     secerek odeme urununu belirlerdi. */
  const { yanit, y } = sahteYanit();
  await oneTimeCheckout(istek('yapay-zeka-danismanlik'), yanit);

  assert.equal(y.govde.message, 'Abonelik ödemesi başlatıldı.');
  const kayit = await prisma.payment.findUnique({ where: { providerRef: 'tok-x' } });
  assert.equal(kayit.billingType, 'SUBSCRIPTION', 'adres tipi ezdi');
});

test('DAGITIM: iki uc de AYNI sonucu veriyor (tek uygulama)', async () => {
  const a = sahteYanit();
  await checkout(istek('yapay-zeka-danismanlik-tek-yillik'), a.yanit);
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'W', plan: 'FREE', planSource: 'MANUAL', planPaidUntil: null }]);
  prisma.__seed('user', [{ id: USER, email: 'a@b.com', workspaceId: WS }]);
  const b = sahteYanit();
  await oneTimeCheckout(istek('yapay-zeka-danismanlik-tek-yillik'), b.yanit);

  assert.equal(a.y.govde.message, b.y.govde.message);
  assert.equal(a.y.kod, b.y.kod);
});

/* ─────────────── Panel görünürlüğü ─────────────── */

test('⚠️⚠️ PANEL: bayrak KAPALIYKEN test paketi katalogda GORUNMUYOR', async () => {
  /* Panel kart izgarasi bu listeden besleniyor; bayrak kapaliyken ₺100'e PRO
     veren bir kart gercek paketlerin yaninda satilik gorunemez. */
  const { getStatus } = await import('../../controllers/billingController.js');
  const { yanit, y } = sahteYanit();
  await getStatus({ user: { workspaceId: WS, sub: USER, role: 'CLIENT' } }, yanit);
  const testler = (y.govde.packages || []).filter((p) => p.testPaketi);
  assert.deepEqual(testler, [], 'bayrak kapaliyken test paketi katalogda');
});
