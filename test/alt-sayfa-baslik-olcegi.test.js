/* ═══════════ /blog BAŞLIĞI DİĞER ALT SAYFALARLA AYNI KADEMEDE ═══════════
   ⚠️⚠️ ÖLÇÜLMÜŞ KUSUR (2026-10-02 kullanıcı bulgusu): `.blog-ust h1`
      `clamp(40px, 5vw, 66px)` okuyordu, `.sayfa-ust h1` ise `--h-bolum`
      (`clamp(30px, 3.1vw, 44px)`). Yani /blog başlığı 1440px'te 66px,
      /rehber · /geo · /seo · /danismanlik · yasal sayfalar 44px çıkıyordu.
      İki kademeli hiyerarşi KASITLI değildi; ziyaretçi alt sayfalar arasında
      gezerken blog başka bir siteden gelmiş gibi duruyordu.
   ⚠️ NÖBETÇİ NEDEN METİN TARIYOR: başlık ölçeği CSS jetonundan geliyor ve
      tarayıcısız ölçülebilecek tek şey kuralın hangi jetonu okuduğu. Punto
      ölçümü tarayıcı ister; bu nöbetçi "iki yüzey aynı kaynağı okuyor mu"
      sorusunu cevaplıyor ve regresyonu yakalayan şey o. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const blogCss = readFileSync(new URL('../landing/src/styles/maket/blog.css', import.meta.url), 'utf8');
const sayfaCss = readFileSync(new URL('../landing/src/styles/maket/sayfa.css', import.meta.url), 'utf8');

/** `.X h1 { ... }` bloğundan `font-size` değerini çıkarır. */
function basligiOku(css, secici) {
  const i = css.indexOf(`${secici} {`);
  assert.notEqual(i, -1, `${secici} kuralı bulunamadı`);
  const blok = css.slice(i, css.indexOf('}', i));
  const m = blok.match(/font-size:\s*([^;]+);/);
  assert.ok(m, `${secici} içinde font-size yok`);
  return m[1].trim();
}

test('/blog başlığı ile alt sayfa başlığı AYNI jetonu okuyor', () => {
  const blog = basligiOku(blogCss, '.blog-ust h1');
  const sayfa = basligiOku(sayfaCss, '.sayfa-ust h1');
  assert.equal(
    blog, sayfa,
    'ÖLÇÜLMÜŞ KUSUR: /blog başlığı diğer alt sayfalardan büyüktü (66px / 44px). '
    + 'İkisi de `--h-bolum` okumalı; birini değiştiren ötekini de değiştirmeli.',
  );
});

test('blog başlığı kendi `clamp()` basamağını yeniden ÜRETMİYOR', () => {
  const blog = basligiOku(blogCss, '.blog-ust h1');
  assert.ok(
    !blog.includes('clamp('),
    'Başlık ölçeği jetondan değil kendi clamp değerinden geliyor; '
    + 'taban.css merdiveni atlanırsa iki ölçek yine ayrışır.',
  );
});
