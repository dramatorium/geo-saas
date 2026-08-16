/**
 * Sihirbazın kendi adresi (/kurulum) — nöbetçi test.
 *
 * Kullanıcı bunu İKİ KEZ bildirdi: "onboarding'de sayfaya F5 yapınca yine panele
 * atıyor". 08-14'te yalnız `/register` için düzeltilmişti; sihirbaz panelden
 * "Siteni ekle" ile ve ödeme dönüşünde `/dashboard` üstünde de çizildiği için
 * o iki yolda bug duruyordu. 08-15'te sihirbaz kendi adresine taşındı.
 *
 * Bu dosya İKİ ŞEYİ BİRDEN koruyor ve ikisi birbirinin panzehiri:
 *   1. YENİLEME DAYANIKLILIĞI: sihirbazın adresi var ve kayıt orada okunuyor.
 *   2. KAFES OLMAMASI: `/dashboard` kaydı OKUMUYOR. Bu ikincisi olmadan
 *      birincisi tehlikeli, çünkü sihirbazda görünür çıkış düğmesi yok
 *      (08-14 kullanıcı kararı); panel de kaydı okusaydı yarım bırakan
 *      kullanıcı panele hiç ulaşamazdı (denetimde ölçülen kafes).
 * Biri düşerse diğerinin de düşmemesi için ikisi aynı dosyada.
 *
 * app.js tarayıcı global'leri istediği için içe aktarılamıyor; kaynak metin
 * üzerinden okunuyor (depodaki diğer app.js nöbetçileriyle aynı yöntem).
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
const nextConfig = readFileSync(path.join(root, 'landing/next.config.ts'), 'utf8');

test('sihirbazın kendi adresi tanımlı ve /kurulum', () => {
  assert.match(appjs, /const SIHIRBAZ_ADRESI = '\/kurulum'/,
    'SIHIRBAZ_ADRESI tanımlı olmalı; adres değişecekse server.js ve next.config.ts ile birlikte değişmeli');
});

/* DAVRANIŞ TESTİ, metin taraması değil (08-15 denetim bulgusu).
   İlk sürümde bu dosya yalnız kaynak metnine bakıyordu ve denetçi şunu ölçtü:
   `sihirbazAdresiniKoru()` gövdesinin başına `return;` eklenince kullanıcının
   iki kez bildirdiği bug birebir geri geliyor ama 67 test yeşil kalıyordu.
   Fonksiyonun gerçek gövdesi çıkarılıp sahte `location`/`history` ile
   koşturuluyor; yöntem `test/panel-sihirbaz-kalicilik.test.js` ile aynı. */
function adresKorumasiniKostur(baslangicYolu) {
  const imza = 'function sihirbazAdresiniKoru()';
  const bas = appjs.indexOf(imza);
  assert.ok(bas !== -1, 'sihirbazAdresiniKoru bulunamadı');
  const sonrasi = appjs.slice(bas);
  const son = sonrasi.indexOf('\n}\n');
  assert.ok(son !== -1, 'sihirbazAdresiniKoru gövdesi ayrıştırılamadı');
  const kaynak = sonrasi.slice(0, son + 2);

  const cagrilar = [];
  const sahteLocation = { pathname: baslangicYolu };
  const sahteHistory = {
    pushState(_a, _b, yol) { cagrilar.push(['push', yol]); sahteLocation.pathname = yol; },
    replaceState(_a, _b, yol) { cagrilar.push(['replace', yol]); sahteLocation.pathname = yol; },
  };
  new Function('location', 'history', 'SIHIRBAZ_ADRESI',
    `${kaynak}\nreturn sihirbazAdresiniKoru();`)(sahteLocation, sahteHistory, '/kurulum');
  return { sonYol: sahteLocation.pathname, cagrilar };
}

