import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyzeSiteDefects } from '../services/seo/siteKusurlari.js';

/**
 * SİTE KUSUR TESPİTİ.
 *
 * ⚠️⚠️ NEDEN VAR (2026-09-10, kullanıcı: "yazılım insanların websitesini de
 *    incelemeli, kusurları da fark etmeli"). Var olan `onPageAudit` HAZIRLIK
 *    ölçüyor (başlık uzunluğu uygun mu); bu modül ARIZA arıyor (sayfa noindex
 *    mi, karışık içerik var mı, bağlantı ölü mü).
 *
 * ⚠️⚠️ TESTLERİN YARISI YANLIŞ-POZİTİF NÖBETÇİSİ. Bir denetim aracının en
 *    pahalı hatası olmayan bir kusuru bildirmek: müşteri bir kez boşa
 *    uğraşırsa raporun tamamına güvenmiyor. Bu yüzden "temiz sayfada SIFIR
 *    kusur" ve "meşru kalıplar kusur SAYILMIYOR" iddiaları burada.
 */

const TEMIZ = `<html lang="tr"><head><meta charset="utf-8"><title>Başlık</title>
  <meta name="description" content="açıklama"></head><body><h1>Başlık</h1>
  <p>metin</p><a href="/sayfa">bağlantı</a><a href="#bolum">çapa</a>
  <img src="/a.png" alt="a"><label for="q">Ara</label><input id="q" type="text">
  <input type="hidden" name="h"><table><caption>veri</caption><tr><th>a</th></tr></table>
  </body></html>`;

describe('temiz sayfa', () => {
  test('SIFIR kusur (yanlış pozitif yok)', () => {
    const r = analyzeSiteDefects(TEMIZ, { url: 'https://ornek.com' });
    assert.deepEqual(r.sayim, { engel: 0, uyari: 0 }, `kusur uydurdu: ${r.kusurlar.map((k) => k.kod)}`);
  });

  test('gerçek çapa (`#bolum`) ölü bağlantı SAYILMIYOR', () => {
    const r = analyzeSiteDefects('<html><head><meta charset="utf-8"><title>a</title></head><body><a href="#bolum">x</a></body></html>', { url: 'https://ornek.com' });
    assert.ok(!r.kusurlar.some((k) => k.kod === 'oluBaglanti'), 'sayfa içi çapa ölü sayıldı');
  });

  test('gizli/gönder alanları etiketsiz form SAYILMIYOR', () => {
    const r = analyzeSiteDefects('<html><head><meta charset="utf-8"><title>a</title></head><body><form><input type="hidden" name="t"><input type="submit" value="Gönder"></form></body></html>', { url: 'https://ornek.com' });
    assert.ok(!r.kusurlar.some((k) => k.kod === 'etiketsizForm'), 'etiketi olmayan alan gibi sayıldı');
  });

  test('veri tablosu (th + caption) eski işaretleme SAYILMIYOR', () => {
    const r = analyzeSiteDefects(TEMIZ, { url: 'https://ornek.com' });
    assert.ok(!r.kusurlar.some((k) => k.kod === 'eskiIsaretleme'), 'meşru tablo eski işaretleme sayıldı');
  });

  test('protokolsüz kaynak (`//`) karışık içerik SAYILMIYOR', () => {
    /* Protokolsüz adres sayfanın protokolünü miras alıyor; tarayıcı
       engellemiyor, yani kusur değil. */
    const r = analyzeSiteDefects('<html><head><meta charset="utf-8"><title>a</title></head><body><img src="//cdn.ornek.com/a.png"></body></html>', { url: 'https://ornek.com' });
    assert.ok(!r.kusurlar.some((k) => k.kod === 'karisikIcerik'));
  });

  test('http SAYFAsında http kaynak karışık içerik DEĞİL', () => {
    /* Karışık içerik yalnız HTTPS sayfada anlamlı. */
    const r = analyzeSiteDefects('<html><head><meta charset="utf-8"><title>a</title></head><body><img src="http://x.com/a.png"></body></html>', { url: 'http://ornek.com' });
    assert.ok(!r.kusurlar.some((k) => k.kod === 'karisikIcerik'));
  });
});

