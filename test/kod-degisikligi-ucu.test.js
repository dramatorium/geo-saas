/**
 * `/api/v1/kod-degisikligi/...` uçlarının nöbetçileri.
 *
 * ⚠️⚠️ BU YÜZEY MÜŞTERİNİN CANLI SAYFASINI DEĞİŞTİREN İŞİ YETKİLENDİRİYOR.
 *    Panelin geri kalanı ETKİSİZ malzeme üretiyor (JSON-LD, meta, llms.txt);
 *    yanlış olsa bile sayfa çalışmaya devam ediyor. Buradan onaylanan bir
 *    satır var olan işaretlemeyi değiştiriyor ve yanlışsa sayfa bozulur.
 *
 * ⚠️⚠️ CONTROLLER DOĞRUDAN ÇAĞRILIYOR, ROTA ZİNCİRİ IMPORT EDİLMİYOR.
 *    `routes/*.js` zincirini bir teste almak Redis bağlantısı açıyor ve
 *    hermetik süit ASILI KALIYOR (bu depoda bir kez yaşandı, uyarısı
 *    `test/tenant-route-guard.test.js` başında). Rota katmanının kapıları
 *    kaynak üzerinden ayrıca kilitleniyor.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import express from 'express';
import http from 'node:http';

import prisma from '../services/db/prisma.js';
import { mockReq, mockRes } from './helpers/http.js';
import {
  ozetHandler, sayfaHandler, yazHandler, onaylaHandler, reddetHandler,
  uygulaHandler, tekUygulaHandler, geriAlmaPlaniHandler, geriAlHandler,
} from '../controllers/kodDegisikligiController.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const T = 'tenant_kd';
const KULLANICI = 'user_kd';

let sayac = 0;

beforeEach(() => {
  prisma.__reset();
  /* ⚠️ Sayaç her testte sıfırlanıyor: aksi hâlde ikinci testten itibaren
     satır kimlikleri `k3`, `k4`... oluyor ve iddialar `k1`i arayıp `null`
     buluyordu. Kendi nöbetçim yakaladı. */
  sayac = 0;
  prisma.__seed('workspace', [{ id: 'ws-kd', name: 'A', plan: 'PRO' }]);
  prisma.__seed('tenant', [{ id: T, name: 'A', url: 'https://a.com', workspaceId: 'ws-kd' }]);
});

function satir(ek = {}) {
  sayac += 1;
  return {
    id: `k${sayac}`,
    tenantId: T,
    sayfaUrl: 'https://a.com/hizmet',
    tur: 'GORSEL_LAZY',
    kademe: 1,
    hedef: 'govde',
    kanal: 'WORDPRESS',
    durum: 'ONERILDI',
    oncesi: `<img src="${sayac}.jpg">`,
    sonrasi: `<img src="${sayac}.jpg" loading="lazy">`,
    onaylayanId: null,
    uygulananAn: null,
    dogrulananAn: null,
    geriAlinanAn: null,
    hataMesaji: null,
    createdAt: new Date(2026, 8, 1, 0, 0, sayac),
    ...ek,
  };
}

function istek(ek = {}) {
  return mockReq({
    user: { sub: KULLANICI, role: 'CLIENT', workspaceId: 'ws-kd' },
    params: { tenantId: T },
    ...ek,
  });
}

/* ───────────────── okuma ───────────────── */

test('özet defterdeki satırları veriyor', async () => {
  prisma.__seed('sayfaDegisikligi', [satir(), satir({ durum: 'UYGULANDI', uygulananAn: new Date() })]);
  const res = mockRes();
  await ozetHandler(istek(), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.ozet.toplam, 2);
});

test('⚠️⚠️ SAYFA PARAMETRESİ ZORUNLU', async () => {
  /* Sayfasız bir liste "sitenin tamamı" demek olurdu. */
  await assert.rejects(() => sayfaHandler(istek({ query: {} }), mockRes()), /Sayfa adresi zorunlu/);
});

