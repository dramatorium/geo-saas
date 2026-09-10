import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyzeTeknikSaglik, HTML_BAYT_UYARI, ENGELLEYICI_ESIK } from '../services/seo/teknikSaglik.js';

/**
 * TEKNİK SAĞLIK (genel denetimin aktarım katmanı).
 *
 * ⚠️⚠️ NEDEN VAR (2026-09-10). Genel denetim sayfanın İÇERİĞİNİ ölçüyordu ama
 *    NASIL TESLİM EDİLDİĞİNİ hiç görmüyordu; `fetchHtml` başlıkları, durumu ve
 *    son adresi ATIYORDU. Bu modül o bilgiyi kullanıyor, ek ağ isteği yok.
 *
 * ⚠️⚠️ EN KRİTİK İDDİA: BAŞLIK OKUNAMADIYSA KONUŞULMUYOR. `headers: null`
 *    geldiğinde "sıkıştırma yok", "HSTS yok" demek, ölçmediğimiz şeyi kusur
 *    ilan etmek olurdu. Bu ayrım düşerse denetim erişilemeyen her sitede
 *    uydurma kusur listeler.
 */

const TEMEL = '<html><head><title>a</title></head><body>' + 'metin '.repeat(200) + '</body></html>';

describe('başlık okunamadıysa', () => {
  test('sıkıştırma / HSTS / charset hakkında HİÇBİR ŞEY söylenmiyor', () => {
    const r = analyzeTeknikSaglik({ html: TEMEL, headers: null, url: 'https://ornek.com', finalUrl: 'https://ornek.com' });
    const kodlar = r.bulgular.map((b) => b.kod);
    for (const yasak of ['sikistirma', 'hsts', 'charsetBaslik', 'nosniff']) {
      assert.ok(!kodlar.includes(yasak), `başlık yokken ${yasak} bulgusu üretildi`);
    }
    assert.equal(r.olculenler.basliklarOkundu, false);
    assert.equal(r.olculenler.hsts, null, 'ölçülemeyen HSTS `false` (yani yok) sayıldı');
  });
});

describe('aktarım', () => {
  test('http sayfa ENGEL', () => {
    const r = analyzeTeknikSaglik({ html: TEMEL, headers: {}, url: 'http://ornek.com', finalUrl: 'http://ornek.com' });
    const k = r.bulgular.find((b) => b.kod === 'https');
    assert.ok(k);
    assert.equal(k.seviye, 'engel');
  });

  test('http istenip https\'e yönlenen site KUSURLU SAYILMIYOR', () => {
    /* Doğru davranış: son adrese bakılıyor, istenen adrese değil. */
    const r = analyzeTeknikSaglik({
      html: TEMEL, headers: { 'strict-transport-security': 'max-age=31536000' },
      url: 'http://ornek.com', finalUrl: 'https://ornek.com',
    });
    assert.ok(!r.bulgular.some((b) => b.kod === 'https'), 'https\'e yönlenen site http sayıldı');
    assert.ok(!r.bulgular.some((b) => b.kod === 'hsts'), 'HSTS varken eksik denildi');
  });

  test('https ama HSTS yoksa UYARI (engel değil)', () => {
    const r = analyzeTeknikSaglik({ html: TEMEL, headers: { 'content-type': 'text/html; charset=utf-8' }, url: 'https://ornek.com', finalUrl: 'https://ornek.com' });
    const k = r.bulgular.find((b) => b.kod === 'hsts');
    assert.ok(k);
    assert.equal(k.seviye, 'uyari');
  });

  test('sıkıştırma varsa bilgi, yoksa uyarı', () => {
    const yok = analyzeTeknikSaglik({ html: TEMEL, headers: { 'content-type': 'text/html' }, url: 'https://o.com', finalUrl: 'https://o.com' });
    assert.equal(yok.bulgular.find((b) => b.kod === 'sikistirma').seviye, 'uyari');
    const var_ = analyzeTeknikSaglik({ html: TEMEL, headers: { 'content-encoding': 'br' }, url: 'https://o.com', finalUrl: 'https://o.com' });
    assert.equal(var_.bulgular.find((b) => b.kod === 'sikistirma').seviye, 'bilgi');
  });

  test('sunucu charset bildiriyorsa uyarı YOK', () => {
    const r = analyzeTeknikSaglik({ html: TEMEL, headers: { 'content-type': 'text/html; charset=utf-8', 'content-encoding': 'gzip' }, url: 'https://o.com', finalUrl: 'https://o.com' });
    assert.ok(!r.bulgular.some((b) => b.kod === 'charsetBaslik'));
  });
});

