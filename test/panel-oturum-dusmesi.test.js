/**
 * PANELDEN HAKSIZ YERE ATILMA (nöbetçi).
 *
 * İki ayrı yol, aynı sonuç: kullanıcı hiçbir şey yapmadan (ya da doğru bir şey
 * yaparak) oturumundan atılıyordu.
 *
 *   1. `api()` GÖVDEYE BAKMADAN her 401'i "oturum süresi doldu" sayıyordu.
 *      Parola/kod isteyen üç uç (`POST /auth/change-password`,
 *      `POST /auth/2fa/disable`, `DELETE /auth/me`) YANLIŞ GİRDİDE de 401
 *      dönüyor ve sebebi ayırt edilebilir bir kodla söylüyor
 *      (`PASSWORD_REQUIRED`, `INVALID_2FA`); `routes/auth.js` bunu bilinçli bir
 *      özellik olarak anlatıyor. Sonuç: mevcut parolasını yanlış yazan kullanıcı
 *      oturumundan TAMAMEN atılıyor ve gerçek sebebi hiç görmüyordu; hesabını
 *      silmek isteyen kullanıcı hem silemiyor hem atılıyordu.
 *
 *   2. Şifre değiştirme yanıtı OKUNMUYORDU. Sunucu `sessionVersion`ı artırıp
 *      tüm refresh token'ları iptal ediyor ve bu oturumu ayakta tutmak için
 *      ÖZELLİKLE taze `token` + `refreshToken` döndürüyor. Panel yanıtı
 *      değişkene bile almadığı için bir sonraki istek 401 alıyor, yenileme de
 *      iptal edilmiş token'la başarısız oluyor ve şifresini değiştiren HER
 *      kullanıcı `/login`e düşüyordu.
 *
 * ⚠️ Birinci grup DAVRANIŞSAL: gerçek `api()` gövdesi çıkarılıp sahte bir
 *    `fetch` ile çalıştırılıyor, yani metin değil hüküm ölçülüyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { panelKodu, calistir } from './helpers/panelKaynak.js';

const KOD = panelKodu();
const AUTH_KONTROLCU = readFileSync(new URL('../controllers/authController.js', import.meta.url), 'utf8');

const API_IMZA = "async function api(path, { method = 'GET', body, auth = true, credentials = 'same-origin', _retry = false } = {})";

/**
 * GERÇEK `api()`yi sahte bir `fetch` ile kurar.
 *
 * ⚠️ `refreshToken` bilerek boş: sessiz yenileme dalı devreye girerse ölçtüğümüz
 *    şey 401 kararı değil, yenilemenin sonucu olurdu.
 */
function apiKur({ status, govde }) {
  const izler = { temizlendi: 0, gidilen: null, dogrulamaSeridi: 0 };
  const store = {
    token: 'jwt',
    refreshToken: null,
    clear() { izler.temizlendi += 1; },
  };
  const fn = calistir(API_IMZA, {
    store,
    fetch: async () => ({
      status,
      ok: status >= 200 && status < 300,
      json: async () => govde,
    }),
    navigate: (yol) => { izler.gidilen = yol; },
    dogrulamaUyarisi: () => { izler.dogrulamaSeridi += 1; },
    tryRefreshToken: async () => false,
  });
  return { fn, izler };
}

test('⚠️⚠️ yanlış parola (401 + PASSWORD_REQUIRED) oturumu KAPATMIYOR', async () => {
  const { fn, izler } = apiKur({
    status: 401,
    govde: { message: 'Mevcut parola hatalı.', trace: { details: { code: 'PASSWORD_REQUIRED' } } },
  });
  await assert.rejects(
    () => fn('/api/auth/change-password', { method: 'POST', body: { currentPassword: 'x', newPassword: 'yyyyyyyy' } }),
    (err) => {
      assert.equal(err.message, 'Mevcut parola hatalı.', 'sunucunun sebebi kullanıcıya ulaşmıyor');
      assert.equal(err.code, 'PASSWORD_REQUIRED', 'hata kodu taşınmıyor');
      assert.equal(err.status, 401);
      return true;
    },
  );
  assert.equal(izler.temizlendi, 0, 'oturum temizlendi: yanlış parola yazan kullanıcı panelden atılıyor');
  assert.equal(izler.gidilen, null, '/login\'e yönlendirildi: kullanıcı sebebi hiç göremiyor');
});