test('sayfa listesi yalnız o sayfanın satırlarını veriyor', async () => {
  prisma.__seed('sayfaDegisikligi', [
    satir({ sayfaUrl: 'https://a.com/hizmet' }),
    satir({ sayfaUrl: 'https://a.com/iletisim' }),
  ]);
  const res = mockRes();
  await sayfaHandler(istek({ query: { sayfa: 'https://a.com/hizmet' } }), res);
  assert.equal(res.body.degisiklikler.length, 1);
});

/* ───────────────── onay kapısı ───────────────── */

test('⚠️⚠️ ONAYLAYAN JETONDAN OKUNUYOR, GÖVDEDEN DEĞİL', async () => {
  /* Gövdeden almak, isteyenin kendini başkası olarak yazmasına izin verirdi
     ve kademe 2 kapısı tam olarak bu alana bakıyor. */
  prisma.__seed('sayfaDegisikligi', [satir({ kademe: 2, tur: 'SCRIPT_DEFER' })]);
  const res = mockRes();
  await onaylaHandler(istek({ body: { idler: ['k1'], kullaniciId: 'BASKASI', onaylayanId: 'BASKASI' } }), res);

  const kayit = await prisma.sayfaDegisikligi.findUnique({ where: { id: 'k1' } });
  assert.equal(kayit.onaylayanId, KULLANICI, 'gövdeden gelen kimlik kullanılmış');
  assert.notEqual(kayit.onaylayanId, 'BASKASI');
});

test('⚠️⚠️ REDDEDEN KİŞİ ONAYLAYAN ALANINA YAZILMIYOR', async () => {
  /* Reddedilmiş bir satır "onaylayanı var" görünürse, ileride açılan bir
     geçişte kademe 2 kapısı yanlış tarafa düşer. */
  prisma.__seed('sayfaDegisikligi', [satir({ kademe: 2, tur: 'SCRIPT_DEFER' })]);
  await reddetHandler(istek({ body: { id: 'k1', gerekce: 'gerek yok' } }), mockRes());

  const kayit = await prisma.sayfaDegisikligi.findUnique({ where: { id: 'k1' } });
  assert.equal(kayit.durum, 'REDDEDILDI');
  assert.equal(kayit.onaylayanId, null, 'reddeden kişi onaylayan alanına yazılmış');
});

test('⚠️⚠️ KADEME 2 ONAYSIZ UYGULANAMIYOR (uç kapıyı gevşetmiyor)', async () => {
  prisma.__seed('sayfaDegisikligi', [satir({ kademe: 2, tur: 'SCRIPT_DEFER', durum: 'ONERILDI' })]);
  await assert.rejects(() => tekUygulaHandler(mockReq({
    user: { sub: KULLANICI, role: 'CLIENT', workspaceId: 'ws-kd' },
    params: { tenantId: T, degisiklikId: 'k1' },
    body: { govdeAcik: true },
  }), mockRes()), /onaylaması gerekiyor/);

  const kayit = await prisma.sayfaDegisikligi.findUnique({ where: { id: 'k1' } });
  assert.notEqual(kayit.durum, 'UYGULANDI', 'onaysız kademe 2 uygulanmış');
});

test('⚠️⚠️ TOPLU UÇ KIRILABİLİR KADEMEYİ KABUL ETMİYOR', async () => {
  /* Kırk değişikliği tek seferde basıp sayfa bozulduğunda hangisinin
     bozduğunu bulmak, kırılabilen kademelerde imkânsıza yakın. */
  prisma.__seed('sayfaDegisikligi', [satir({ kademe: 1, durum: 'ONAYLI', onaylayanId: KULLANICI })]);
  await assert.rejects(
    () => uygulaHandler(istek({ body: { idler: ['k1'], govdeAcik: true } }), mockRes()),
    /toplu uygulanamayacak/
  );
});

