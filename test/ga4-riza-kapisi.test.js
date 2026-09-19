/**
 * Google Analytics 4 kurulumu: etiket her sayfada, çerez yalnız rızayla.
 *
 * ⚠️⚠️ KİP 08-15'TE DEĞİŞTİ, İKİ AŞAMALI OLDU:
 *    1. Önce "basic": etiket ancak rıza verilince yükleniyordu. Google'ın
 *       kurulum talimatındaki ham blok bilerek yapıştırılmamıştı.
 *    2. Sonra "advanced" (kullanıcı talimatı iki kez iletip "düzgün bir şekilde
 *       ekle, Google'ın dediği gibi" dedi): etiket artık KOŞULSUZ yükleniyor.
 *       Sebep pratik: basic kipte GA4 paneli rıza verilene kadar "veri yok"
 *       gösteriyor ve Google'ın etiket doğrulaması etiketi hiç bulamıyor.
 *
 * BUGÜNKÜ SÖZLEŞME, üç madde ve üçü de burada korunuyor:
 *    · Etiket her sayfada yükleniyor (Google'ın talimatı).
 *    · Yükleyici SAYFA BAŞINA BİR TANE (Google'ın "birden fazla Google etiketi
 *      eklemeyin" uyarısı); iki ürün tek yükleyiciye `config` ile bağlanıyor.
 *    · Rıza gelene kadar dört sinyal de `denied`, yani çerez yazılmıyor ve
 *      kullanıcı kimliğe bağlanmıyor.
 *
 * ⚠️ İKİ KOPYA: `public/cerez.js` (Express) ve `landing/public/cerez.js` (Next).
 *    Üretimde servis edilen LANDING kopyası, ama ikisi ayrışmamalı.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { fonksiyonKaynagi } from './helpers/panelKaynak.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(root, p), 'utf8');
const KOPYALAR = ['public/cerez.js', 'landing/public/cerez.js'];
const OLCUM_KIMLIGI = 'G-CE74RCJY83';

for (const dosya of KOPYALAR) {
  test(`${dosya}: GA4 kimliği tanımlı`, () => {
    assert.ok(oku(dosya).includes(OLCUM_KIMLIGI), 'ölçüm kimliği yok.');
  });

  test(`${dosya}: TEK yükleyici ve tetik RIZA KAPISININ arkasında`, () => {
    const kaynak = oku(dosya);
    const yukleyiciSayisi = (kaynak.match(/googletagmanager\.com\/gtag\/js/g) || []).length;
    assert.equal(yukleyiciSayisi, 1,
      'birden fazla gtag.js yükleyicisi var; Google "sayfa başına tek Google etiketi" diyor.');
    assert.ok(!/<script[^>]*googletagmanager/i.test(kaynak),
      'ham Google bloğu yapıştırılmış: yükleyici iki kez eklenir ve consent sırası bozulur.');

    /* ⚠️⚠️ BU KURAL 09-19'DA TERSİNE ÇEVRİLDİ. 08-15 ile 09-19 arasında
       "advanced" kip yürürlükteydi ve burada tetiğin KOŞULSUZ olması
       kollanıyordu ("basla() etiketi koşulsuz tetiklemeli"). Kaldırıldı:
       yükleme isteği tek başına IP + User-Agent + sayfa adresi taşıyor, yani
       rızaya tabi işleme rızadan önce yapılıyordu (KVKK Çerez Rehberi s.28-29;
       Kurul 08/08/2024, 2024/1361). Şimdi kollanan kural şu: tetik VAR ama
       KOŞULA bağlı ve koşul rızanın kendisi.
       ⚠️ ÇAĞRININ ADINA DEĞİL KURALA BAĞLI (08-21 dersi korundu): yükleme
          `etiketiYukle` -> `etiketiSirala` diye taşındığında bu nöbetçi
          davranış hiç değişmediği hâlde kırmızıya dönmüştü.
       ⚠️ Zincirin gerçekten yüklemeye vardığı, iki kimliği birlikte götürdüğü
          ve veri kaybetmediği `test/etiket-gecikmesi.test.js`te; rıza yokken
          hiçbir betiğin inmediği `test/cerez-uctan-uca.test.js`te
          ÇALIŞTIRILARAK ölçülüyor. */
    const basla = kaynak.slice(kaynak.indexOf('function basla()'));
    const govde = basla.slice(0, basla.indexOf('\n  }'));
    const tetik = govde.search(/etiketi(Sirala|SimdiYukle|Yukle)\s*\(/);
    assert.notEqual(tetik, -1,
      'basla() etiketi hiç tetiklemiyor: rıza verildiğinde de ölçüm çalışmaz.');
    const kararAt = govde.search(/kararOku\s*\(/);
    assert.ok(kararAt > -1 && kararAt < tetik,
      'Etiket, karar OKUNMADAN tetikleniyor: rıza öncesi istek gider.');
    assert.match(govde, /if\s*\(\s*k\.reklam\s*\)\s*etiketi(Sirala|SimdiYukle|Yukle)\s*\(/,
      'Tetik rıza koşuluna bağlı değil. Kapı "karar var mı" değil "RIZA var mı" '
      + 'diye sormalı; reddeden ziyaretçide de etiket inerse ihlal sürer.');
  });

  test(`${dosya}: analytics_storage varsayılanda denied, rızayla granted`, () => {
    const kaynak = oku(dosya);
    const varsayilan = kaynak.slice(kaynak.indexOf("gtag('consent', 'default'"), kaynak.indexOf("gtag('set', 'ads_data_redaction'"));
    assert.match(varsayilan, /analytics_storage:\s*'denied'/,
      'analiz varsayılanda reddedilmiyor.');
    const uygula = kaynak.slice(kaynak.indexOf('function rizayiUygula'), kaynak.indexOf('function reklamIzleriniSil'));
    assert.match(uygula, /analytics_storage:\s*'granted'/,
      'rıza verilince analiz açılmıyor; GA4 yüklenir ama ölçmez.');
    /* ⚠️⚠️ "RIZA GELİNCE ETİKET HEMEN YÜKLENİR" KURALI DURUYOR, YERİ DEĞİŞTİ
       (08-21). Yükleme `rizayiUygula`dan çıkarıldı: orada dururken kayıtlı
       rızası olan DÖNEN ziyaretçide `basla()` zinciri etiketi yine
       `DOMContentLoaded`ta yüklüyordu, yani gecikme o ziyaretçide hiç
       çalışmıyordu. Çağrı `karar()` içine, tıklamanın yanına alındı; kullanıcı
       "kabul"e bastığı anda beklemenin bir anlamı yok. */
    const kararGovde = fonksiyonKaynagi('function karar(reklam)', kaynak);
    assert.match(kararGovde, /rizayiUygula\(true\)[\s\S]*?etiketiSimdiYukle\(\)/,
      'rıza verilince etiket hemen yüklenmiyor: kullanıcı kabul etti ama ölçüm gecikmede bekliyor.');
  });

  test(`${dosya}: rıza geri çekilince GA çerezleri de siliniyor`, () => {
    const kaynak = oku(dosya);
    const sil = kaynak.slice(kaynak.indexOf('function reklamIzleriniSil'), kaynak.indexOf('/* ——— 3) ARAYÜZ'));
    assert.match(sil, /'_ga'/, '_ga silinmiyor: geri çekme analiz tarafında gerçek olmaz.');
    assert.match(sil, /'_ga_'/, '_ga_<kimlik> silinmiyor.');
  });

  test(`${dosya}: rıza sürümü yükseltilmiş (eski rızalar yeniden soruluyor)`, () => {
    /* 1. sürümde yalnız "reklam" anlatılmıştı. Damga yükseltilmezse o rıza,
       anlatılmamış bir amaç (site içi ölçüm) için de verilmiş sayılırdı. */
    assert.match(oku(dosya), /var SURUM = ([2-9]|\d{2,})/,
      'SURUM 1de kalmış: eski rızalar yeni kategoriyi kapsıyormuş gibi davranılır.');
  });

  test(`${dosya}: kategori metni ölçümü de söylüyor`, () => {
    const kaynak = oku(dosya);
    assert.match(kaynak, /pazarlama ve ölçüm çerezleri/,
      'ayarlar panelindeki kategori başlığı ölçümü anmıyor; rıza toplulaştırılmış ama gizli olmamalı.');
    assert.match(kaynak, /Google Analytics 4/,
      'kategori açıklaması GA4ü anmıyor.');
    assert.match(kaynak, /site kullanım ölçümü çerezleri/,
      'bant metni ölçümü anmıyor.');
  });
}

