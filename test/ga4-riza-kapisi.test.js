/**
 * Google Analytics 4, rıza kapısının ARKASINDA olsun ve metinler onu anlatsın.
 *
 * Google'ın arayüzü "etiketi her sayfanın <head>'ine yapıştırın" diyor. O blok
 * BURAYA YAPIŞTIRILMADI, bilerek: `gtag.js`i koşulsuz yüklüyor ve sitenin
 * "basic" kipini (rıza gelene kadar googletagmanager.com'a hiçbir istek yok)
 * sessizce iptal ederdi. Google'ın kendi uyarısı da "sayfa başına birden fazla
 * Google etiketi eklemeyin" diyor; Ads etiketi zaten var, doğru desen tek
 * yükleyici ve ürün başına bir `config`.
 *
 * ⚠️ İKİ KOPYA: `public/cerez.js` (Express) ve `landing/public/cerez.js` (Next).
 *    Üretimde servis edilen LANDING kopyası, ama ikisi ayrışmamalı.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(root, p), 'utf8');
const KOPYALAR = ['public/cerez.js', 'landing/public/cerez.js'];
const OLCUM_KIMLIGI = 'G-CE74RCJY83';

for (const dosya of KOPYALAR) {
  test(`${dosya}: GA4 kimliği tanımlı`, () => {
    assert.ok(oku(dosya).includes(OLCUM_KIMLIGI), 'ölçüm kimliği yok.');
  });

  test(`${dosya}: etiket rızadan ÖNCE yüklenmiyor`, () => {
    const kaynak = oku(dosya);
    /* Yükleyici tek bir yerde ve yalnız `rizayiUygula` içinden çağrılıyor.
       Modül gövdesinde koşulsuz bir `gtag.js` script'i OLMAMALI. */
    const yukleyiciSayisi = (kaynak.match(/googletagmanager\.com\/gtag\/js/g) || []).length;
    assert.equal(yukleyiciSayisi, 1,
      'birden fazla gtag.js yükleyicisi var; Google "sayfa başına tek Google etiketi" diyor.');
    assert.ok(!/<script[^>]*googletagmanager/i.test(kaynak),
      'ham Google bloğu yapıştırılmış: rıza kapısı devre dışı kalır.');
  });

  test(`${dosya}: analytics_storage varsayılanda denied, rızayla granted`, () => {
    const kaynak = oku(dosya);
    const varsayilan = kaynak.slice(kaynak.indexOf("gtag('consent', 'default'"), kaynak.indexOf("gtag('set', 'ads_data_redaction'"));
    assert.match(varsayilan, /analytics_storage:\s*'denied'/,
      'analiz varsayılanda reddedilmiyor.');
    const uygula = kaynak.slice(kaynak.indexOf('function rizayiUygula'), kaynak.indexOf('function reklamIzleriniSil'));
    assert.match(uygula, /analytics_storage:\s*'granted'/,
      'rıza verilince analiz açılmıyor; GA4 yüklenir ama ölçmez.');
    assert.match(uygula, /etiketiYukle\(\[ADS_KIMLIK, GA_KIMLIK\]\)/,
      'rızayla iki ürün birden yapılandırılmıyor.');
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
