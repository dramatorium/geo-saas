/**
 * GİRİŞ KİLİDİ GERÇEKTEN KABA KUVVETİ DURDURUYOR MU.
 *
 * ⚠️⚠️ NEDEN VAR (08-18 güvenlik denetiminde ÖLÇÜLDÜ, hesap ele geçirme).
 *    Kilit `if (kilitli && !parolaDogru)` ile uygulanıyordu, yani YALNIZ yanlış
 *    parolada. Saldırganın umursadığı tek istek doğru tahmindir ve o istek
 *    kilide rağmen 200 + geçerli JWT alıyordu. Ölçülen: 40 yanlış denemeden
 *    sonra doğru parola HTTP 200 döndü.
 *
 *    İkinci kusur birinciyi besliyordu: kilitliyken yazılan satır `login_locked`
 *    ama sayaç yalnız `login_failed`/`login_2fa_failed` sayıyor. Sayaç eşikte
 *    DONUYOR, saldırı sürse bile 15 dakikalık pencere kendiliğinden açılıyor.
 *
 * ⚠️⚠️ NAİF DÜZELTME BAŞKA BİR HATAYI GERİ GETİRİR. Kilidi parola kontrolünden
 *    öne almak, 08-17'de düzeltilen gerçek kusuru diriltir: e-posta sayacı TÜM
 *    IP'ler boyunca sayıldığı için saldırgan 5 ayrı IP'den 5 yanlış deneme
 *    yapınca hesabın MEŞRU SAHİBİ doğru parolayla dışarıda kalıyordu. Bu dosya
 *    İKİSİNİ BİRDEN ölçüyor: kaba kuvvet durmalı VE sahip kilitlenmemeli.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import prisma from '../services/db/prisma.js';
import { login } from '../controllers/authController.js';

/* Eşikler `controllers/authController.js`te yerel sabit; varsayılanları burada
   tekrarlıyorum (env'de değiştirilirse test de kayar).
   ⚠️ İKİ EŞİK VAR ve farkları kasıtlı: YUMUŞAK (5) yalnız yanlış parolayı
      reddeder, SERT (15) doğru parolayı da reddeder. Sert eşiğin yüksek olması
      şart, yoksa parolasını beş kez yanlış yazan gerçek kullanıcı kilitlenir. */
const AUTH_LOCK_EMAIL_MAX = Number(process.env.AUTH_LOCK_EMAIL_MAX) || 5;
const AUTH_HARD_LOCK_MAX = Number(process.env.AUTH_HARD_LOCK_MAX) || 15;

const EMAIL = 'kurban@ornek.com';
const PAROLA = 'DogruParola123!';
const SALDIRGAN_IP = '203.0.113.10';
const SAHIP_IP = '198.51.100.20';

function yanit() {
  const y = { kod: null, govde: null };
  return {
    y,
    res: {
      status(k) { y.kod = k; return this; },
      json(g) { y.govde = g; return this; },
      cookie() { return this; },
      clearCookie() { return this; },
    },
  };
}

/** Girişi dener; fırlatılan AppError'ı da yakalayıp durum koduna çevirir. */
async function girisDene({ parola, ip }) {
  const { res, y } = yanit();
  try {
    await login({ body: { email: EMAIL, password: parola }, ip, headers: {}, get: () => undefined }, res);
    return { kod: y.kod || 200, token: Boolean(y.govde?.accessToken || y.govde?.token) };
  } catch (hata) {
    return { kod: hata.statusCode || 500, token: false };
  }
}

beforeEach(async () => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: 'ws-kilit', name: 'W', plan: 'FREE', planSource: 'MANUAL' }]);
  prisma.__seed('user', [{
    id: 'u-kilit', email: EMAIL, password: bcrypt.hashSync(PAROLA, 4),
    workspaceId: 'ws-kilit', role: 'CLIENT', sessionVersion: 0, emailVerifiedAt: new Date(),
  }]);
});

test('ON KOSUL: dogru parola normalde giris veriyor', async () => {
  /* Bu düşerse aşağıdaki testler anlamsız olur (her şey zaten reddediliyordur). */
  const sonuc = await girisDene({ parola: PAROLA, ip: SAHIP_IP });
  assert.equal(sonuc.kod, 200);
  assert.equal(sonuc.token, true);
});