describe('gerçek kusurlar', () => {
  test('noindex ENGEL seviyesinde ve listenin başında', () => {
    const r = analyzeSiteDefects('<html><head><meta charset="utf-8"><title>a</title><meta name="robots" content="noindex,follow"></head><body>x</body></html>', { url: 'https://ornek.com' });
    const k = r.kusurlar.find((x) => x.kod === 'noindex');
    assert.ok(k, 'noindex görülmedi');
    assert.equal(k.seviye, 'engel');
    assert.equal(r.kusurlar[0].seviye, 'engel', 'engeller başa alınmamış');
  });

  test('`noarchive`/`nosnippet` kusur DEĞİL (meşru tercih)', () => {
    const r = analyzeSiteDefects('<html><head><meta charset="utf-8"><title>a</title><meta name="robots" content="noarchive,nosnippet"></head><body>x</body></html>', { url: 'https://ornek.com' });
    assert.ok(!r.kusurlar.some((k) => k.kod === 'noindex'), 'meşru robots tercihi noindex sayıldı');
  });

  test('karışık içerik ENGEL (tarayıcı kaynağı gerçekten engelliyor)', () => {
    const r = analyzeSiteDefects('<html><head><meta charset="utf-8"><title>a</title></head><body><script src="http://x.com/a.js"></script></body></html>', { url: 'https://ornek.com' });
    const k = r.kusurlar.find((x) => x.kod === 'karisikIcerik');
    assert.ok(k);
    assert.equal(k.seviye, 'engel');
  });

  test('charset yoksa uyarı (engel DEĞİL: sunucu başlığı da bildirebilir)', () => {
    const r = analyzeSiteDefects('<html><head><title>a</title></head><body>şğıİ</body></html>', { url: 'https://ornek.com' });
    const k = r.kusurlar.find((x) => x.kod === 'charset');
    assert.ok(k);
    assert.equal(k.seviye, 'uyari');
  });

  test('ölü bağlantı, çifte etiket, eski işaretleme, Flash, etiketsiz form', () => {
    const bozuk = `<html><head><title>a</title><title>b</title>
      <meta name="description" content="1"><meta name="description" content="2"></head>
      <body><font>x</font><center>y</center><table bgcolor="#fff"><tr><td width="10">z</td></tr></table>
      <a href="#">bos</a><a href="javascript:void(0)">js</a>
      <embed src="a.swf"><input type="text" name="q"></body></html>`;
    const r = analyzeSiteDefects(bozuk, { url: 'https://ornek.com' });
    const kodlar = r.kusurlar.map((k) => k.kod);
    for (const beklenen of ['oluBaglanti', 'cifteEtiket', 'eskiIsaretleme', 'flash', 'etiketsizForm']) {
      assert.ok(kodlar.includes(beklenen), `${beklenen} yakalanmadı (bulunan: ${kodlar})`);
    }
    assert.ok(r.sayim.uyari >= 5);
  });

  test('her kusur DÜZELTME cümlesi taşıyor', () => {
    /* Ne yapacağını söylemeyen bulgu müşteriye iş değil kaygı veriyor. */
    const bozuk = '<html><head><title>a</title><meta name="robots" content="noindex"></head><body><a href="#">x</a><font>y</font></body></html>';
    const r = analyzeSiteDefects(bozuk, { url: 'https://ornek.com' });
    for (const k of r.kusurlar) {
      assert.ok(k.duzeltme && k.duzeltme.length > 10, `${k.kod} için düzeltme yok`);
    }
  });
});

describe('boş girdi ve bağlantı', () => {
  test('HTML boşsa `applicable:false`, uydurma kusur yok', () => {
    const r = analyzeSiteDefects('', { url: 'https://ornek.com' });
    assert.equal(r.applicable, false);
    assert.deepEqual(r.kusurlar, []);
  });

  test('denetim ucu kusur bloğunu GERÇEKTEN çağırıyor', () => {
    /* Bu depoda tekrar eden hata sınıfı: modül var, çağrılmıyor. */
    const k = readFileSync('controllers/geoController.js', 'utf8');
    assert.match(k, /analyzeSiteDefects\(html, \{ url: websiteUrl \}\)/, 'kusur denetimi çağrılmıyor');
    assert.match(k, /\n\s*kusurlar,\n/, 'kusur bloğu yanıta konmamış');
  });

  test('ağ gerektiren kusurlar BURAYA GİRMEMİŞ (ikinci crawl yok)', () => {
    /* Kırık link / redirect zinciri `technicalCrawl.js`in işi; bu modül saf
       kalmalı, yoksa aynı işi yapan ikinci bir tarayıcı doğar. */
    const kaynak = readFileSync('services/seo/siteKusurlari.js', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const yasak of ['safeGet', 'fetch(', 'axios', 'prisma']) {
      assert.ok(!kaynak.includes(yasak), `kusur modülü ağ/DB kullanıyor: ${yasak}`);
    }
  });
});
