/**
 * Çıkıştan sonra tarayıcıda kişisel veri kalmasın (nöbetçi).
 *
 * 08-15 denetim bulgusu, AĞIR. Fatura profili checkout başlarken
 * `sessionStorage['okami:odeme-istegi']` içine yazılıyor: TCKN/VKN, ad soyad,
 * AÇIK ADRES, telefon. `store.clear()` onu silmiyordu ve `faturaFormunuDoldur`
 * yalnız 45 dakikalık tazeliğe bakıyordu, kimin yazdığına bakmıyordu.
 *
 * Ölçülen senaryo (Chrome, mutasyon testiyle birebir üretildi): A ödeme
 * başlatır, çıkış yapar (aynı sekme, aynı belge); 45 dakika içinde B aynı
 * sekmede giriş yapıp Faturalandırma ekranını açar ve formda A'nın TCKN'sini,
 * adını ve açık adresini görür. Devtools gerekmiyor.
 *
 * İKİ SAVUNMA VAR, İKİSİ DE GEREKLİ:
 *   1. Çıkış kaydı siliyor (normal yol).
 *   2. Sahiplik kapısı (çıkış yapılmadan oturum el değiştiren yollar).
 * Biri kaldırılırsa diğeri hâlâ tutar; bu test ikisini birden bekliyor.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { panelKaynagi } from './helpers/panelKaynak.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appjs = panelKaynagi();
const serverjs = readFileSync(path.join(root, 'server.js'), 'utf8');
const robots = readFileSync(path.join(root, 'public/robots.txt'), 'utf8');

function govde(imza) {
  const bas = appjs.indexOf(imza);
  assert.ok(bas !== -1, `${imza} bulunamadı`);
  const sonrasi = appjs.slice(bas + imza.length);
  const son = sonrasi.indexOf('\n}');
  return sonrasi.slice(0, son === -1 ? 2000 : son);
}

test('çıkış fatura isteğini siliyor', () => {
  const clear = govde('clear() {');
  assert.ok(clear.includes('odemeIsteginiSil()'),
    'store.clear() fatura isteğini silmiyor: aynı sekmede giriş yapan sonraki kullanıcı öncekinin TCKN/adres/telefonunu görür.');
  const sil = govde('function odemeIsteginiSil()');
  assert.ok(sil.includes('ODEME_ISTEK_ANAHTARI'), 'odemeIsteginiSil ödeme isteğini silmiyor.');
  assert.ok(sil.includes('ODEME_DUZELT_ANAHTARI'), 'odemeIsteginiSil düzeltme notunu silmiyor.');
});

/* DAVRANIŞ TESTİ (08-15 denetim bulgusu). Metin taraması yetmiyordu: denetçi
   `if (!sahip || istek.sahip !== sahip) return;` satırını `if (false && (...))`
   yapınca kapı ölüyor ama metin testleri yeşil kalıyordu. Fonksiyonun gerçek
   gövdesi çıkarılıp sahte form ve sahte sessionStorage ile koşturuluyor. */
function doldurmayiKostur({ kayitSahibi, girisYapan }) {
  const imza = 'function faturaFormunuDoldur(form) {';
  const bas = appjs.indexOf(imza);
  assert.ok(bas !== -1, 'faturaFormunuDoldur bulunamadı');
  const sonrasi = appjs.slice(bas);
  const son = sonrasi.indexOf('\n}\n');
  const kaynak = sonrasi.slice(0, son + 2);

  const alanlar = ['contactName', 'identityNumber', 'gsmNumber', 'address', 'city', 'country', 'zipCode'];
  const elemanlar = {};
  alanlar.forEach((ad) => { elemanlar[ad] = { value: '' }; });
  const form = { elements: elemanlar };

  const kayit = {
    billingProfile: {
      contactName: 'Ahmet Yilmaz', identityNumber: '12345678901', gsmNumber: '+905551112233',
      address: 'Ornek Sk. No 5', city: 'Istanbul', country: 'Türkiye', zipCode: '34100',
    },
    sahip: kayitSahibi,
    t: Date.now(),
  };
  const sahteSession = { getItem: (k) => (k === 'okami:odeme-istegi' ? JSON.stringify(kayit) : null) };

  new Function('form', 'sessionStorage', 'ODEME_ISTEK_ANAHTARI', 'FATURA_ALAN_ADLARI', 'currentUserId',
    `${kaynak}\nreturn faturaFormunuDoldur(form);`)(
    form, sahteSession, 'okami:odeme-istegi', alanlar, () => girisYapan,
  );
  return elemanlar;
}

test('DAVRANIŞ: başkasının kaydı forma dolmuyor', () => {
  const yabanci = doldurmayiKostur({ kayitSahibi: 'kullanici-A', girisYapan: 'kullanici-B' });
  assert.equal(yabanci.identityNumber.value, '',
    'A\'nın TCKN\'si B\'nin formuna doldu. Ölçülen senaryo: A çıkar, B aynı sekmede girer, Faturalandırma\'yı açar.');
  assert.equal(yabanci.address.value, '', 'A\'nın açık adresi B\'nin formuna doldu.');
  assert.equal(yabanci.contactName.value, '', 'A\'nın adı B\'nin formuna doldu.');

  const sahipsiz = doldurmayiKostur({ kayitSahibi: 'kullanici-A', girisYapan: null });
  assert.equal(sahipsiz.identityNumber.value, '',
    'token yokken bile kayıt forma doluyor.');
});