test('⚠️⚠️ KABA KUVVET: kilitli IP den DOGRU parola da GECMIYOR', async () => {
  /* Denetimde ölçülen hesap ele geçirme yolu. Saldırgan yanlış denemelerde 429
     yiyor ama doğru tahmini bulduğu anda 200 + JWT alıyordu; saldırganın
     umursadığı tek istek buydu. */
  for (let i = 0; i < AUTH_HARD_LOCK_MAX + 5; i += 1) {
    await girisDene({ parola: `yanlis-${i}`, ip: SALDIRGAN_IP });
  }

  const sonuc = await girisDene({ parola: PAROLA, ip: SALDIRGAN_IP });
  assert.equal(sonuc.token, false, 'KABA KUVVET BASARILI: kilitli IP den gecerli token alindi');
  assert.equal(sonuc.kod, 429);
});

test('⚠️ MASUM YAZIM HATASI: bes kez yanlis yazan kullanici ALTINCIDA girebiliyor', async () => {
  /* Sert kilidi yumuşakla aynı eşiğe koymak bu kullanıcıyı 15 dakika dışarıda
     bırakırdı. Sık görülen ve tamamen masum bir davranış; kaba kuvvetten
     ayıran şey SAYI. Aynı iddiayı `test/auth-lockout.test.js` de tutuyor;
     burada da duruyor çünkü sert kilit bu dosyada tanımlandı. */
  for (let i = 0; i < AUTH_LOCK_EMAIL_MAX; i += 1) {
    await girisDene({ parola: `yazim-hatasi-${i}`, ip: SAHIP_IP });
  }

  const sonuc = await girisDene({ parola: PAROLA, ip: SAHIP_IP });
  assert.equal(sonuc.kod, 200, 'yazim hatasi yapan gercek kullanici kilitlendi');
  assert.equal(sonuc.token, true);
});

test('⚠️⚠️ SAHIP KILITLENMIYOR: baska IP nin denemeleri sahibi disarida birakmiyor', async () => {
  /* 08-17'de düzeltilen kusur. Kilidi naif biçimde parola kontrolünden öne
     almak bunu geri getirir; o yüzden aynı dosyada ölçülüyor. */
  for (let i = 0; i < AUTH_LOCK_EMAIL_MAX + 3; i += 1) {
    await girisDene({ parola: `yanlis-${i}`, ip: SALDIRGAN_IP });
  }

  const sonuc = await girisDene({ parola: PAROLA, ip: SAHIP_IP });
  assert.equal(sonuc.kod, 200, 'MESRU SAHIP kilitlendi (08-17 hatasi geri gelmis)');
  assert.equal(sonuc.token, true);
});

test('⚠️ SAYAC DONMUYOR: kilitliyken yapilan denemeler de saginiyor', async () => {
  /* `login_locked` satırları sayılmazsa sayaç eşikte donuyor ve saldırı sürse
     bile pencere kendiliğinden açılıyor. Sayacın ilerlediğini, kilitli
     durumdayken atılan denemelerin de kayda geçtiğini ölçüyorum. */
  for (let i = 0; i < AUTH_LOCK_EMAIL_MAX; i += 1) {
    await girisDene({ parola: `yanlis-${i}`, ip: SALDIRGAN_IP });
  }
  const kilitOncesi = (await prisma.auditLog.findMany({ where: {} })).length;

  for (let i = 0; i < 5; i += 1) await girisDene({ parola: 'yine-yanlis', ip: SALDIRGAN_IP });

  const { countRecentAuthFailures } = await import('../services/audit/auditLog.js');
  const sayim = await countRecentAuthFailures({ email: EMAIL, ip: SALDIRGAN_IP });

  assert.ok((await prisma.auditLog.findMany({ where: {} })).length > kilitOncesi, 'kilitli denemeler kayda gecmiyor');
  assert.ok(
    sayim.byIp > AUTH_LOCK_EMAIL_MAX,
    `sayac esikte DONMUS (byIp=${sayim.byIp}); saldiri surse bile pencere kendiliginden acilir`,
  );
});

test('YANLIS parola kilitsizken de 401 (davranis degismedi)', async () => {
  const sonuc = await girisDene({ parola: 'tamamen-yanlis', ip: SAHIP_IP });
  assert.equal(sonuc.kod, 401);
  assert.equal(sonuc.token, false);
});
