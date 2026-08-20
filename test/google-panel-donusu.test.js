/**
 * Google dönüşünün PANEL tarafı.
 *
 * Metin taraması değil: `panel/09-yonlendirme.js`teki gerçek fonksiyon
 * kaynaktan çıkarılıp enjekte edilen bağlamla ÇALIŞTIRILIYOR. "Şu satır var mı"
 * yerine "şu davranış oluyor mu" soruluyor.
 */

import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { panelKodu, panelKaynagi, fonksiyonKaynagi, calistir } from './helpers/panelKaynak.js';

const KOD = panelKodu();

/** `googleDonusunuIsle`yi gerçek yardımcılarıyla birlikte kurar. */
function kur({ arama = '', apiYanit = null, apiHata = null } = {}) {
  const gunluk = { toast: [], yazilanDurum: 0, adres: null, apiCagrilari: [] };
  const store = {};
  const onboardingWizard = { signup: false, step: 0, odemeBekliyor: true, hesapAdi: 'ESKI' };

  const baglam = {
    location: { href: `https://x.example/kurulum${arama}`, search: arama },
    history: { replaceState: (_s, _t, url) => { gunluk.adres = url; } },
    toast: (m, k) => gunluk.toast.push([m, k]),
    api: async (yol, opt) => {
      gunluk.apiCagrilari.push([yol, opt]);
      if (apiHata) throw apiHata;
      return apiYanit;
    },
    store,
    onboardingWizard,
    sihirbazDurumunuYaz: () => { gunluk.yazilanDurum += 1; },
    googleIkiAsamaliSor: (bilet) => { gunluk.ikiAsamaliBilet = bilet; },
    /* Sabit veri; kendi iddiası aşağıda ayrıca var. */
    GOOGLE_HATA_METNI: eval(`(${KOD.match(/const GOOGLE_HATA_METNI = (\{[\s\S]*?\n\});/)[1]})`),
  };
  const fn = calistir(
    'async function googleDonusunuIsle()',
    baglam,
    /* ⚠️ Oturum kurma adımı AYRI fonksiyona çıktı (iki çağıranı var: doğrudan
       takas ve 2FA sonrası). Kaynağı buraya enjekte edilmezse testler
       "googleOturumunuKur is not defined" ile patlar. */
    `${fonksiyonKaynagi('function googleIsaretiniSil()')}\n${fonksiyonKaynagi('function googleOturumunuKur(resp)')}`,
  );
  return { fn, gunluk, store, onboardingWizard };
}

test('işaretsiz adreste HİÇBİR ŞEY yapmıyor (panelin normal açılışı)', async () => {
  const { fn, gunluk } = kur({ arama: '' });
  assert.equal(await fn(), false);
  assert.equal(gunluk.apiCagrilari.length, 0, 'her panel açılışında takas denemesi olurdu');
  assert.equal(gunluk.toast.length, 0);
});

test('MEVCUT kullanıcı: token yerleşiyor, sihirbaz kaydı AÇILMIYOR', async () => {
  const { fn, gunluk, store, onboardingWizard } = kur({
    arama: '?google=1',
    apiYanit: { token: 'T', refreshToken: 'R', role: 'CLIENT', yeni: false },
  });
  assert.equal(await fn(), true);
  assert.deepEqual([store.token, store.refreshToken, store.role], ['T', 'R', 'CLIENT']);
  assert.deepEqual(gunluk.apiCagrilari[0][0], '/api/auth/google/exchange');
  assert.equal(gunluk.apiCagrilari[0][1].method, 'POST');
  assert.equal(gunluk.apiCagrilari[0][1].auth, false, 'auth:true olsaydı 401 dalı `store.clear()` yapardı');
  assert.equal(gunluk.yazilanDurum, 0, 'mevcut kullanıcı panele gitmeli, sihirbaza değil');
  assert.equal(onboardingWizard.signup, false);
});