test('DAVRANIŞ: kendi kaydın forma doluyor (aşırı düzeltme yok)', () => {
  const kendi = doldurmayiKostur({ kayitSahibi: 'kullanici-A', girisYapan: 'kullanici-A' });
  assert.equal(kendi.identityNumber.value, '12345678901',
    'kendi kaydı da doldurulmuyor: /odeme 400 dönünce kullanıcı yedi alanı baştan yazar (08-14 düzeltmesi ölmüş).');
  assert.equal(kendi.address.value, 'Ornek Sk. No 5');
});

test('fatura formunu geri doldurma sahiplik kapısından geçiyor', () => {
  const doldur = govde('function faturaFormunuDoldur(form) {');
  assert.ok(doldur.includes('currentUserId()'),
    'geri doldurma kaydın sahibine bakmıyor: çıkış yapılmadan oturum el değişirse başkasının TCKN\'si forma dolar.');
  assert.match(doldur, /istek\.sahip !== sahip/,
    'sahiplik karşılaştırması yok.');
  /* Kapı, tazelik kontrolünden ÖNCE olmalı: sahibi yanlış bir kayıt taze diye
     doldurulmamalı. */
  assert.ok(doldur.indexOf('istek.sahip !== sahip') < doldur.indexOf('45 * 60 * 1000'),
    'sahiplik kapısı tazelik kontrolünden sonra geliyor.');
});

test('checkout kaydı sahibini yazıyor', () => {
  const bas = appjs.indexOf('sessionStorage.setItem(ODEME_ISTEK_ANAHTARI');
  assert.ok(bas !== -1, 'checkout kaydı yazımı bulunamadı.');
  const blok = appjs.slice(bas, bas + 1400);
  assert.match(blok, /sahip: currentUserId\(\)/,
    'kayıt sahibini yazmıyor; sahiplik kapısı her zaman reddeder ve geri doldurma tamamen ölür.');
});

test('kapatılmış uyarı işaretleri çıkışta siliniyor', () => {
  const clear = govde('clear() {');
  assert.ok(clear.includes('geo_anomaly_dismiss_'),
    'çıkışta tenant kimliği taşıyan uyarı anahtarları kalıyor.');
});

test('panel betikleri arama motorlarına kapalı', () => {
  /* İki katman: robots.txt (rica) ve X-Robots-Tag (yanıtın kendisinde).
     Yalnız robots.txt yeterli değil, uymayan tarayıcı yine dizine koyabilir. */
  for (const dosya of ['/app.js', '/odeme.js', '/tesekkur.js', '/theme-init.js']) {
    assert.ok(robots.includes(`Disallow: ${dosya}`),
      `robots.txt ${dosya} yolunu disallow etmiyor; dosya derlenmeden servis ediliyor ve tamamı okunabilir.`);
  }
  /* `/cerez.js` BİLEREK KAPALI DEĞİL (08-15 denetim bulgusu). Panel dosyası
     değil: Next landing onu her sayfada `beforeInteractive` ile yüklüyor.
     Disallow edilseydi Googlebot ve AI tarayıcıları pazarlama sayfalarını
     render ederken gereken bir kaynağı çekemezdi. AI görünürlüğü satan bir
     üründe bu, ürünün kendi iddiasına ters düşerdi. */
  assert.ok(!robots.includes('Disallow: /cerez.js'),
    '/cerez.js disallow edilmiş: landing her sayfada yüklüyor, botlar sayfaları render edemez.');
  assert.ok(robots.includes('Disallow: /kurulum'), 'robots.txt yeni sihirbaz adresini disallow etmiyor.');
  assert.match(serverjs, /X-Robots-Tag'?\]?,?\s*'noindex, nofollow'/,
    'panel betiklerine X-Robots-Tag verilmiyor.');
  const bas = serverjs.indexOf("res.set('X-Robots-Tag'");
  const statik = serverjs.indexOf('app.use(express.static');
  assert.ok(bas !== -1 && bas < statik,
    'X-Robots-Tag başlığı express.static SONRASINDA; o sırada dosya çoktan gönderilmiş olur.');
});

test('servis edilen kaynakta müşteri ve rakip adı geçmiyor', () => {
  /* Gerçek pilot müşterinin alan adı ve iki TR rakibin adı yorumlarda yazılıydı.
     Teknik açık değil; müşteri gizliliği ve ticari konumlandırma meselesi.
     Tasarım gerekçesi kalsın, isim `CONTEXT.md`/`brain/` gibi servis edilmeyen
     yerde dursun. */
  for (const ad of ['lagantyapi', 'Visby', 'RoiGeo']) {
    assert.ok(!appjs.includes(ad),
      `public/app.js içinde "${ad}" geçiyor; bu dosya derlenmeden tarayıcıya gidiyor.`);
  }
});

test('doğrulama kapısının gevşek uç listesi servis edilmiyor', () => {
  assert.ok(!appjs.includes('dashboard/tenants/insights/edge/billing/me'),
    'hangi uçların e-posta doğrulaması istemediği panel kaynağında listeli; politika middleware/auth.js içinde kalmalı.');
});

test('yarım KVKK metni servis edilmiyor', () => {
  assert.ok(!appjs.includes('[kayıtlı adres eklenecek]'),
    'doldurulmamış yasal yer tutucu servis edilen kaynakta.');
  assert.ok(!appjs.includes('function renderKvkk()'),
    'ulaşılamayan renderKvkk geri gelmiş; gerçek metin Next tarafında.');
});
