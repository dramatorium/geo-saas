/**
 * PANEL ADRESİ: OTURUM AÇIKKEN `/login` YAZMAZ.
 *
 * ⚠️⚠️ NEDEN VAR (08-30, kullanıcı bildirimi: "paneldeki url'de login
 *    yazmamalı"). `route()` iki satırla tokensiz ziyaretçiyi giriş ekranına
 *    alıyordu:
 *        if (!store.token && path === '/register') return renderAuth('register');
 *        if (!store.token && path === '/login')    return renderAuth('login');
 *    Tokenli kullanıcı bu iki satırdan DÜŞÜYOR, aşağı akıyor ve panel
 *    çiziliyor; ama adrese hiç dokunulmuyordu. ÖLÇÜLDÜ (gerçek panel, sahte
 *    oturum): `/login` -> panel çizildi, `location.pathname` hâlâ `/login`;
 *    `/register` de aynı. Kullanıcı panelin içindeyken adres çubuğunda "login"
 *    görüyordu; yer imine eklerse ya da paylaşırsa yanlış adres yayılıyordu.
 *
 * ⚠️⚠️ SIRALAMA BU DOSYANIN ASIL KONUSU. `/register` sihirbazın da adresi:
 *    yarım kalmış kurulum kaydı yönlendirmeden ÖNCE geri yükleniyor. Düzeltme
 *    yukarı taşınırsa kurulumun ortasında F5 yapan kullanıcı kaydını kaybedip
 *    panele düşer, yani kullanıcının İKİ KEZ bildirdiği hata geri gelir
 *    (bkz. [[sihirbaz-kendi-adresi]] ve `test/panel-sihirbaz-kalicilik.test.js`).
 *    Bu yüzden burada yalnız "yönlendirme var mı" değil, "yarım sihirbaz hâlâ
 *    korunuyor mu" da sınanıyor. İkisi birbirinin panzehiri.
 *
 * ⚠️ DAVRANIŞ TESTİ, metin taraması DEĞİL. Bu depoda ölçülmüş bir ders var:
 *    yalnız kaynak metnine bakan nöbetçi, gövdenin başına `return;` eklenince
 *    yeşil kalıyor. Gerçek `route()` gövdesi çıkarılıp sahte
 *    `location`/`history`/`store` ile koşturuluyor; yöntem
 *    `test/sihirbaz-kendi-adresi.test.js` ile aynı.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { panelKaynagi } from './helpers/panelKaynak.js';

const KAYNAK = panelKaynagi();

/**
 * Gerçek `route()` gövdesini sahte tarayıcı dünyasında koşturur.
 *
 * ⚠️ SERBEST TANIMLAYICILAR `with` + Proxy ile karşılanıyor: `route()` yirmiden
 *    fazla çizim fonksiyonu çağırıyor ve hepsini elle taklit etmek, listeye
 *    yeni bir çağrı eklendiğinde sessizce bozulan bir test üretirdi. Proxy
 *    bilinmeyen her adı KAYIT TUTAN boş bir fonksiyona çeviriyor, yani hangi
 *    dalın koştuğu da ölçülebiliyor.
 */
function routeKostur({ yol, token = 'demo', yarimSihirbaz = null }) {
  const bas = KAYNAK.indexOf('function route() {');
  assert.notEqual(bas, -1, 'route() bulunamadı');
  const son = KAYNAK.indexOf('\n}\n', bas);
  assert.notEqual(son, -1, 'route() gövdesi ayrıştırılamadı');
  const govde = KAYNAK.slice(bas, son + 2);

  const cagrilar = [];
  const location = { pathname: yol, search: '', href: 'https://x' + yol, hash: '' };
  const history = {
    pushState(_a, _b, y) { cagrilar.push(['push', y]); location.pathname = String(y).split('?')[0]; },
    replaceState(_a, _b, y) { cagrilar.push(['replace', y]); location.pathname = String(y).split('?')[0]; },
  };

  /* Gerçek `navigate` davranışı: geçmişi yazar ve `route()`u TEKRAR çağırır.
     Tekrar çağırmak burada gereksiz (ve sonsuz döngü riski), o yüzden yalnız
     geçmiş yazılıyor; ölçtüğümüz şey hedef adres. */
  const bilinen = {
    location,
    history,
    store: { token, refreshToken: null, role: 'ADMIN', clear() { cagrilar.push(['clear']); } },
    SIHIRBAZ_ADRESI: '/kurulum',
    navigate(hedef, secenek) {
      cagrilar.push(['navigate', hedef, secenek && secenek.replace ? 'replace' : 'push']);
      location.pathname = String(hedef).split('?')[0];
    },
    sihirbazDurumunuOku: () => yarimSihirbaz,
    saklananOdemePaketi: () => null,
    odemeDonusIsareti: () => null,
    pendingPanelScreen: null,
    selectedTenantId: null,
  };

  const dunya = new Proxy(bilinen, {
    has: () => true,
    get(hedef, ad) {
      if (ad === Symbol.unscopables) return undefined;
      if (ad in hedef) return hedef[ad];
      /* Bilinmeyen ad: hangi çizimin koştuğunu kaydeden boş fonksiyon. */
      return (...arg) => { cagrilar.push([String(ad), ...arg.map((a) => (typeof a === 'object' ? '{}' : a))]); };
    },
    set(hedef, ad, deger) { hedef[ad] = deger; return true; },
  });

  // eslint-disable-next-line no-new-func
  new Function('__dunya', `with (__dunya) { ${govde}\n return route(); }`)(dunya);
  return { sonYol: location.pathname, cagrilar, cagriAdlari: cagrilar.map((c) => c[0]) };
}

