/**
 * OAuth `state` ↔ TARAYICI bağı — iki akış birden.
 *
 * ⚠️⚠️ NEDEN VAR. İmzalı bir state "bu akışı bu tarayıcı başlattı" demiyor,
 *    yalnız "bu state'i biz ürettik" diyor. 08-20 denetiminde ölçülen açık iki
 *    yerde birden vardı ve sonuçları farklıydı:
 *      · Giriş: kurbanın tarayıcısında SALDIRGANIN oturumu açılıyordu.
 *      · Search Console: KURBANIN arama yetkisi saldırganın tenant'ına
 *        bağlanıyordu.
 *    Aşağıdaki testler bağın gerçekten kurulduğunu ve YOKLUĞUNDA akışın
 *    REDDEDİLDİĞİNİ ölçüyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import env from '../config/env.js';
import { gscCallback, gscConnect } from '../controllers/gscController.js';
import {
  nonceUret, nonceOzeti, cerezOku, cerezYaz, cerezSil, nonceEslesiyorMu,
} from '../services/auth/oauthState.js';

function sahteRes() {
  return {
    code: null, body: null, cerezler: [],
    status(c) { this.code = c; return this; },
    json(b) { this.body = b; return this; },
    append(_ad, deger) { this.cerezler.push(deger); },
    redirect(k, u) { this.code = k; this.adres = u; return this; },
  };
}

/* ── ortak modül ──────────────────────────────────────────────── */

test('⚠️⚠️ NONCE STATE`E HAM GİRMİYOR: çerezde ham, state`te ÖZET', () => {
  /* İkisi aynı olsaydı bağ tek yönlü kırılırdı: state'i gören (adres çubuğu,
     erişim kaydı, Referer) çerezi de üretebilirdi. */
  const n = nonceUret();
  assert.notEqual(nonceOzeti(n), n);
  assert.equal(nonceOzeti(n), nonceOzeti(n), 'özet deterministik olmalı');
  assert.ok(n.length >= 40, 'nonce tahmin edilemeyecek kadar uzun olmalı');
});

test('eşleşme yalnız DOĞRU çiftte oluyor; eksik/yanlış/boş hepsi false', () => {
  const n = nonceUret();
  assert.equal(nonceEslesiyorMu(nonceOzeti(n), n), true);
  assert.equal(nonceEslesiyorMu(nonceOzeti(n), nonceUret()), false);
  assert.equal(nonceEslesiyorMu(nonceOzeti(n), ''), false, 'çerezsiz istek geçmemeli');
  assert.equal(nonceEslesiyorMu('', n), false, 'nonce`suz state geçmemeli');
  assert.equal(nonceEslesiyorMu(undefined, undefined), false);
});

test('⚠️ farklı UZUNLUKTA değer 500`e dönüşmüyor, sessizce false oluyor', () => {
  /* `timingSafeEqual` uzunluk farkında FIRLATIYOR. Yakalanmasaydı saldırgan
     kısa bir çerezle sunucuda 500 üretebilirdi. */
  assert.equal(nonceEslesiyorMu('kisa', nonceUret()), false);
});

test('çerez yazımı: HttpOnly + SameSite=Lax + DAR yol', () => {
  /* ⚠️ `Strict` OLAMAZ: çerez Google'dan dönen ÜST DÜZEY yönlendirmede
     okunacak, `Strict` onu göndermez ve her giriş reddedilirdi. */
  const res = sahteRes();
  cerezYaz(res, { ad: 'x_state', yol: '/api/x/callback', deger: 'n1', saniye: 600 });
  const satir = res.cerezler[0];
  assert.match(satir, /^x_state=n1;/);
  assert.match(satir, /Path=\/api\/x\/callback/);
  assert.match(satir, /HttpOnly/);
  assert.match(satir, /SameSite=Lax/);
  assert.ok(!satir.includes('SameSite=Strict'));
});

test('çerez silme AYNI yolu hedefliyor (yoksa silme tutmaz)', () => {
  const res = sahteRes();
  cerezSil(res, { ad: 'x_state', yol: '/api/x/callback' });
  assert.match(res.cerezler[0], /Path=\/api\/x\/callback/);
  assert.match(res.cerezler[0], /Max-Age=0/);
});

test('çerez okuma: doğru adı seçiyor, benzer adlara atlamıyor', () => {
  const req = { headers: { cookie: 'a=1; okami_gsc_state_x=YANLIS; okami_gsc_state=DOGRU; b=2' } };
  assert.equal(cerezOku(req, 'okami_gsc_state'), 'DOGRU');
  assert.equal(cerezOku(req, 'yok'), '');
  assert.equal(cerezOku({ headers: {} }, 'okami_gsc_state'), '');
});

