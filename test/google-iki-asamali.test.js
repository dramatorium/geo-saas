/**
 * Google akışında İKİ ADIMLI DOĞRULAMA.
 *
 * ⚠️⚠️ NEDEN VAR. 08-20 denetiminde ölçülen açık: `googleCallback` kullanıcıyı
 *    `totpEnabled` alanıyla birlikte çekiyordu ama o alanı HİÇ OKUMUYORDU.
 *    Sonuç: 2FA'yı açmış bir kullanıcı "Google ile devam et" diyerek ikinci
 *    adımı tamamen atlıyordu, yani Google hesabını ele geçiren biri doğrudan
 *    içeri giriyordu; oysa TOTP tam olarak o senaryo için açılmıştı.
 *    Aşağıdaki testler kapıyı DAVRANIŞSAL olarak kilitliyor: "şu satır var mı"
 *    değil, gerçekten token üretiliyor mu.
 *
 * Ağsız: Google token/profil çağrısı `requestFn` ile, Redis `cache` ile
 * enjekte ediliyor (üretimde ikisi de `undefined`, Express üç argüman veriyor).
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import * as OTPAuth from 'otpauth';

/* ⚠️⚠️ UYGULAMA MODÜLLERİ DİNAMİK YÜKLENİYOR VE SIRA ÖNEMLİ.
   `isGoogleLoginConfigured()` doğrudan `env.GOOGLE_OAUTH_CLIENT_ID`e bakıyor,
   `config/env.js` ise bir kez okunup `Object.freeze` ediliyor. Anahtarlar
   yüklemeden ÖNCE yazılmazsa callback ilk satırda "kapalı" deyip dönüyor ve
   akışın tamamı (2FA kapısı dahil) hiç koşmadan yeşil görünürdü.
   ⚠️ Anahtarlar `test/setup.js`e KONMUYOR, bilerek: aynı iki değişkeni Search
      Console akışı da kullanıyor ve orada beş test "testte yapılandırılmamış"
      olmasına dayanıyor. Global açmak onları sahte-kırmızıya çevirirdi.
   ⚠️ `await import` STATİK import'la karıştırılamaz: statik olanlar hoist
      edilip bu iki satırdan önce koşar. */
process.env.GOOGLE_OAUTH_CLIENT_ID = 'test-google-client-id';
process.env.GOOGLE_OAUTH_CLIENT_SECRET = 'test-google-client-secret';

const { default: env } = await import('../config/env.js');
const { default: prisma } = await import('../services/db/prisma.js');
const { googleCallback, googleExchange, googleIkiAsamali } = await import('../controllers/googleAuthController.js');
const { generateTotpSecret, generateBackupCodes } = await import('../services/auth/totp.js');
const { encryptSecret } = await import('../services/crypto/secretBox.js');

/* ── sahte altyapı ────────────────────────────────────────────── */

/** Redis yerine Map. `cacheSet` TTL'i de saklıyor ki iddia edebilelim. */
function sahteCache() {
  const kutu = new Map();
  return {
    kutu,
    cacheGet: async (k) => (kutu.has(k) ? JSON.parse(JSON.stringify(kutu.get(k).v)) : null),
    cacheSet: async (k, v, ttl) => { kutu.set(k, { v, ttl }); },
    cacheDel: async (k) => { kutu.delete(k); },
  };
}

function sahteRes() {
  return {
    code: null, body: null, cerezler: [], adres: null,
    status(c) { this.code = c; return this; },
    json(b) { this.body = b; return this; },
    append(_ad, deger) { this.cerezler.push(deger); },
    redirect(kod, url) { this.code = kod; this.adres = url; return this; },
  };
}

const ozet = (h) => crypto.createHash('sha256').update(String(h)).digest('base64url');

/** Geçerli bir state + ona ait çerez üretir (tarayıcı bağlaması). */
function stateCifti() {
  const nonce = crypto.randomBytes(32).toString('base64url');
  const state = jwt.sign({ purpose: 'google-login', nonce: ozet(nonce) }, env.JWT_SECRET, { expiresIn: '10m' });
  return { state, cookie: `okami_google_state=${encodeURIComponent(nonce)}` };
}

/** Google'ın token + userinfo cevaplarını taklit eder. */
function googleAgi(profil) {
  return {
    post: async () => ({ data: { access_token: 'at' } }),
    get: async () => ({ data: profil }),
  };
}

