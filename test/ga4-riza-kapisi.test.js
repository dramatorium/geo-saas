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

  test(`${dosya}: etiket her sayfada, ama TEK yükleyici`, () => {
    const kaynak = oku(dosya);
    const yukleyiciSayisi = (kaynak.match(/googletagmanager\.com\/gtag\/js/g) || []).length;
    assert.equal(yukleyiciSayisi, 1,
      'birden fazla gtag.js yükleyicisi var; Google "sayfa başına tek Google etiketi" diyor.');
    assert.ok(!/<script[^>]*googletagmanager/i.test(kaynak),
      'ham Google bloğu yapıştırılmış: yükleyici iki kez eklenir ve consent sırası bozulur.');

    /* ADVANCED KİP: yükleme `basla()` içinden KOŞULSUZ tetikleniyor, yani rıza
       kararından bağımsız. Bu tetik kaldırılırsa GA4 rıza verilene kadar hiç
       veri görmez ve Google etiketi doğrulayamaz.
       ⚠️⚠️ KURALA BAĞLI, ÇAĞRININ ADINA DEĞİL (08-21 düzeltmesi). Eskiden burada
          birebir `etiketiYukle([ADS_KIMLIK, GA_KIMLIK])` dizgisi aranıyordu;
          yükleme ilk boyamadan sonraya alınıp `etiketiSirala()`ya taşınınca bu
          nöbetçi, DAVRANIŞ hiç değişmediği hâlde kırmızıya döndü. Korunan kural
          şu ve yalnız bu: tetik KARAR OKUMADAN ÖNCE ve KOŞULSUZ.
          Zincirin gerçekten yüklemeye vardığı, iki kimliği birlikte götürdüğü ve
          veri kaybetmediği `test/etiket-gecikmesi.test.js`te ÇALIŞTIRILARAK
          doğrulanıyor; burası yalnız koşulsuzluğu kolluyor. */
    const basla = kaynak.slice(kaynak.indexOf('function basla()'));
    const govde = basla.slice(0, basla.indexOf('\n  }'));
    const tetik = govde.search(/etiketi(Sirala|SimdiYukle|Yukle)\s*\(/);
    assert.notEqual(tetik, -1,
      'basla() etiketi hiç tetiklemiyor: Google talimatı "her sayfa" diyor.');
    assert.ok(!/\bif\s*\([^\n]*\)\s*etiketi(Sirala|SimdiYukle|Yukle)\s*\(/.test(govde),
      'tetikleme bir koşula bağlanmış; advanced kipte koşulsuz olmalı.');
    assert.ok(tetik < govde.indexOf('kararOku'),
      'yükleme karar okumaya bağlanmış; koşulsuz olmalı.');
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

test('yasal metinler "rıza öncesi istek gitmez" DEMİYOR (advanced kip)', () => {
  /* ⚠️⚠️ EN KRİTİK NÖBETÇİ. Basic kipte üç metin de "rıza vermezseniz Google'a
     hiçbir istek gitmez" diyordu ve o gün DOĞRUYDU. Advanced kipe geçince o
     cümle yalan oldu; üçü birden düzeltildi. Kipi geri alan biri metinleri de
     geri almazsa bu test kırmızıya döner ve sebebini söyler. */
  const iddialar = [
    ['landing/src/app/cerezler/page.tsx', /hiçbir istek\s*\n?\s*gönderilmez/],
    ['landing/src/app/cerezler/page.tsx', /Google&apos;a hiçbir istek gitmez/],
    ['landing/src/app/gizlilik/page.tsx', /rıza vermezseniz etiket hiç yüklenmez/],
    ['landing/src/app/kvkk/page.tsx', /ne\s*\n?\s*çerez yazılır ne de Google&rsquo;a herhangi bir istek gönderilir/],
  ];
  for (const [sayfa, desen] of iddialar) {
    assert.ok(!desen.test(oku(sayfa)),
      `${sayfa} hâlâ "rıza öncesi istek gitmez" diyor; etiket artık koşulsuz yükleniyor, bu cümle yalan.`);
  }
  /* Ve yerine gerçeği söylüyor olmalı. */
  assert.match(oku('landing/src/app/cerezler/page.tsx'), /her hâlükârda yüklenir/,
    'çerez metni etiketin koşulsuz yüklendiğini söylemiyor.');
  assert.match(oku('landing/src/app/kvkk/page.tsx'), /rızadan bağımsız yüklenir/,
    'KVKK metni etiketin koşulsuz yüklendiğini söylemiyor.');
  assert.match(oku('landing/src/app/gizlilik/page.tsx'), /her hâlükârda yüklenir/,
    'gizlilik metni etiketin koşulsuz yüklendiğini söylemiyor.');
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