describe('ağırlık ve engelleyici kaynak', () => {
  test('eşik altındaki HTML için uyarı YOK', () => {
    const r = analyzeTeknikSaglik({ html: TEMEL, headers: null, url: 'https://o.com', finalUrl: 'https://o.com' });
    assert.ok(!r.bulgular.some((b) => b.kod === 'htmlAgirligi'));
    assert.ok(r.olculenler.htmlBayt < HTML_BAYT_UYARI);
  });

  test('eşik üstünde uyarı ve gerçek bayt raporlanıyor', () => {
    const buyuk = '<html><head><title>a</title></head><body>' + 'x'.repeat(HTML_BAYT_UYARI + 1000) + '</body></html>';
    const r = analyzeTeknikSaglik({ html: buyuk, headers: null, url: 'https://o.com', finalUrl: 'https://o.com' });
    const k = r.bulgular.find((b) => b.kod === 'htmlAgirligi');
    assert.ok(k);
    assert.match(k.detay, /KB/);
    assert.ok(r.olculenler.htmlBayt > HTML_BAYT_UYARI);
  });

  test('`defer`/`async`/`module` ve JSON-LD engelleyici SAYILMIYOR', () => {
    const head = [
      '<script src="a.js" defer></script>',
      '<script src="b.js" async></script>',
      '<script src="c.js" type="module"></script>',
      '<script type="application/ld+json">{}</script>',
      '<script src="d.js"></script>',
    ].join('');
    const r = analyzeTeknikSaglik({ html: `<html><head>${head}</head><body>${'m '.repeat(300)}</body></html>`, headers: null, url: 'https://o.com', finalUrl: 'https://o.com' });
    assert.equal(r.olculenler.engelleyiciBetik, 1, 'defer/async/module/JSON-LD engelleyici sayıldı');
    assert.ok(!r.bulgular.some((b) => b.kod === 'engelleyiciBetik'), 'eşik altında uyarı üretildi');
  });

  test('eşik üstü engelleyici betik uyarı üretiyor', () => {
    const head = Array.from({ length: ENGELLEYICI_ESIK + 1 }, (_, i) => `<script src="s${i}.js"></script>`).join('');
    const r = analyzeTeknikSaglik({ html: `<html><head>${head}</head><body>${'m '.repeat(300)}</body></html>`, headers: null, url: 'https://o.com', finalUrl: 'https://o.com' });
    assert.ok(r.bulgular.some((b) => b.kod === 'engelleyiciBetik'));
  });
});

describe('JavaScript bağımlılığı SEZGİSİ', () => {
  test('metni az + betiği çok olan sayfada uyarı', () => {
    const html = '<html><head></head><body><div id="app"></div>' + '<script src="x.js"></script>'.repeat(6) + '</body></html>';
    const r = analyzeTeknikSaglik({ html, headers: null, url: 'https://o.com', finalUrl: 'https://o.com' });
    const k = r.bulgular.find((b) => b.kod === 'jsBagimli');
    assert.ok(k, 'SPA kalıbı yakalanmadı');
    /* ⚠️ Metin SEZGİ olduğunu söylemek zorunda: kesin cevap render gerektirir. */
    assert.match(k.baslik + k.detay, /olabilir|çoğu/i);
  });

  test('⚠️ KISA AMA GERÇEK sayfa uydurma uyarı ALMIYOR', () => {
    /* Tek başına "az metin" yeterli değil: meşru olarak kısa sayfalar var.
       İki koşul birlikte aranıyor (az metin VE çok betik). */
    const html = '<html><head></head><body><h1>Teşekkürler</h1><p>Mesajınız alındı.</p><script src="a.js"></script></body></html>';
    const r = analyzeTeknikSaglik({ html, headers: null, url: 'https://o.com', finalUrl: 'https://o.com' });
    assert.ok(!r.bulgular.some((b) => b.kod === 'jsBagimli'), 'kısa ama gerçek sayfaya JS uyarısı verildi');
  });
});

describe('bağlantı', () => {
  test('fetchHtml başlıkları/son adresi GERÇEKTEN döndürüyor', () => {
    const k = readFileSync('controllers/geoController.js', 'utf8');
    assert.match(k, /headers: response\?\.headers \|\| null/, 'başlıklar dönmüyor');
    assert.match(k, /responseUrl/, 'son adres okunmuyor');
    assert.match(k, /headers: null,/, 'hata dalında başlık `null` dönmüyor: uydurma kusur riski');
  });

  test('denetim ucu teknik bloğu çağırıyor ve yanıta koyuyor', () => {
    const k = readFileSync('controllers/geoController.js', 'utf8');
    assert.match(k, /analyzeTeknikSaglik\(\{ html, headers: yanitBasliklari/, 'teknik sağlık çağrılmıyor');
    assert.match(k, /\n\s*teknik,\n/, 'teknik bloğu yanıta konmamış');
  });
});