test('DAVRANIŞ: panel adresinden açılan sihirbaz kendi adresine taşınıyor', () => {
  const r = adresKorumasiniKostur('/dashboard');
  assert.equal(r.sonYol, '/kurulum',
    '/dashboard üstünde açılan sihirbaz adresini taşımıyor: F5 kullanıcıyı panele düşürür (iki kez bildirilen bug).');
  assert.equal(r.cagrilar.length, 1, 'tam bir geçmiş işlemi bekleniyordu');
  assert.equal(r.cagrilar[0][0], 'push',
    'replaceState kullanılıyor: geldiğimiz panel geçmiş girdisini siler ve geri tuşu kullanıcıyı uygulamanın dışına atar (ölçüldü).');
});

test('DAVRANIŞ: kayıt akışının adresi korunuyor, sihirbaz adresi tekrar itilmiyor', () => {
  const kayit = adresKorumasiniKostur('/register');
  assert.equal(kayit.sonYol, '/register', '/register taşınmamalı: hesap adımında token yok.');
  assert.equal(kayit.cagrilar.length, 0, '/register için geçmişe dokunulmamalı.');

  const kurulum = adresKorumasiniKostur('/kurulum');
  assert.equal(kurulum.cagrilar.length, 0,
    'zaten /kurulum iken tekrar push ediliyor: her çizimde bir geçmiş girdisi birikir ve geri tuşu işe yaramaz.');
});

test('sihirbaz çizilirken adres kendi adresine taşınıyor', () => {
  assert.match(appjs, /function sihirbazAdresiniKoru\(\)/, 'sihirbazAdresiniKoru tanımlı olmalı');
  /* Çağrı TEK HUNİDE (`renderOnboardingWizard`) olmak zorunda: sihirbazın üç
     girişi var ve her biri buraya uğruyor. Girişlere tek tek konsaydı dördüncü
     giriş eklendiğinde unutulurdu. */
  const huni = appjs.slice(appjs.indexOf('function renderOnboardingWizard('));
  const govde = huni.slice(0, huni.indexOf('\nfunction '));
  assert.ok(govde.includes('sihirbazAdresiniKoru()'),
    'renderOnboardingWizard içinde sihirbazAdresiniKoru() çağrılmalı');
  assert.ok(govde.includes('sihirbazDurumunuYaz()'),
    'renderOnboardingWizard içinde sihirbazDurumunuYaz() çağrılmalı');
});

test('kayıt geri yükleme /register VE /kurulum yollarında', () => {
  assert.match(appjs, /const sihirbazYolu = path === '\/register' \|\| path === SIHIRBAZ_ADRESI/,
    'geri yükleme iki yolda da açık olmalı');
});

test('KAFES KORUMASI: panel adresleri kaydı okumuyor', () => {
  const satir = appjs.match(/const sihirbazYolu = .*/);
  assert.ok(satir, 'sihirbazYolu satırı bulunmalı');
  for (const panelYolu of ["'/dashboard'", "'/'", "'/profil'", "'/billing'"]) {
    assert.ok(!satir[0].includes(panelYolu),
      `${panelYolu} sihirbaz yolu sayılmamalı: sihirbazda görünür çıkış yok, panel kaydı okursa kullanıcı panele hiç ulaşamaz`);
  }
});

test('kayıtsız /kurulum panele gönderiliyor', () => {
  /* Aboneliğini YENİLEYEN mevcut müşteri de ödeme sonrası bu adrese düşebiliyor;
     kurulacak bir şey yokken ona "yeni site ekle" formu çıkmamalı. */
  const dal = appjs.slice(appjs.indexOf('if (path === SIHIRBAZ_ADRESI) {'));
  assert.ok(dal.startsWith('if (path === SIHIRBAZ_ADRESI) {'), 'kayıtsız /kurulum dalı bulunmalı');
  assert.match(dal.slice(0, 200), /navigate\('\/dashboard', \{ replace: true \}\)/,
    'kayıt yoksa panele yönlendirilmeli');
});