/* ── Search Console akışı ─────────────────────────────────────── */

/* ⚠️ `jti` ŞART: çerez adı ondan türetiliyor (`okami_gsc_state_<jti>`), yani
   testin kurduğu çerez ile callback'in aradığı ad eşleşmeli. */
const JTI = 'testjti1';
function gscState(nonce, { tenantId = 't1', purpose = 'gsc-oauth' } = {}) {
  return jwt.sign({ tenantId, sub: 'u1', purpose, nonce: nonceOzeti(nonce), jti: JTI }, env.JWT_SECRET, { expiresIn: '10m' });
}

test('⚠️⚠️ GSC: ÇEREZSİZ callback REDDEDİLİYOR (kurbanın yetkisi saldırgana bağlanamaz)', async () => {
  /* Saldırının tam noktası: kurbanın tarayıcısında bu çerez YOK, çünkü akışı
     kurban başlatmadı. Saldırgan state'i elinde tutuyor ama çerezi kurbanın
     tarayıcısına yazamıyor (`HttpOnly`, üstelik başka bir tarayıcı).
     ⚠️ RET `throw` DEĞİL YÖNLENDİRME: burası üst düzey bir tarayıcı gezinmesinin
        hedefi, fırlatmak kullanıcıya ham JSON gösterirdi (08-20 düzeltmesi).
        Bağlantının KURULMADIĞI, hiçbir yazma yapılmamasıyla ölçülüyor. */
  const nonce = nonceUret();
  const res = sahteRes();
  await gscCallback({ query: { code: 'c', state: gscState(nonce) }, headers: {} }, res);
  assert.equal(res.code, 302);
  assert.match(res.adres, /gsc=state/);
  assert.ok(!res.adres.includes('connected'), 'reddedilen istek bağlanmış gibi dönüyor');
});

test('⚠️ GSC: BAŞKA bir nonce`un çerezi de geçmiyor', async () => {
  const nonce = nonceUret();
  const res = sahteRes();
  await gscCallback(
    { query: { code: 'c', state: gscState(nonce) }, headers: { cookie: `okami_gsc_state_${JTI}=${nonceUret()}` } },
    res,
  );
  assert.equal(res.code, 302);
  assert.match(res.adres, /gsc=state/);
});

test('GSC: DOĞRU çerez state kapısını GEÇİYOR (aşırı düzeltme yok)', async () => {
  /* Kapıyı geçtikten sonra test ortamında `gscReady()` false olduğu için 503
     geliyor. İddia tam olarak bu: hata artık "state" değil, "yapılandırma". */
  const nonce = nonceUret();
  await assert.rejects(
    () => gscCallback(
      { query: { code: 'c', state: gscState(nonce) }, headers: { cookie: `okami_gsc_state_${JTI}=${encodeURIComponent(nonce)}` } },
      sahteRes(),
    ),
    (err) => err.statusCode === 503,
  );
});

test('⚠️ GSC: state ÇEREZİ her denemede SİLİNİYOR (tek kullanımlık)', async () => {
  const nonce = nonceUret();
  const res = sahteRes();
  await gscCallback({ query: { code: 'c', state: gscState(nonce) }, headers: {} }, res).catch(() => {});
  assert.ok(
    res.cerezler.some((c) => c.startsWith('okami_gsc_state') && c.includes('Max-Age=0')),
    'başarısız denemede çerez silinmedi: aynı çerezle tekrar denenebilirdi',
  );
});

test('GSC: yapılandırma YOKKEN `connect` 503 veriyor ve çerez de YAZMIYOR', async () => {
  /* Çerez ile state aynı dalda üretiliyor; reddedilen istekte tarayıcıya
     kullanılamayacak bir çerez bırakmak gereksiz iz olurdu.
     Çerezin GERÇEKTEN yazıldığı mutlu yol `test/gsc-baglanti-cerezi.test.js`te
     (orada OAuth anahtarları o sürece özel olarak açılıyor). */
  const res = sahteRes();
  await assert.rejects(() => gscConnect({ params: { tenantId: 't1' }, user: { sub: 'u1' } }, res), (e) => e.statusCode === 503);
  assert.equal(res.cerezler.length, 0, 'reddedilen istekte gereksiz çerez yazılmış');
});


/* ⚠️ GİRİŞ AKIŞININ aynı iddiaları `test/google-state-tarayici-bagi.test.js`te,
   AYRI DOSYADA: o akış Google anahtarlarının SET olmasını istiyor, bu dosyadaki
   GSC iddiaları ise `gscReady()`nin FALSE olmasına dayanıyor ve ikisi AYNI iki
   env değişkenini paylaşıyor. Aynı süreçte yaşayamazlar. */