test('⚠️ toplu uç kademe 0\'ı uyguluyor', async () => {
  prisma.__seed('sayfaDegisikligi', [
    satir({ kademe: 0, tur: 'ALT_METIN', durum: 'ONAYLI', onaylayanId: KULLANICI }),
    satir({ kademe: 0, tur: 'IC_BAGLANTI', durum: 'ONAYLI', onaylayanId: KULLANICI }),
  ]);
  await uygulaHandler(istek({ body: { idler: ['k1', 'k2'], govdeAcik: true } }), mockRes());
  for (const id of ['k1', 'k2']) {
    const kayit = await prisma.sayfaDegisikligi.findUnique({ where: { id } });
    assert.equal(kayit.durum, 'UYGULANDI');
  }
});

test('boş seçim reddediliyor', async () => {
  for (const govde of [{}, { idler: [] }, { idler: [''] }, { idler: [1] }]) {
    await assert.rejects(() => onaylaHandler(istek({ body: govde }), mockRes()));
    await assert.rejects(() => uygulaHandler(istek({ body: govde }), mockRes()));
  }
});

/* ───────────────── gövde açık mı: üç değer ───────────────── */

function tekIstek(ek = {}) {
  return mockReq({
    user: { sub: KULLANICI, role: 'CLIENT', workspaceId: 'ws-kd' },
    params: { tenantId: T, degisiklikId: 'k1' },
    ...ek,
  });
}

test('⚠️⚠️ `govdeAcik` VERİLMEZSE "AÇIK" SAYILMIYOR', async () => {
  /* WordPress eklentisi `apply_body` ayarını sunucuya bildirmiyor; bilmemek
     "evet" değil. Verilmeyen değeri açık saymak, uygulanmayacak bir
     değişikliği uygulanmış göstermek olurdu. */
  prisma.__seed('sayfaDegisikligi', [satir({ durum: 'ONAYLI', onaylayanId: KULLANICI })]);
  await assert.rejects(() => tekUygulaHandler(tekIstek({ body: {} }), mockRes()));

  const kayit = await prisma.sayfaDegisikligi.findUnique({ where: { id: 'k1' } });
  assert.notEqual(kayit.durum, 'UYGULANDI', 'bilinmeyen kanal durumu "açık" sayılmış');
});

test('⚠️ `govdeAcik` açıkça bildirilince uygulanabiliyor', async () => {
  prisma.__seed('sayfaDegisikligi', [satir({ durum: 'ONAYLI', onaylayanId: KULLANICI })]);
  await tekUygulaHandler(tekIstek({ body: { govdeAcik: true } }), mockRes());
  const kayit = await prisma.sayfaDegisikligi.findUnique({ where: { id: 'k1' } });
  assert.equal(kayit.durum, 'UYGULANDI');
});

test('⚠️ dize biçimindeki bayrak da okunuyor (sorgu dizesi `true`/`1`)', async () => {
  prisma.__seed('sayfaDegisikligi', [satir({ durum: 'UYGULANDI', onaylayanId: KULLANICI, uygulananAn: new Date() })]);
  const res = mockRes();
  await geriAlmaPlaniHandler(mockReq({
    user: { sub: KULLANICI, role: 'CLIENT', workspaceId: 'ws-kd' },
    params: { tenantId: T, degisiklikId: 'k1' },
    query: { govdeAcik: 'true' },
  }), res);
  assert.equal(res.body.plan.geriAlinabilir, true);
});

/* ───────────────── geri alma ───────────────── */

test('⚠️⚠️ `oncesi` OLMAYAN SATIR GERİ ALINAMIYOR ve sebebi söyleniyor', async () => {
  prisma.__seed('sayfaDegisikligi', [
    satir({ durum: 'UYGULANDI', oncesi: null, uygulananAn: new Date() }),
  ]);
  const res = mockRes();
  await geriAlmaPlaniHandler(mockReq({
    user: { sub: KULLANICI, role: 'CLIENT', workspaceId: 'ws-kd' },
    params: { tenantId: T, degisiklikId: 'k1' },
    query: { govdeAcik: 'true' },
  }), res);
  assert.equal(res.body.plan.geriAlinabilir, false);
  assert.ok(res.body.plan.sebep, 'geri alınamama sebebi söylenmiyor');

  await assert.rejects(() => geriAlHandler(mockReq({
    user: { sub: KULLANICI, role: 'CLIENT', workspaceId: 'ws-kd' },
    params: { tenantId: T, degisiklikId: 'k1' },
    body: { govdeAcik: true },
  }), mockRes()));
});