const PROFIL = { sub: 'g-sub-1', email: 'iki@adim.com', email_verified: true, name: 'İki Adım' };

function kullaniciEkle({ totpEnabled = true, totpSecret = null, totpBackupCodes = [] } = {}) {
  prisma.__seed('user', [{
    id: 'u1', email: PROFIL.email, name: PROFIL.name, password: null,
    googleSub: PROFIL.sub, emailVerifiedAt: new Date(), role: 'CLIENT',
    workspaceId: 'w1', sessionVersion: 1,
    totpEnabled, totpSecret, totpBackupCodes,
  }]);
}

async function callbackCagir(cache, cookieEk = '') {
  const { state, cookie } = stateCifti();
  const res = sahteRes();
  await googleCallback(
    { query: { state, code: 'kod' }, headers: { cookie: cookie + cookieEk }, ip: '1.1.1.1' },
    res, undefined, { cache, requestFn: googleAgi(PROFIL) },
  );
  return res;
}

/** Callback'in yazdığı bilet çerezinden ham bileti çıkarır. */
function biletiCikar(res) {
  const satir = res.cerezler.find((c) => c.startsWith('okami_google_bilet=') && !c.includes('Max-Age=0'));
  return satir ? decodeURIComponent(satir.split(';')[0].split('=')[1]) : '';
}

beforeEach(() => prisma.__reset());

/* ── kapı: callback token üretmiyor ───────────────────────────── */

test('⚠️⚠️ TOTP AÇIKKEN callback OTURUM AÇMIYOR: bilette token yok, yalnız `asama:2fa`', async () => {
  kullaniciEkle({ totpSecret: encryptSecret(generateTotpSecret()) });
  const cache = sahteCache();
  const res = await callbackCagir(cache);

  const [, kayit] = [...cache.kutu.entries()][0];
  assert.equal(kayit.v.asama, '2fa', 'bilet ikinci adım bekliyor demiyor');
  assert.equal(kayit.v.token, undefined, '⚠️ token üretilmiş: 2FA atlanabilir');
  assert.equal(kayit.v.refreshToken, undefined, '⚠️ refresh token üretilmiş: 2FA kalıcı olarak atlanabilir');
  assert.equal(kayit.v.userId, 'u1');
  assert.equal(res.code, 302);
});

test('TOTP KAPALIYKEN akış değişmiyor (aşırı düzeltme yok): bilette gerçek token var', async () => {
  kullaniciEkle({ totpEnabled: false });
  const cache = sahteCache();
  await callbackCagir(cache);
  const [, kayit] = [...cache.kutu.entries()][0];
  assert.equal(kayit.v.asama, undefined);
  assert.equal(typeof kayit.v.token, 'string');
  assert.ok(kayit.v.token.length > 20);
});

/* ── takas: token yerine doğrulama bileti ─────────────────────── */

test('⚠️⚠️ takas 2FA biletini TOKENA ÇEVİRMİYOR, `totpRequired` dönüyor', async () => {
  kullaniciEkle({ totpSecret: encryptSecret(generateTotpSecret()) });
  const cache = sahteCache();
  const cbRes = await callbackCagir(cache);
  const bilet = biletiCikar(cbRes);
  assert.ok(bilet, 'callback bilet çerezi yazmadı');

  const res = sahteRes();
  await googleExchange({ headers: { cookie: `okami_google_bilet=${encodeURIComponent(bilet)}` } }, res, undefined, { cache });

  assert.equal(res.code, 200);
  assert.equal(res.body.totpRequired, true);
  assert.equal(res.body.token, undefined, '⚠️ takas token sızdırdı: ikinci adım anlamsızlaşır');
  assert.equal(res.body.refreshToken, undefined);
  assert.ok(res.body.dogrulamaBileti.length > 20);
  /* Bilet TEK KULLANIMLIK: takas onu silmiş olmalı. */
  assert.equal(cache.kutu.has(`google:bilet:${bilet}`), false);
});

/* ── ikinci adım ──────────────────────────────────────────────── */