test('⚠️⚠️ YENİ kullanıcı: sihirbaz kaydı SİTE adımında açılıyor', async () => {
  /* Callback yeni kullanıcıyı `/kurulum`a yolluyor ama `route()` o adresi
     yalnız KAYITLI SİHİRBAZ varsa açıyor; kayıt yoksa "kurulum yok, panele git"
     diyor. Kayıt burada açılmazsa kaydolan kullanıcı sitesini hiç girmeden,
     taraması hiç başlamadan boş bir panelde kalır.
     ⚠️ `step` 1 olmalı: 0, `accountStepContent()` döndürür ve hesabı ZATEN olan
        kullanıcıya "Hesabını oluştur" formu çıkarırdı. */
  const { fn, gunluk, onboardingWizard } = kur({
    arama: '?google=1',
    apiYanit: { token: 'T', refreshToken: 'R', role: 'CLIENT', yeni: true, ad: '  Ada Lovelace  ' },
  });
  assert.equal(await fn(), true);
  assert.equal(gunluk.yazilanDurum, 1, 'sihirbaz kaydı yazılmadı, kullanıcı boş panele düşer');
  assert.equal(onboardingWizard.step, 1);
  assert.equal(onboardingWizard.signup, true);
  assert.equal(onboardingWizard.odemeBekliyor, false, 'Google kaydında paket seçilmedi');
  assert.equal(onboardingWizard.hesapAdi, 'Ada Lovelace', 'Google adı verdi, ikinci kez sorulmamalı');
});

test('⚠️ işaret adresten SİLİNİYOR (yenileme ikinci takas denemesi yapmasın)', async () => {
  const { fn, gunluk } = kur({
    arama: '?google=1&x=1',
    apiYanit: { token: 'T', refreshToken: 'R', role: 'CLIENT', yeni: false },
  });
  await fn();
  assert.ok(gunluk.adres, 'replaceState hiç çağrılmadı');
  assert.ok(!gunluk.adres.includes('google=1'), `işaret adreste kaldı: ${gunluk.adres}`);
  assert.ok(gunluk.adres.includes('x=1'), 'başkasının parametresi de silinmiş');
});

test('parola iptali kullanıcıya SÖYLENİYOR', async () => {
  /* Sessiz geçmek, kullanıcının bir daha parolayla giremeyeceğini gizlemek
     olurdu (sebebi: googleHesap.js pre-hijacking savunması). */
  const { fn, gunluk } = kur({
    arama: '?google=1',
    apiYanit: { token: 'T', refreshToken: 'R', role: 'CLIENT', yeni: false, parolaIptal: true },
  });
  await fn();
  const metin = gunluk.toast.map((t) => t[0]).join(' ');
  assert.match(metin, /parola/i);
  assert.match(metin, /Şifremi unuttum/i, 'çıkış yolu söylenmeli, yoksa kullanıcı kilitli sanır');
});

test('takas patlarsa token YAZILMIYOR ve sebep ekrana çıkıyor', async () => {
  const { fn, gunluk, store } = kur({
    arama: '?google=1',
    apiHata: Object.assign(new Error('Google giriş bileti geçersiz ya da süresi dolmuş.'), { status: 400 }),
  });
  assert.equal(await fn(), false);
  assert.equal(store.token, undefined, 'yarım oturum kalırsa panel 401 döngüsüne girer');
  assert.equal(gunluk.toast[0][1], 'error');
});

test('hata dalı: sunucunun her kodu bir CÜMLEYE karşılık geliyor', async () => {
  /* Sunucu `girisAdresi(kod)` ile yedi kod üretiyor; birine karşılık gelen
     metin yoksa kullanıcı "Google ile giriş tamamlanamadı" genel cümlesini
     görür ve ne olduğunu anlamaz. */
  const sunucu = /girisAdresi\('([a-z-]+)'\)/g;
  const kaynak = readFileSync(new URL('../controllers/googleAuthController.js', import.meta.url), 'utf8');
  const kodlar = [...kaynak.matchAll(sunucu)].map((m) => m[1]);
  assert.ok(kodlar.length >= 6, `sunucuda beklenenden az hata kodu bulundu: ${kodlar}`);
  const { gunluk, fn } = kur({ arama: '?google_hata=iptal' });
  assert.equal(await fn(), false);
  assert.equal(gunluk.apiCagrilari.length, 0, 'hata dalında takas denenmemeli');

  const harita = eval(`(${KOD.match(/const GOOGLE_HATA_METNI = (\{[\s\S]*?\n\});/)[1]})`);
  for (const kod of new Set(kodlar)) {
    assert.ok(harita[kod], `panelde karşılığı olmayan sunucu hata kodu: ${kod}`);
  }
});