test('⚠️ uygulanmış satır geri alınabiliyor', async () => {
  prisma.__seed('sayfaDegisikligi', [
    satir({ durum: 'UYGULANDI', onaylayanId: KULLANICI, uygulananAn: new Date() }),
  ]);
  await geriAlHandler(mockReq({
    user: { sub: KULLANICI, role: 'CLIENT', workspaceId: 'ws-kd' },
    params: { tenantId: T, degisiklikId: 'k1' },
    body: { govdeAcik: true },
  }), mockRes());
  const kayit = await prisma.sayfaDegisikligi.findUnique({ where: { id: 'k1' } });
  assert.equal(kayit.durum, 'GERI_ALINDI');
});

/* ───────────────── rota katmanı ───────────────── */

const rota = () => readFileSync(path.join(KOK, 'routes/kodDegisikligi.js'), 'utf8');

test('⚠️⚠️ HER UÇ KİMLİK DOĞRULAMASI VE KİRACI KAPISI ALTINDA', async () => {
  const kod = rota();
  assert.match(kod, /router\.use\(authenticate\)/, 'kimlik doğrulaması dosya seviyesinde değil');
  assert.match(kod, /router\.use\('\/:tenantId', requireTenantAccess/, 'kiracı kapısı dosya seviyesinde değil');
  /* ⚠️ GEVŞEK KİMLİK YOLU KULLANILMIYOR: buradaki bir onay canlı sayfayı
     değiştiriyor ve doğrulanmamış hesabın böyle bir yetkisi olamaz.
     ⚠️⚠️ YORUMLAR SİLİNİYOR: bu iddia ilk yazıldığında dosyanın KENDİ
        açıklamasına takılıp kırmızı döndü. Aynı zayıflık bu depoda üç kez
        yakalandı; kaynak arayan her nöbetçi yorumları temizlemek zorunda. */
  const govde = kod.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.ok(!govde.includes('authenticateOnboarding'), 'gevşetilmiş kimlik yolu kullanılmış');
});

test('⚠️⚠️ YAZAN UÇLAR YAZMA SINIRLAYICISINDA', async () => {
  const kod = rota();
  const postlar = [...kod.matchAll(/router\.post\([^)]*?\)/gs)];
  assert.ok(postlar.length >= 6, `yazan uç bulunamadı (${postlar.length}); nöbetçi boşa dönüyor`);
  for (const p of postlar) {
    assert.match(p[0], /writeLimiter/, `yazma sınırlayıcısı olmayan uç: ${p[0].slice(0, 60)}`);
  }
});

test('⚠️⚠️ ROUTER SUNUCUYA BAĞLI (ölü rota değil)', async () => {
  /* Bu depoda dört kez yakalanan sınıf: kod pakette var ama çağrılmıyor.
     Değişiklik defteri bir tur boyunca tam olarak bu durumdaydı. */
  const sunucu = readFileSync(path.join(KOK, 'server.js'), 'utf8');
  assert.match(sunucu, /import kodDegisikligiRouter from '\.\/routes\/kodDegisikligi\.js'/);
  assert.match(sunucu, /app\.use\('\/api\/v1\/kod-degisikligi', kodDegisikligiRouter\)/);
});