async function ikinciAdimaGel() {
  const sir = generateTotpSecret();
  const yedek = generateBackupCodes(2);
  kullaniciEkle({ totpSecret: encryptSecret(sir), totpBackupCodes: yedek.hashes });
  const cache = sahteCache();
  const bilet = biletiCikar(await callbackCagir(cache));
  const takas = sahteRes();
  await googleExchange({ headers: { cookie: `okami_google_bilet=${encodeURIComponent(bilet)}` } }, takas, undefined, { cache });
  return { cache, sir, yedek, dogrulamaBileti: takas.body.dogrulamaBileti };
}

const gecerliKod = (sir) => new OTPAuth.TOTP({
  issuer: 'Okami', label: 'account', algorithm: 'SHA1', digits: 6, period: 30,
  secret: OTPAuth.Secret.fromBase32(sir),
}).generate();

test('doğru TOTP kodu oturumu açıyor', async () => {
  const { cache, sir, dogrulamaBileti } = await ikinciAdimaGel();
  const res = sahteRes();
  await googleIkiAsamali({ body: { dogrulamaBileti, totpToken: gecerliKod(sir) }, ip: '1.1.1.1' }, res, undefined, { cache });

  assert.equal(res.code, 200);
  assert.equal(typeof res.body.token, 'string');
  assert.equal(typeof res.body.refreshToken, 'string');
  assert.equal(res.body.role, 'CLIENT');
});

test('⚠️ YANLIŞ kod 401 veriyor ve token ÜRETMİYOR', async () => {
  const { cache, dogrulamaBileti } = await ikinciAdimaGel();
  await assert.rejects(
    () => googleIkiAsamali({ body: { dogrulamaBileti, totpToken: '000000' }, ip: '1.1.1.1' }, sahteRes(), undefined, { cache }),
    (err) => err.statusCode === 401 && err.details?.code === 'INVALID_2FA',
  );
});

test('⚠️ KODSUZ istek de reddediliyor (boş gövde ile giriş yok)', async () => {
  const { cache, dogrulamaBileti } = await ikinciAdimaGel();
  await assert.rejects(
    () => googleIkiAsamali({ body: { dogrulamaBileti }, ip: '1.1.1.1' }, sahteRes(), undefined, { cache }),
    (err) => err.statusCode === 401,
  );
});

test('yedek kurtarma kodu da çalışıyor ve TÜKENİYOR (ikinci kez geçmiyor)', async () => {
  const { cache, yedek, dogrulamaBileti } = await ikinciAdimaGel();
  const res = sahteRes();
  await googleIkiAsamali({ body: { dogrulamaBileti, backupCode: yedek.codes[0] }, ip: '1.1.1.1' }, res, undefined, { cache });
  assert.equal(typeof res.body.token, 'string');

  const { totpBackupCodes: kalan } = await prisma.user.findUnique({ where: { id: 'u1' }, select: { totpBackupCodes: true } });
  assert.equal(kalan.length, 1, 'kullanılan yedek kod silinmedi');
  assert.equal(kalan.includes(yedek.hashes[0]), false, '⚠️ tüketilen kod listede kaldı: aynı kod ikinci kez giriş açardı');
});

test('⚠️⚠️ DOĞRULAMA BİLETİ TEK KULLANIMLIK: aynı biletle ikinci giriş olmuyor', async () => {
  const { cache, sir, dogrulamaBileti } = await ikinciAdimaGel();
  await googleIkiAsamali({ body: { dogrulamaBileti, totpToken: gecerliKod(sir) }, ip: '1.1.1.1' }, sahteRes(), undefined, { cache });
  await assert.rejects(
    () => googleIkiAsamali({ body: { dogrulamaBileti, totpToken: gecerliKod(sir) }, ip: '1.1.1.1' }, sahteRes(), undefined, { cache }),
    (err) => err.details?.code === 'GOOGLE_2FA_EXPIRED',
  );
});

test('⚠️ UYDURMA bilet 400 veriyor (bilet doğrudan kullanıcı seçmiyor)', async () => {
  const cache = sahteCache();
  await assert.rejects(
    () => googleIkiAsamali({ body: { dogrulamaBileti: 'uydurma', totpToken: '123456' } }, sahteRes(), undefined, { cache }),
    (err) => err.statusCode === 400,
  );
  await assert.rejects(
    () => googleIkiAsamali({ body: {} }, sahteRes(), undefined, { cache }),
    (err) => err.details?.code === 'GOOGLE_2FA_TICKET_MISSING',
  );
});
