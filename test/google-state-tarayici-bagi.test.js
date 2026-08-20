/**
 * GİRİŞ akışında state ↔ tarayıcı bağı.
 *
 * ⚠️⚠️ NEDEN AYRI DOSYA. Bu iddialar `isGoogleLoginConfigured()`in TRUE olmasını
 *    istiyor (aksi hâlde callback ilk satırda "kapalı" deyip dönüyor ve kapı hiç
 *    koşmuyor). Aynı iki env değişkenini Search Console akışı da kullanıyor ve
 *    `test/oauth-state-tarayici-bagi.test.js` oradaki iddiaları `gscReady()`
 *    FALSE iken kuruyor. İkisi aynı süreçte yaşayamaz.
 *
 * ⚠️⚠️ VE BU DOSYA 08-20 DENETİMİNDE EKSİK ÇIKTI: giriş akışının bağ kapısı
 *    tamamen silinse bile süit yeşil kalıyordu (ölçüldü). GSC ikizinde iddialar
 *    vardı, girişte yoktu — yani daha pahalı olan taraf korumasızdı. O kapı
 *    olmadan kurbanın tarayıcısında SALDIRGANIN oturumu açılıyor ve fatura
 *    formuna girilen TCKN/adres/telefon saldırganın hesabına düşüyor.
 *
 * ⚠️ `await import` STATİK import'la karıştırılamaz: statik olanlar hoist edilip
 *    aşağıdaki iki satırdan önce koşar, `config/env.js` bir kez okunup donuyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

process.env.GOOGLE_OAUTH_CLIENT_ID = 'test-google-client-id';
process.env.GOOGLE_OAUTH_CLIENT_SECRET = 'test-google-client-secret';

const { default: env } = await import('../config/env.js');
const { googleCallback, googleStart } = await import('../controllers/googleAuthController.js');
const { nonceUret, nonceOzeti, cerezAdi } = await import('../services/auth/oauthState.js');

/* ⚠️⚠️ SAHTE CACHE ENJEKTE EDİLİYOR, KAPI GEÇİLMESE BİLE. Normalde bu testler
   state kapısında duruyor ve cache'e hiç ulaşmıyor; ama MUTASYON turunda (kapı
   kaldırıldığında) kod akışı devam ediyor ve `cacheModulu()` GERÇEK
   `services/cache/redisCache.js`i çekiyor. O modül `queue/connection.js`
   üzerinden IORedis bağlantısı açıyor ve test alt-süreci HİÇ BİTMİYOR: mutasyon
   turu kırmızı vermek yerine ASILIYOR ve nöbetçinin gerçekten koruduğu
   ölçülemiyor (bu oturumda tam olarak bu yaşandı, 10 dakika asılı kaldı).
   Depo bu tuzağı `googleAuthController` başlığında zaten belgelemiş. */
function sahteCache() {
  const kutu = new Map();
  return {
    cacheGet: async (k) => (kutu.has(k) ? JSON.parse(JSON.stringify(kutu.get(k))) : null),
    cacheSet: async (k, v) => { kutu.set(k, v); },
    cacheDel: async (k) => { kutu.delete(k); },
  };
}

function sahteRes() {
  return {
    code: null, body: null, cerezler: [], adres: null,
    status(c) { this.code = c; return this; },
    json(b) { this.body = b; return this; },
    append(_ad, deger) { this.cerezler.push(deger); },
    redirect(k, u) { this.code = k; this.adres = u; return this; },
  };
}


/* ⚠️⚠️ BU ÜÇ İDDİA 08-20 DENETİMİNDE EKSİK ÇIKTI. Commit'in MANŞET düzeltmesi
   (state'i tarayıcıya bağla) tamamen silinse bile süit yeşil kalıyordu:
   `okami_google_state` tüm testlerde yalnız GEÇERLİ çerezi kuran yardımcıda
   geçiyordu. GSC ikizinde iddialar vardı, girişte yoktu — yani daha pahalı olan
   taraf korumasızdı: o kapı olmadan kurbanın tarayıcısında SALDIRGANIN oturumu
   açılıyor ve fatura formuna girilen TCKN/adres/telefon saldırganın hesabına
   düşüyor. */