test('⚠️ controller ikinci bir kural seti kurmuyor', async () => {
  /* Kapılar `services/coding/degisiklik.js` içinde tek yerde duruyor; burada
     bir kopyasını tutmak iki sürümün ayrışması ve birinin gevşemesi demekti. */
  const kod = readFileSync(path.join(KOK, 'controllers/kodDegisikligiController.js'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  for (const yasak of ['prisma', 'insanOnayi', 'POLITIKA', 'KADEME']) {
    assert.ok(!kod.includes(yasak), `controller kapıları yeniden kuruyor (${yasak})`);
  }
});

/* ───────────────── kapı gerçekten koşuyor mu ───────────────── */

test('⚠️⚠️ DOSYA SEVİYESİ KİRACI KAPISI GERÇEKTEN HER ALT YOLA UYGULANIYOR', async () => {
  /* ⚠️⚠️ BU TEST KAYNAK TARAMIYOR, EXPRESS KOŞTURUYOR. `routes/kodDegisikligi.js`
     kapıyı rota başına değil `router.use('/:tenantId', ...)` ile koyuyor ve
     IDOR nöbetçisi (`test/tenant-route-guard.test.js`) bu deseni tanıyor.
     Tanıma bir iddiaya dayanmasın diye desenin gerçekten çalıştığı burada
     ölçülüyor: mount yolundaki parametre ara katmanda okunabiliyor mu, iki ve
     üç segmentli alt yollar kapsanıyor mu, GET ve POST ikisi de kapanıyor mu.

     ⚠️ Gerçek router import EDİLMİYOR: `routes/*.js` zinciri Redis açıyor ve
        hermetik süit asılı kalıyor. Ölçülen şey Express'in mount davranışı,
        yani desenin kendisi. */
  const app = express();
  const router = express.Router();
  const gorulen = [];
  router.use('/:tenantId', (req, res, next) => {
    gorulen.push(req.params.tenantId);
    if (req.params.tenantId !== 'benim') return res.status(403).json({ engel: true });
    return next();
  });
  router.get('/:tenantId/ozet', (req, res) => res.json({ ok: true }));
  router.get('/:tenantId/:degisiklikId/geri-alma-plani', (req, res) => res.json({ ok: true }));
  router.post('/:tenantId/onayla', (req, res) => res.json({ ok: true }));
  router.post('/:tenantId/:degisiklikId/geri-al', (req, res) => res.json({ ok: true }));
  app.use('/api/v1/kod-degisikligi', router);

  const sunucu = http.createServer(app);
  await new Promise((r) => sunucu.listen(0, r));
  const port = sunucu.address().port;
  const cagir = (yol, yontem = 'GET') =>
    fetch(`http://127.0.0.1:${port}/api/v1/kod-degisikligi${yol}`, { method: yontem });

  try {
    assert.equal((await cagir('/benim/ozet')).status, 200, 'kendi kiracısı engellenmiş');

    for (const [yol, yontem] of [
      ['/baskasi/ozet', 'GET'],
      ['/baskasi/sayfa', 'GET'],
      ['/baskasi/d1/geri-alma-plani', 'GET'],
      ['/baskasi/onayla', 'POST'],
      ['/baskasi/d1/geri-al', 'POST'],
    ]) {
      const r = await cagir(yol, yontem);
      assert.equal(r.status, 403, `${yontem} ${yol}: başka kiracı kapıdan geçti`);
    }

    /* ⚠️ Ara katman GERÇEKTEN koştu mu: hiç koşmadan 403 dönmek (yol hiç
       eşleşmemesi) de aynı durum kodunu üretirdi. */
    assert.equal(gorulen.length, 6, `ara katman ${gorulen.length} kez koştu, 6 beklendi`);
    assert.equal(gorulen[0], 'benim');
  } finally {
    sunucu.close();
  }
});

test('⚠️⚠️ ROTA DOSYASINDA KAPISIZ BİR UÇ KALMADI', async () => {
  /* Dosya seviyesi kapı mount yolunun ALTINDA olan her şeyi kapsıyor; kapsam
     dışı kalabilecek tek şey `/:tenantId` ile BAŞLAMAYAN bir yol. */
  const kod = rota().replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const yollar = [...kod.matchAll(/router\.(get|post|put|patch|delete)\(\s*'([^']+)'/g)];
  assert.ok(yollar.length >= 8, `uç bulunamadı (${yollar.length}); nöbetçi boşa dönüyor`);
  for (const [, yontem, yol] of yollar) {
    assert.ok(yol.startsWith('/:tenantId'),
      `${yontem.toUpperCase()} ${yol}: dosya seviyesi kapının dışında kalıyor`);
  }
});
