import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyzeAccessibility } from '../services/seo/erisilebilirlik.js';
import { analyzeStructuredDataDetail } from '../services/seo/yapisalVeriDetayi.js';

/**
 * DENETİM DETAYI: erişilebilirlik + yapısal veri envanteri.
 *
 * ⚠️⚠️ NEDEN VAR (2026-09-10, kullanıcı "çok daha detaylı olmalı"). Denetimde
 *    erişilebilirlik HİÇ yoktu; yapısal veri ise tek bir sayıya indiriliyordu
 *    ("57") ve müşteri "neden 57" diye sorduğunda cevap yoktu.
 *
 * ⚠️⚠️ İKİ İDDİA SINIFI BURADA: (a) gerçek kusur yakalanıyor mu, (b) MEŞRU
 *    kalıp kusur SAYILMIYOR mu. İkincisi olmadan araç güvenilmez olur.
 */

const TEMIZ_A11Y = `<html lang="tr"><body>
  <h1>Başlık</h1><h2>Alt</h2><h3>Daha alt</h3>
  <a href="/fiyat">Fiyatlandırmayı gör</a>
  <a href="/x"><img src="a.png" alt="Okami logosu"></a>
  <iframe title="Konum haritası" src="m.html"></iframe>
  <table><tr><th>Ay</th></tr><tr><td>Oca</td></tr></table>
  <div aria-hidden="true">süs</div>
  <button tabindex="0">Tamam</button>
</body></html>`;

describe('erişilebilirlik: meşru kalıplar kusur sayılmıyor', () => {
  test('temiz sayfada SIFIR bulgu', () => {
    const r = analyzeAccessibility(TEMIZ_A11Y);
    assert.deepEqual(r.sayim, { engel: 0, uyari: 0 }, `uydurma bulgu: ${r.bulgular.map((b) => b.kod)}`);
  });

  test('`role="presentation"` tablo başlıksız sayılmıyor', () => {
    const r = analyzeAccessibility('<html><body><table role="presentation"><tr><td>x</td></tr></table></body></html>');
    assert.ok(!r.bulgular.some((b) => b.kod === 'tabloBaslik'));
  });

  test('`aria-label` taşıyan kısa bağlantı anlamsız sayılmıyor', () => {
    const r = analyzeAccessibility('<html><body><a href="/x" aria-label="Fiyat sayfasına git">Devamı</a></body></html>');
    assert.ok(!r.bulgular.some((b) => b.kod === 'anlamsizBaglanti'));
  });

  test('süs amaçlı `aria-hidden` (içinde odak yok) bulgu üretmiyor', () => {
    const r = analyzeAccessibility('<html><body><span aria-hidden="true">·</span></body></html>');
    assert.ok(!r.bulgular.some((b) => b.kod === 'gizliOdak'));
  });
});

describe('erişilebilirlik: gerçek kusurlar', () => {
  test('başlık seviyesi atlaması', () => {
    const r = analyzeAccessibility('<html><body><h1>a</h1><h3>b</h3></body></html>');
    const k = r.bulgular.find((b) => b.kod === 'baslikSirasi');
    assert.ok(k);
    assert.match(k.detay, /h1 → h3/);
  });

  test('yinelenen id ENGEL (etiket yanlış alana bağlanıyor)', () => {
    const r = analyzeAccessibility('<html><body><input id="q"><input id="q"></body></html>');
    const k = r.bulgular.find((b) => b.kod === 'yinelenenId');
    assert.ok(k);
    assert.equal(k.seviye, 'engel');
  });

  test('alt metni olmayan görsel bağlantı ENGEL', () => {
    const r = analyzeAccessibility('<html><body><a href="/x"><img src="a.png"></a></body></html>');
    const k = r.bulgular.find((b) => b.kod === 'gorselBaglanti');
    assert.ok(k);
    assert.equal(k.seviye, 'engel');
  });

  test('aria-hidden içinde odaklanabilir öğe ENGEL (klavye tuzağı)', () => {
    const r = analyzeAccessibility('<html><body><div aria-hidden="true"><a href="/x">git</a></div></body></html>');
    assert.equal(r.bulgular.find((b) => b.kod === 'gizliOdak').seviye, 'engel');
  });

  test('anlamsız bağlantı metni, başlıksız iframe, pozitif tabindex, boş başlık', () => {
    const html = `<html><body><h2></h2><a href="/a">Devamı</a>
      <iframe src="m.html"></iframe><div tabindex="3">x</div></body></html>`;
    const kodlar = analyzeAccessibility(html).bulgular.map((b) => b.kod);
    for (const k of ['bosBaslik', 'anlamsizBaglanti', 'iframeBaslik', 'pozitifTabindex']) {
      assert.ok(kodlar.includes(k), `${k} yakalanmadı (${kodlar})`);
    }
  });

  test('⚠️ ÖLÇÜLEMEYENLER AÇIKÇA BİLDİRİLİYOR', () => {
    /* Renk kontrastı HTML'den ölçülemez; "iyi" demek uydurma olurdu. */
    const r = analyzeAccessibility(TEMIZ_A11Y);
    assert.ok(Array.isArray(r.olculemeyen));
    assert.ok(r.olculemeyen.some((x) => /kontrast/i.test(x)), 'renk kontrastı ölçülemeyen listesinde yok');
  });
});