test('ödeme adımı da kaydediliyor (F5 orada da çalışsın)', () => {
  const yaz = appjs.slice(appjs.indexOf('function sihirbazDurumunuYaz()'));
  const govde = yaz.slice(0, yaz.indexOf('\nfunction '));
  assert.ok(!/if \(onboardingWizard\.odemeBekliyor\) return;/.test(govde),
    'odemeBekliyor kaydı atlayan kapı geri konmamalı: sihirbaz kendi adresine taşındığı için o kapının gerekçesi (panel ziyaretinde ödeme ekranına fırlatma) geçersiz');
});

test('KAFES KORUMASI 2: sihirbazın her iki akışında da panele çıkış var', () => {
  /* 08-15 denetim bulgusu. Üst çubuk (dolayısıyla logo) yalnız `signup` akışında
     basılıyordu; panelden "Siteni ekle" ile açılan sihirbazda (`signup=false`)
     hiçbir çıkış yoktu. Adımlarda çıkış düğmesi zaten bilerek yok, yani F5 tek
     kaçıştı ve sihirbaz kendi adresine taşınınca o da kapandı. */
  const kabuk = appjs.slice(appjs.indexOf('function onboardingWizardShell()'));
  const govde = kabuk.slice(0, kabuk.indexOf('\n}\n'));
  assert.ok(!/const top = onboardingWizard\.signup\s*\n?\s*\?/.test(govde),
    'üst çubuk yine signup koşuluna bağlanmış: "Siteni ekle" akışında panele çıkış kalmaz.');
  assert.ok(govde.includes('id="onbLogo"'), 'logo kabukta yok.');
  const logoAt = govde.indexOf('id="onbLogo"');
  const kosulAt = govde.indexOf('onboardingWizard.signup ?');
  assert.ok(kosulAt === -1 || logoAt < kosulAt,
    'logo signup koşulunun içine alınmış; koşullu olan yalnız giriş bağlantısı olmalı.');
});

test('KAFES KORUMASI 3: "Siteni ekle" ödeme ekranını açmıyor', () => {
  /* `wizardStepContent` ödeme adımını `step`ten ÖNCE kontrol ediyor, yani
     `odemeBekliyor` sıfırlanmazsa ödeme ekranını bir kez görmüş kullanıcının
     "Siteni ekle"si o ekranı açıyor. Orada "İleri" yok. */
  const sifirla = appjs.slice(appjs.indexOf('function resetOnboardingWizard()'));
  const govde = sifirla.slice(0, sifirla.indexOf('\n}\n'));
  for (const alan of ['odemeBekliyor: false', "paket: ''", 'odendi: false']) {
    assert.ok(govde.includes(alan),
      `resetOnboardingWizard ${alan} sıfırlamıyor: "Siteni ekle" ödeme ekranını açar ve o ekranda ileri yok.`);
  }
});

test('çıkış ödeme dönüş işaretini de siliyor', () => {
  const clear = appjs.slice(appjs.indexOf('clear() {'));
  const govde = clear.slice(0, clear.indexOf('\n  },'));
  assert.ok(govde.includes('okami:odeme-donus'),
    'çıkışta ödeme dönüş işareti kalıyor: aynı tarayıcıda giriş yapan sonraki kullanıcı öncekinin seçtiği paketin ödeme ekranını görür.');
});

test('/kurulum SPA rota deseninde', () => {
  const desen = appjs.match(/const APP_ROUTE_PATTERN = .*/);
  assert.ok(desen, 'APP_ROUTE_PATTERN bulunmalı');
  assert.ok(desen[0].includes('kurulum'),
    'kurulum desende olmalı, yoksa panel içi bağlantı tam sayfa gezinme yapar');
});

test('/kurulum hem Express hem Next listesinde (ikisi birlikte)', () => {
  /* Yalnız biri eklenirse istek diğer tarafa düşer ve kullanıcı yenileme sonrası
     404 görür. Bu tam olarak /tesekkur + /tesekkur.js ikilisinde yaşandı. */
  assert.ok(serverjs.includes("'/kurulum'"),
    "server.js appShell listesinde '/kurulum' olmalı");
  assert.ok(nextConfig.includes('"/kurulum"'),
    'landing/next.config.ts EXPRESS_YOLLARI içinde "/kurulum" olmalı');
});
