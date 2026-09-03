/**
 * PANEL FATURALANDIRMA: KART TİPİ SEÇİMİ (kredi / banka).
 *
 * ⚠️⚠️ NEDEN VAR (09-03, kullanıcı: "faturalandırma kısmına debit kartı
 *    seçeneğini de ekleyelim çünkü eksik"). Panelden ödemeye giden yolda kart
 *    tipi HİÇ sorulmuyordu: onay düğmesi doğrudan abonelik paketiyle
 *    `startCheckout` çağırıyordu. Banka kartı yolu (tek çekim kardeş paket)
 *    sihirbazda vardı, panelde yoktu; yani panelden ödeyen müşteri banka
 *    kartıyla ödeyemiyordu.
 *
 * ⚠️⚠️ BU SÜİTİN ASIL KORUDUĞU ŞEY, EKRANIN ÇEKİLEN TUTARLA UYUŞMASI. Depo bu
 *    sınıfta iki hata yaşadı: 08-12'de plan kartı indirimli, özet liste
 *    fiyatını gösteriyordu; 08-18'de ekran ₺10.800 derken karttan ₺9.000
 *    çekiliyordu. Kart tipi seçimi aynı riski geri getiriyor, çünkü iki ürünün
 *    fiyatı ve indirim kurgusu FARKLI.
 *
 * ⚠️ İddialar kaynak seviyesinde: `bindBilling` DOM'a çok bağlı ve tam
 *    koşturmak kırılgan (aynı gerekçe `panel-olu-kontroller.test.js`te de
 *    var, o dosyanın tüm bindBilling nöbetçileri kaynak okuyor).
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fonksiyonKaynagi, panelKaynagi } from './helpers/panelKaynak.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (...p) => readFileSync(path.join(KOK, ...p), 'utf8');
const BIND = fonksiyonKaynagi('async function bindBilling(');
const APP_HTML = oku('public', 'app.html');
/* ⚠️ Kardeş kimliğini ÜRETEN yer `config/plans.js` (`tekCekimKardesleri` onu
   kullanıyor), controller değil. İlk yazımda controller'a bakılmıştı ve test
   yanlış sebeple kırıldı. */
const PLANS = oku('config', 'plans.js');

/* ═══ 1) KARDEŞ PAKET SÖZLEŞMESİ ═══ */

test('⚠️⚠️ tek çekim kardeşinin kimlik biçimi SUNUCUYLA aynı', () => {
  /* Panel `<abonelikId>-tek-aylik` diye arıyor, sunucu o kimlikle üretiyor.
     Ayrışırsa panel kardeşi bulamaz, seçici hiç çizilmez ve banka kartı yolu
     sessizce kapanır: hata basılmaz, düğme çalışır görünür. */
  assert.match(BIND, /'-tek-aylik'/, 'panel kardeş kimliği biçimini kaybetmiş');
  assert.match(PLANS, /`\$\{id\}-tek-aylik`/, 'sunucu kardeş kimliği biçimini kaybetmiş');
});

/* ═══ 2) SEÇİCİ NE ZAMAN ÇİZİLİYOR ═══ */