describe('yapısal veri detayı', () => {
  test('⚠️⚠️ BOZUK JSON-LD ENGEL olarak bildiriliyor', () => {
    /* En değerli bulgu: sayfa normal görünüyor, motor bloğu sessizce atıyor. */
    const r = analyzeStructuredDataDetail('<html><head><script type="application/ld+json">{ bozuk </script></head><body></body></html>');
    const k = r.bulgular.find((b) => b.kod === 'bozukJsonLd');
    assert.ok(k, 'bozuk blok yakalanmadı');
    assert.equal(k.seviye, 'engel');
    assert.equal(r.olculenler.bozukBlok, 1);
    assert.equal(r.bloklar[0].gecerli, false);
    assert.ok(r.bloklar[0].hata, 'ayrıştırma hatası raporlanmıyor');
  });

  test('`@graph` içindeki varlıklar tek tek çıkarılıyor', () => {
    const h = '<html><head><script type="application/ld+json">{"@graph":[{"@type":"WebPage","name":"p"},{"@type":"Organization","name":"O"}]}</script></head><body></body></html>';
    const r = analyzeStructuredDataDetail(h);
    assert.equal(r.olculenler.varlikSayisi, 2);
    assert.deepEqual(r.olculenler.tipler, ['Organization', 'WebPage']);
  });

  test('eksik ÖNERİLEN alanlar varlık başına listeleniyor', () => {
    const h = '<html><head><script type="application/ld+json">{"@type":"Organization","name":"A","url":"https://a.com"}</script></head><body></body></html>';
    const r = analyzeStructuredDataDetail(h);
    const v = r.varliklar[0];
    assert.ok(v.eksikOnerilen.includes('logo'), 'eksik alan hesaplanmıyor');
    assert.ok(!v.eksikOnerilen.includes('name'), 'var olan alan eksik sayıldı');
    assert.ok(r.bulgular.some((b) => b.kod === 'eksikOnerilenAlan'));
  });

  test('aynı tip iki kez ama `@id`ler AYRIYSA çakışma sayılmıyor', () => {
    /* İki ayrı şube meşru; `@id` ayırıyorsa çelişki yok. */
    const h = '<html><head><script type="application/ld+json">[{"@type":"LocalBusiness","@id":"#a","name":"A"},{"@type":"LocalBusiness","@id":"#b","name":"B"}]</script></head><body></body></html>';
    const r = analyzeStructuredDataDetail(h);
    assert.ok(!r.bulgular.some((b) => b.kod === 'yinelenenVarlik'), 'ayrı @id`li varlıklar çakışma sayıldı');
  });

  test('`sameAs` varsa kimlik bulgusu üretilmiyor', () => {
    const h = '<html><head><script type="application/ld+json">{"@type":"Organization","name":"A","sameAs":["https://x.com/a"],"logo":"l","url":"u","contactPoint":{}}</script></head><body></body></html>';
    const r = analyzeStructuredDataDetail(h);
    assert.ok(!r.bulgular.some((b) => b.kod === 'sameAsYok'));
    assert.equal(r.olculenler.sameAsliVarlik, 1);
  });

  test('hiç JSON-LD yoksa uyarı (engel değil)', () => {
    const r = analyzeStructuredDataDetail('<html><body>x</body></html>');
    const k = r.bulgular.find((b) => b.kod === 'jsonLdYok');
    assert.ok(k);
    assert.equal(k.seviye, 'uyari');
  });
});

describe('bağlantı', () => {
  test('denetim ucu iki bloğu da çağırıyor ve yanıta koyuyor', () => {
    const k = readFileSync('controllers/geoController.js', 'utf8');
    assert.match(k, /analyzeAccessibility\(html\)/, 'erişilebilirlik çağrılmıyor');
    assert.match(k, /analyzeStructuredDataDetail\(html\)/, 'yapısal detay çağrılmıyor');
    assert.match(k, /\n\s*erisilebilirlik,\n/, 'erişilebilirlik yanıta konmamış');
    assert.match(k, /\n\s*yapisalDetay,\n/, 'yapısal detay yanıta konmamış');
  });

  test('iki modül de SAF (ağ/DB yok)', () => {
    for (const dosya of ['services/seo/erisilebilirlik.js', 'services/seo/yapisalVeriDetayi.js']) {
      const kaynak = readFileSync(dosya, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      for (const yasak of ['safeGet', 'axios', 'prisma', 'fetch(']) {
        assert.ok(!kaynak.includes(yasak), `${dosya} ağ/DB kullanıyor: ${yasak}`);
      }
    }
  });
});