test('iki kopya ayrışmamış', () => {
  assert.equal(oku(KOPYALAR[0]), oku(KOPYALAR[1]),
    'cerez.js kopyaları farklı; üretimde landing kopyası servis ediliyor, panel ise Express kopyasını referans alıyor.');
});

test('⚠️⚠️ yasal metinler "rıza öncesi istek gitmez" DİYOR (basic kip)', () => {
  /* ⚠️⚠️ EN KRİTİK NÖBETÇİ VE 09-19'DA TERSİNE ÇEVRİLDİ. 08-15 ile 09-19
     arasında kod advanced kipteydi ve bu test tam tersini kolluyordu: üç metin
     de "rıza öncesi istek gitmez" DEMEMELİYDİ, çünkü o cümle o gün yalandı.
     Kip basic'e döndü, cümleler geri geldi, nöbetçi de yönünü değiştirdi.
     Kipi bir daha oynatan, üç metni de oynatmak zorunda; oynatmazsa burası
     kırmızıya döner ve sebebini söyler. */
  const iddialar = [
    ['landing/src/app/cerezler/page.tsx', /hiçbir istek gönderilmez/],
    ['landing/src/app/gizlilik/page.tsx', /hiçbir istek gönderilmez/],
    ['landing/src/app/kvkk/page.tsx', /hiçbir istek gönderilmez/],
  ];
  for (const [sayfa, desen] of iddialar) {
    assert.match(oku(sayfa).replace(/\s+/g, ' '), desen,
      `${sayfa} rıza öncesi hiçbir istek gitmediğini söylemiyor; kod bunu yapıyor, `
      + 'metin söylemezse bilgilendirme eksik kalır.');
  }
  /* Ve advanced kipin kalıntıları TEMİZLENMİŞ olmalı. */
  for (const sayfa of [
    'landing/src/app/cerezler/page.tsx',
    'landing/src/app/gizlilik/page.tsx',
    'landing/src/app/kvkk/page.tsx',
  ]) {
    const govde = oku(sayfa).replace(/\{\/\*[\s\S]*?\*\/\}/g, ' ');
    assert.ok(!/her hâlükârda yüklenir/.test(govde),
      `${sayfa} hâlâ "etiket her hâlükârda yüklenir" diyor; advanced kip kalıntısı.`);
    assert.ok(!/rızadan bağımsız/.test(govde),
      `${sayfa} hâlâ "rızadan bağımsız" diyor; kod artık öyle çalışmıyor.`);
  }
});