test('⚠️ seçici YALNIZ iki yol da alınabilirken çiziliyor', () => {
  /* Tek seçenek varken radyo göstermek ötekini ölü düğme yapar (sihirbazdaki
     `secimSunulsun` kuralının aynısı). */
  assert.match(BIND, /const secimSunulsun = function\(\)\{[\s\S]{0,200}alinir\(secili\)[\s\S]{0,120}alinir\(tekCekimKardesi\(secili\)\)/,
    'seçici koşulu iki paketin de alınabilirliğine bağlı değil');
  assert.match(BIND, /if \(!secimSunulsun\(\)\)\{[\s\S]{0,400}kartTipiKutu\.innerHTML = ''/,
    'koşul sağlanmadığında kutu boşaltılmıyor: ekranda hiçbir şeye bağlanmayan iki kutu kalır');
});

test('⚠️⚠️ seçim kaybolunca kartTipi SIFIRLANIYOR', () => {
  /* Kullanıcı banka kartını seçip sonra o yol kapanırsa (`available:false`),
     bayrak "banka"da kalıp checkout'a ALINAMAYAN bir paket gönderirdi. */
  assert.match(BIND, /if \(!secimSunulsun\(\)\)\{[\s\S]{0,400}kartTipi = 'kredi'/,
    'seçenek kaybolduğunda kartTipi sıfırlanmıyor');
});

/* ═══ 3) PARA: EKRAN ÇEKİLEN TUTARLA UYUŞMALI ═══ */

test('⚠️⚠️ özet `odemePaketi()`den hesaplanıyor, `secili`den DEĞİL', () => {
  /* Banka kartı seçiliyken çekilen tutar kardeşin fiyatı. Abonelik
     rakamlarını gösterip kardeşin tutarını çekmek, 08-18'de kapatılan
     "ekran bir sayı diyor, karttan başkası çekiliyor" hatasının aynısı. */
  assert.match(BIND, /const odemeP = odemePaketi\(\);/, 'özet ödeme paketini hesaplamıyor');
  assert.match(BIND, /const liste = odemeP \? Number\(odemeP\.priceTRY\)/, 'liste fiyatı ödeme paketinden gelmiyor');
  assert.match(BIND, /const indirimli = odemeP &&/, 'indirim ödeme paketinden gelmiyor');
});

test('⚠️⚠️ tek çekim kardeşine indirim UYDURULMUYOR', () => {
  /* Giriş indirimi aboneliğin 3 ay kurgusuna bağlı; kardeşte `indirimliTRY`
     yok, yani `indirimli` kendiliğinden null çıkmalı. Kardeş için ayrı bir
     indirim hesabı EKLENMEMELİ. */
  assert.ok(!/indirimliTRY[\s\S]{0,120}tek-aylik/.test(BIND),
    'tek çekim kardeşine indirim hesabı bağlanmış: olmayan bir avantaj vaat edilir');
});

test('⚠️ indirim satırı yokken GİZLENİYOR ("—" basılmıyor)', () => {
  assert.match(BIND, /satir\.hidden = indirimli === null/,
    'indirim satırı gizlenmiyor: banka kartında "bir indirim vardı ama hesaplanamadı" hissi verir');
});

test('⚠️ plan etiketi ödeme biçimini söylüyor (aylık / tek seferlik)', () => {
  assert.match(BIND, /kartTipi === 'banka' \? 'tek seferlik' : 'aylık'/,
    'plan etiketi her durumda "aylık" diyor; tek çekimde bu yalan');
});

/* ═══ 4) ONAY YÜZEYİ ═══ */

test('⚠️⚠️ düğme etiketi ve alt not kart tipine göre değişiyor', () => {
  /* "Aboneliği Onayla" ve "istediğin zaman iptal et" banka kartı yolunda
     YALAN: o ürün tek çekim, ortada iptal edilecek abonelik yok. */
  assert.match(BIND, /kartTipi === 'banka' \? 'Ödemeyi Onayla' : 'Aboneliği Onayla'/, 'düğme etiketi sabit kalmış');
  assert.match(BIND, /otomatik yenileme yok/, 'tek çekim notu yok');
  assert.match(BIND, /istediğin zaman iptal et/, 'abonelik notu düşmüş');
});

test('⚠️⚠️ checkout SEÇİLEN kart tipinin paketini gönderiyor', () => {
  /* `secili.id` bırakılsaydı seçici ekranda çalışır görünür, ödeme yine
     abonelik olarak açılırdı: sessiz ve pahalı bir yalan. */
  assert.match(BIND, /const p = odemePaketi\(\);[\s\S]{0,120}startCheckout\(p\.id, confirmBtn\)/,
    'onay düğmesi kart tipini yok sayıyor');
});

test('⚠️ banka kartı seçilebilmesi kardeşin ALINABİLİR olmasına bağlı', () => {
  assert.match(BIND, /kartTipi === 'banka'\)\{[\s\S]{0,160}if \(alinir\(k\)\) return k;/,
    'alınamayan kardeş yine de checkout\'a gönderilebiliyor');
});

/* ═══ 5) 08-19 KARARI KORUNUYOR ═══ */

test('⚠️⚠️ plan listesi hâlâ YALNIZ abonelikleri gösteriyor', () => {
  /* 08-19 gerilemesi: `/billing/status` tek çekim kardeşlerini de döndürmeye
     başlayınca liste hepsini basmış ve AYNI ÜÇ HİZMET İKİŞER KEZ çıkmıştı;
     üstelik varsayılan seçili plan tek çekim oluyordu. Kullanıcı bildirdi.
     Doğru model: listede HİZMET, özette ÖDEME BİÇİMİ. */
  assert.match(BIND, /billingType !== 'ONE_TIME'/,
    'tek çekim kardeşleri plan listesine geri sızmış: aynı hizmet ikişer kez görünür');
});

test('⚠️ katalog TAM liste olarak paylaşılıyor (kardeş aranabilsin)', () => {
  /* `tekCekimKardesi` kardeşi `tumPaketler` içinde arıyor; filtrelenmiş
     listede arasaydı kardeşi asla bulamaz ve seçici hiç çizilmezdi. */
  assert.match(BIND, /tumPaketler\.find\(function\(x\)\{ return x && x\.id === p\.id \+ '-tek-aylik'/,
    'kardeş filtrelenmiş listede aranıyor: seçici hiçbir zaman çizilmez');
});

/* ═══ 6) GÖRSEL KAPSAM ═══ */

test('⚠️⚠️ kart tipi CSS\'i İKİ yüzeyi de kapsıyor (kural kopyalanmamış)', () => {
  /* Bileşen panele eklenirken kural kopyalansaydı iki kopya ayrışır ve aynı
     seçici iki ekranda farklı görünürdü. */
  for (const secici of ['.kart-tipi', '.kt-sec', '.kt-ad', '.kt-alt']) {
    const desen = new RegExp(`\\.okami-onb \\${secici}[^{]*, \\.okp \\${secici}`);
    assert.match(APP_HTML, desen, `${secici} paneli kapsamıyor: seçici panelde stilsiz çizilir`);
  }
});

test('⚠️ seçici kutusu özetin İÇİNDE, onay düğmesinin ÜSTÜNDE', () => {
  /* Seçim toplamı ve indirim satırını değiştiriyor; kullanıcı değişikliği
     onaylamadan ÖNCE görmeli. */
  const panel = oku('panel', '05-genel-bakis.js');
  const kutu = panel.indexOf('id="sumKartTipi"');
  /* ⚠️ `indexOf` DEĞİL: "Aboneliği Onayla" ekranda bir bilgi notunda da
     geçiyordu ve test yanlış konumu ölçüyordu. Düğmenin KENDİSİNE çıpalanıyor. */
  const dugme = panel.indexOf('>Aboneliği Onayla</button>');
  const toplam = panel.indexOf('id="sumTotal"');
  assert.ok(kutu > -1, 'seçici kutusu markup\'tan düşmüş');
  assert.ok(toplam < kutu, 'seçici toplamın üstünde: kullanıcı değişen tutarı görmeden seçer');
  assert.ok(kutu < dugme, 'seçici onay düğmesinin altında: kullanıcı seçmeden onaylar');
});
