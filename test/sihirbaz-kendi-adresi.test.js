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

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appjs = readFileSync(path.join(root, 'public/app.js'), 'utf8');
const serverjs = readFileSync(path.join(root, 'server.js'), 'utf8');
const nextConfig = readFileSync(path.join(root, 'landing/next.config.ts'), 'utf8');

test('sihirbazın kendi adresi tanımlı ve /kurulum', () => {
  assert.match(appjs, /const SIHIRBAZ_ADRESI = '\/kurulum'/,
    'SIHIRBAZ_ADRESI tanımlı olmalı; adres değişecekse server.js ve next.config.ts ile birlikte değişmeli');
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