const GJTI = 'gtestjti';
function girisState(nonce, { purpose = 'google-login' } = {}) {
  return jwt.sign({ purpose, nonce: nonceOzeti(nonce), jti: GJTI }, env.JWT_SECRET, { expiresIn: '10m' });
}
const googleAgi = {
  post: async () => ({ data: { access_token: 'at' } }),
  get: async () => ({ data: { sub: 'g-x', email: 'x@y.z', email_verified: true, name: 'X' } }),
};

test('⚠️⚠️ GİRİŞ: ÇEREZSİZ callback oturum AÇMIYOR', async () => {
  const res = sahteRes();
  await googleCallback(
    { query: { state: girisState(nonceUret()), code: 'c' }, headers: {}, ip: '1.1.1.1' },
    res, undefined, { requestFn: googleAgi, cache: sahteCache() },
  );
  assert.equal(res.code, 302);
  assert.match(res.adres, /google_hata=state/, 'çerezsiz istek giriş açmış olabilir');
  assert.ok(!res.cerezler.some((c) => c.startsWith('okami_google_bilet=') && !c.includes('Max-Age=0')),
    '⚠️ bilet çerezi yazılmış: oturum bileti üretilmiş');
});

test('⚠️ GİRİŞ: BAŞKA bir nonce`un çerezi de geçmiyor', async () => {
  const res = sahteRes();
  await googleCallback(
    {
      query: { state: girisState(nonceUret()), code: 'c' },
      headers: { cookie: `${cerezAdi('okami_google_state', GJTI)}=${nonceUret()}` },
      ip: '1.1.1.1',
    },
    res, undefined, { requestFn: googleAgi, cache: sahteCache() },
  );
  assert.match(res.adres, /google_hata=state/);
});

test('⚠️ GİRİŞ: state çerezi HER denemede siliniyor (tek kullanımlık)', async () => {
  const res = sahteRes();
  await googleCallback(
    { query: { state: girisState(nonceUret()), code: 'c' }, headers: {}, ip: '1.1.1.1' },
    res, undefined, { requestFn: googleAgi, cache: sahteCache() },
  );
  assert.ok(
    res.cerezler.some((c) => c.startsWith(cerezAdi('okami_google_state', GJTI)) && c.includes('Max-Age=0')),
    'başarısız denemede çerez silinmedi: aynı çerezle tekrar denenebilirdi',
  );
});

test('⚠️ GİRİŞ: `start` çerezi yazıyor ve state`teki özet onunla eşleşiyor', async () => {
  const res = sahteRes();
  await googleStart({ query: {} }, res);
  const satir = res.cerezler.find((c) => c.startsWith('okami_google_state'));
  assert.ok(satir, 'state çerezi yazılmadı: her giriş reddedilirdi');
  const nonce = decodeURIComponent(satir.split(';')[0].split('=')[1]);
  const state = new URL(res.adres).searchParams.get('state');
  const claims = jwt.verify(state, env.JWT_SECRET);
  assert.equal(claims.nonce, nonceOzeti(nonce));
  assert.notEqual(claims.nonce, nonce, '⚠️ ham nonce state`e girmiş');
  assert.ok(satir.startsWith(`okami_google_state_${claims.jti}=`), 'çerez adı state ile eşleşmiyor');
});

test('⚠️⚠️ İKİ SEKME BİRBİRİNİ KIRMIYOR (çerez adı state`e özgü)', async () => {
  /* Tek çerez adı varken ikinci başlatma birincinin çerezini eziyordu ve önce
     birinci sekmedeki onayı tamamlayan kullanıcı "süresi doldu" görüyordu.
     Bu davranış bağ eklenmeden ÖNCE yoktu, yani bir gerileme. */
  const a = sahteRes(); await googleStart({ query: {} }, a);
  const b = sahteRes(); await googleStart({ query: {} }, b);
  const adA = a.cerezler[0].split('=')[0];
  const adB = b.cerezler[0].split('=')[0];
  assert.notEqual(adA, adB, 'iki başlatma aynı çerez adını kullanıyor: sekmeler birbirini kırar');
  assert.match(adA, /^okami_google_state_/);
});