test('⚠️ hesap silmede yanlış parola da oturumu kapatmıyor (hem silemiyor hem atılıyordu)', async () => {
  const { fn, izler } = apiKur({
    status: 401,
    govde: { message: 'Hesabı silmek için mevcut parolanız gerekli.', code: 'PASSWORD_REQUIRED' },
  });
  /* ⚠️ Kod BURADA düz `code` altında: `errorHandler` onu `trace.details.code`a
     yazıyor ama iki okuma da desteklenmeli, aksi halde tek bir sunucu
     değişikliği tuzağı sessizce geri getirir. */
  await assert.rejects(() => fn('/api/auth/me', { method: 'DELETE', body: { password: 'x' } }));
  assert.equal(izler.temizlendi, 0, 'oturum temizlendi');
  assert.equal(izler.gidilen, null, '/login\'e yönlendirildi');
});

test('⚠️ yanlış 2FA kodu (INVALID_2FA) da oturumu kapatmıyor', async () => {
  const { fn, izler } = apiKur({
    status: 401,
    govde: { message: 'Geçersiz 2FA kodu.', trace: { details: { code: 'INVALID_2FA' } } },
  });
  await assert.rejects(() => fn('/api/auth/2fa/disable', { method: 'POST', body: { password: 'x' } }));
  assert.equal(izler.temizlendi, 0, 'oturum temizlendi');
  assert.equal(izler.gidilen, null, '/login\'e yönlendirildi');
});

test('GERÇEKTEN düşmüş oturum (kodsuz 401) hâlâ /login\'e gidiyor', () => {
  /* ⚠️ Düzeltmenin ters yönü: kodsuz 401'i de affetmek, süresi dolmuş jetonla
     panelde dönüp duran ve her ekranı "veri alınamadı" gören bir kullanıcı
     üretirdi. */
  return (async () => {
    const { fn, izler } = apiKur({ status: 401, govde: { message: 'Oturum geçersiz.' } });
    await assert.rejects(() => fn('/api/dashboard/portfolio'), /Oturum süresi doldu/);
    assert.equal(izler.temizlendi, 1, 'oturum temizlenmedi');
    assert.equal(izler.gidilen, '/login', 'giriş ekranına gidilmedi');
  })();
});

test('kimliksiz istekte (auth:false) 401 oturuma dokunmuyor', () => {
  /* Giriş ve Google takas uçları `auth:false` çağrılıyor; oradaki 401 zaten
     "kimlik yok" demek, oturumu temizlemenin anlamı yok. */
  return (async () => {
    const { fn, izler } = apiKur({ status: 401, govde: { message: 'Geçersiz kimlik bilgileri.' } });
    await assert.rejects(() => fn('/api/auth/login', { method: 'POST', auth: false, body: {} }));
    assert.equal(izler.temizlendi, 0);
  })();
});

/* ═══════ ŞİFRE DEĞİŞTİRME: TAZE JETONLAR ATILMIYOR ═══════ */

test('⚠️⚠️ şifre değiştirme yanıtındaki taze jetonlar depoya yazılıyor', () => {
  const bas = KOD.indexOf("cards[1] && !cards[1].dataset.wired");
  assert.notEqual(bas, -1, 'şifre kartının bağlama bloğu bulunamadı');
  const blok = KOD.slice(bas, bas + 1600);

  assert.match(blok, /=\s*await api\('\/api\/auth\/change-password'/,
    'yanıt değişkene alınmıyor: sunucunun gönderdiği taze jetonlar atılıyor ve kullanıcı bir sonraki istekte panelden düşüyor.');
  assert.match(blok, /store\.token\s*=/, 'taze access token depoya yazılmıyor.');
  assert.match(blok, /store\.refreshToken\s*=/, 'taze refresh token depoya yazılmıyor; eskiler iptal edildi, yenileme de başarısız olur.');
});

test('⚠️ sunucu O JETONLARI GERÇEKTEN gönderiyor (sözleşme iki tarafta da duruyor)', () => {
  /* İstemci tarafını kilitlemek tek başına yetmez: sunucu bir gün token
     döndürmeyi bırakırsa panel sessizce `undefined` yazmaya başlar. */
  const bas = AUTH_KONTROLCU.indexOf('export async function changePassword');
  assert.notEqual(bas, -1, 'changePassword bulunamadı');
  const govde = AUTH_KONTROLCU.slice(bas, AUTH_KONTROLCU.indexOf('export async function', bas + 10));
  assert.match(govde, /res\.status\(200\)\.json\(\{[^}]*token/,
    'sunucu artık taze token döndürmüyor; panelde onu yazan satırlar da gözden geçirilmeli.');
  assert.match(govde, /refreshToken/, 'sunucu taze refresh token döndürmüyor.');
  assert.match(govde, /revokeUserRefreshTokens/,
    'eski refresh token\'lar artık iptal edilmiyor; bu testin dayanağı değişmiş.');
});