test('⚠️⚠️ oturum AÇIKKEN `/login` panele yönlendiriliyor (adres "login" kalmıyor)', () => {
  const r = routeKostur({ yol: '/login' });
  assert.equal(
    r.sonYol,
    '/dashboard',
    'Oturumu olan kullanıcı `/login` adresinde panel görüyor ve adres "login" kalıyor.\n'
    + 'Ölçüldü: panel çiziliyor, `location.pathname` değişmiyor.',
  );
  const nav = r.cagrilar.find((c) => c[0] === 'navigate');
  assert.ok(nav, 'yönlendirme hiç yapılmıyor');
  assert.equal(
    nav[2],
    'replace',
    '`push` kullanılmış: geri tuşu kullanıcıyı `/login`e döndürür, orası yine panele çözülür ve adres tekrar bozulur',
  );
});

test('⚠️ oturum AÇIKKEN `/register` de panele yönlendiriliyor', () => {
  const r = routeKostur({ yol: '/register' });
  assert.equal(r.sonYol, '/dashboard', 'oturumu olan kullanıcı `/register` adresinde kalıyor');
});

test('⚠️⚠️ YARIM SİHİRBAZ korunuyor: `/register` yönlendirilmiyor, kayıt açılıyor', () => {
  /* ⚠️⚠️ BU İDDİA YÖNLENDİRMENİN PANZEHİRİ. Düzeltme `yarimSihirbaz` dalının
     ÜSTÜNE taşınırsa kurulumun ortasında F5 yapan kullanıcı kaydını kaybedip
     panele düşer; kullanıcı o hatayı iki kez bildirmişti ve sihirbazda görünür
     çıkış düğmesi olmadığı için sonuç sessiz veri kaybı olur. */
  const kayit = { step: 2, signup: true, url: 'https://ornek.com' };
  const r = routeKostur({ yol: '/register', yarimSihirbaz: kayit });
  assert.equal(r.sonYol, '/register', 'yarım kurulumu olan kullanıcı panele fırlatılıyor: kayıt kaybolur');
  assert.ok(
    r.cagriAdlari.includes('kayitliSihirbaziAc'),
    'kayıtlı sihirbaz geri yüklenmiyor; yönlendirme yarım kurulum dalının ÜSTÜNE taşınmış olabilir',
  );
  assert.ok(!r.cagrilar.some((c) => c[0] === 'navigate'), 'yarım sihirbaz varken yönlendirme yapılmamalı');
});

test('⚠️ TOKENSİZ ziyaretçi giriş ve kayıt ekranlarını görmeye devam ediyor', () => {
  /* Yönlendirme, tokensiz dalın ALTINDA olmak zorunda; üstüne çıkarsa giriş
     ekranı sonsuz bir yönlendirme halkasına döner ve kimse giriş yapamaz. */
  const giris = routeKostur({ yol: '/login', token: null });
  assert.equal(giris.sonYol, '/login', 'tokensiz ziyaretçi `/login`de tutulmuyor');
  assert.ok(giris.cagriAdlari.includes('renderAuth'), 'giriş ekranı çizilmiyor');
  assert.ok(!giris.cagrilar.some((c) => c[0] === 'navigate'), 'tokensiz ziyaretçi yönlendiriliyor: giriş halkaya girer');

  const kayit = routeKostur({ yol: '/register', token: null });
  assert.equal(kayit.sonYol, '/register', 'tokensiz ziyaretçi `/register`de tutulmuyor');
  assert.ok(kayit.cagriAdlari.includes('renderAuth'), 'kayıt ekranı çizilmiyor');
});

test('⚠️ TOKENSİZ ziyaretçi panel adreslerinden `/login`e alınıyor (kapı duruyor)', () => {
  for (const yol of ['/dashboard', '/profil', '/billing']) {
    const r = routeKostur({ yol, token: null });
    assert.equal(r.sonYol, '/login', `tokensiz ziyaretçi ${yol} adresinde panele düşüyor`);
  }
});