test('düğme yapılandırma KAPALIYKEN hiç çizilmiyor', async () => {
  /* Çalışmayan düğme göstermiyoruz: anahtar yoksa uç 503 döner ve kullanıcı
     sebepsiz bir hata ekranına düşerdi. */
  const cizAcik = calistir('function googleDugmesi()', {
    googleGirisiAcik: () => true,
  });
  const cizKapali = calistir('function googleDugmesi()', {
    googleGirisiAcik: () => false,
  });
  assert.equal(cizKapali(), '');
  const html = cizAcik();
  assert.match(html, /href="\/api\/auth\/google"/);
  assert.match(html, /Google/);
});

test('düğme HER İKİ kimlik ekranında da var (giriş + kayıt)', async () => {
  for (const imza of ['function renderLogin()', 'function accountStepContent()']) {
    assert.match(fonksiyonKaynagi(imza), /googleDugmesi\(\)/, `${imza} içinde Google düğmesi yok`);
  }
});

test('boot `route()`u doğrudan DEĞİL, dönüş işlendikten sonra çağırıyor', async () => {
  /* Token yerleşmeden yönlendirici koşarsa kullanıcıyı `/login`e atar ve Google
     akışı her seferinde başa döner. */
  const son = KOD.trimEnd().split('\n').filter((s) => s.trim()).pop();
  assert.match(son, /googleDonusunuIsle\(\)[\s\S]*route/);
  assert.ok(!/^\s*route\(\);\s*$/.test(son), 'çıplak route() çağrısı geri gelmiş');
});

/* ─────────────── iki adımlı doğrulama dalı ─────────────── */

test('⚠️⚠️ `totpRequired` gelince OTURUM AÇILMIYOR, kod ekranı çiziliyor', async () => {
  /* Sunucu 2FA açık kullanıcıya token vermiyor; panel de vermiş gibi
     davranmamalı. `store.token` burada dolarsa `route()` kullanıcıyı panele
     sokar ve ikinci adım hiç sorulmaz. */
  const { fn, gunluk, store } = kur({
    arama: '?google=1',
    apiYanit: { totpRequired: true, dogrulamaBileti: 'DB1' },
  });
  assert.equal(await fn(), 'ikiAsamali');
  assert.equal(gunluk.ikiAsamaliBilet, 'DB1', 'kod ekranına bilet geçmedi');
  assert.equal(store.token, undefined, '⚠️ token yerleşti: ikinci adım atlanabilir');
  assert.equal(store.refreshToken, undefined);
});

test('⚠️ kod ekranı açıkken `route()` ÇAĞRILMIYOR (yoksa ekran anında silinir)', async () => {
  /* Kuyruk satırı bir fonksiyon değil, dosyanın en altındaki ifade. Metin
     taraması yerine ifadenin KENDİSİ çalıştırılıyor. */
  const satir = panelKaynagi().split('\n').find((l) => l.startsWith('googleDonusunuIsle()'));
  assert.ok(satir, 'panelin google kuyruk satırı bulunamadı');

  const cagrilar = [];
  /* ⚠️ Satır artık `gscDonusunuIsle()`yi de çağırıyor (Search Console dönüş
     mesajı); testin ilgilendiği şey `route()`un çağrılıp çağrılmadığı, o yüzden
     öteki sahteleniyor. */
  const kos = (sonuc) => new Function('googleDonusunuIsle', 'route', 'gscDonusunuIsle', `${satir}`)(
    async () => sonuc,
    () => cagrilar.push(sonuc),
    () => {},
  );

  await kos('ikiAsamali');
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(cagrilar, [], 'kod ekranı `route()` ile silinirdi');

  await kos(true);
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(cagrilar, [true], 'normal dalda yönlendirici hiç koşmuyor');
});