test('yasal metinler GA4ü anlatıyor', () => {
  const cerezler = oku('landing/src/app/cerezler/page.tsx');
  /* ⚠️ BU CÜMLE TERSİNE DÖNDÜ: metin eskiden "analitik amaçlı üçüncü taraf
     çerezi (örneğin Google Analytics) kullanılmamaktadır" diyordu. GA4
     kurulduğu gün o cümle yalan oldu. */
  assert.ok(!/analitik<\/V> amaçlı üçüncü taraf çerezi[\s\S]{0,80}kullanılmamaktadır/.test(cerezler),
    'çerez metni hâlâ "analitik çerez kullanılmıyor" diyor; GA4 yüklüyken bu yalan.');
  assert.ok(cerezler.includes(OLCUM_KIMLIGI), 'çerez metni ölçüm kimliğini yazmıyor.');
  assert.ok(cerezler.includes('"_ga"'), 'çerez tablosunda _ga satırı yok.');

  for (const sayfa of ['landing/src/app/gizlilik/page.tsx', 'landing/src/app/kvkk/page.tsx']) {
    assert.ok(oku(sayfa).includes('Google Analytics 4'),
      `${sayfa} GA4ü anmıyor; üç yasal metin aynı olguyu anlatmak zorunda.`);
  }
});

test('⚠️⚠️ `url_passthrough` KAPALI: ziyaretçi kimliği ADRESE yazılmıyor', () => {
  /* 08-20'de gerçek Chrome'da ölçüldü. Açıkken, çerez yazılamayan her durumda
     tam sayfa gezinmeleri şuna dönüşüyordu:
       /sss?_gl=1*hs7mvf*_up*MQ..*_ga*MTc0MDE3NDY5Ny4xNzg3MjE4ODQ4*_ga_…
     `_ga` çözüldüğünde ziyaretçi kimliği, `_ga_<ID>` ise oturum durumu.
     Üç rıza durumu denendi: bant duruyorken VAR, "reddet"te VAR, "kabul"de YOK
     — yani parametre tam olarak çerezi REDDEDEN kullanıcıda çıkıyordu.
     ⚠️ Adres bu depoda bilinen bir sızıntı yüzeyi: gtag sayfanın TAM adresini
        `page_location` olarak gönderiyor, ters vekil erişim kaydı istek satırını
        ham yazıyor, geçmiş ve `Referer` de taşıyor (gerekçe
        `services/payments/tesekkurJetonu.js` başlığında ölçülmüş). */
  for (const yol of ['public/cerez.js', 'landing/public/cerez.js']) {
    const kaynak = readFileSync(new URL(`../${yol}`, import.meta.url), 'utf8');
    const kod = kaynak.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    assert.ok(!/url_passthrough/.test(kod), `${yol}: kimlik adrese taşınıyor`);
    /* Bir üst satır DURMALI: o kısıtlıyor, bu taşıyordu. İkisi karıştırılmasın. */
    assert.match(kod, /gtag\('set', 'ads_data_redaction', true\)/, `${yol}: reklam kimliği kısıtlaması düşmüş`);
  }
});
