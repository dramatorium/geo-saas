/**
 * Alt sayfaların landing ile aynı dili konuşması.
 *
 * Kullanıcı isteği (10-01): "sonra diğer sayfaları da landing uyumlu yap".
 *
 * ⚠️⚠️ EN ÖNEMLİ KURAL BU DOSYADA: `styles/maket/taban.css` içindeki
 *    `h1,h2,h3` kuralları `@layer base` İÇİNDE olmak zorunda. Katmansız CSS,
 *    Tailwind'in `@layer utilities` içindeki yardımcılarını özgüllükten
 *    BAĞIMSIZ olarak yener. Maket katmanı 09-30'da bütün siteye açılınca bu
 *    kural alt sayfaları da vurdu ve ÖLÇÜLDÜ (10-01): `/geo`da bölüm
 *    başlıkları `class="text-h4"` (20px) taşıdığı hâlde 44px'e çıkmıştı,
 *    yani sayfanın h1'i ile aynı punto. Belge hiyerarşisi düzdü ve hiçbir
 *    yerde hata görünmüyordu.
 *    Aynı tuzak `globals.css`te dört kez yaşandı, orada dört ayrı notu var.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(root, p), 'utf8');

test('⚠️⚠️ maket başlık kuralları @layer base İÇİNDE', () => {
  const css = oku('landing/src/styles/maket/taban.css');
  const i = css.indexOf('h1, h2, h3 { font-family');
  assert.ok(i > 0, 'taban başlık kuralı bulunamadı.');

  /* Kuraldan geriye doğru en yakın `@layer base {` ile `}` hangisi? Kural
     katmanın içindeyse açılış kapanıştan sonra gelir. */
  const once = css.slice(0, i);
  const acilis = once.lastIndexOf('@layer base {');
  assert.ok(acilis >= 0, 'taban.css`te hiç @layer base yok: başlık kuralları katmansız.');
  const kapanisSonrasi = once.indexOf('\n}', acilis);
  assert.ok(kapanisSonrasi === -1 || kapanisSonrasi > i,
    'başlık kuralları @layer base bloğunun DIŞINDA: alt sayfalarda `text-h4` gibi ' +
    'yardımcılar yenilir ve bölüm başlıkları h1 ile aynı puntoya çıkar.');
});

test('alt sayfa kabuğu ortak başlık bloğunu kullanıyor', () => {
  const y = oku('landing/src/components/ui/YaziSayfasi.tsx');
  assert.match(y, /className="sayfa-ust"/, 'ortak başlık bloğu kullanılmıyor.');
  assert.match(y, /\{goz && <p className="hero-goz">/,
    'üst etiket yuvası gitmiş: alt sayfalar ana sayfanın eyebrow dilini kaybeder.');

  const yasal = oku('landing/src/components/ui/YasalSayfa.tsx');
  assert.match(yasal, /className="sayfa-ust"/, 'yasal sayfalar ortak başlık bloğunu kullanmıyor.');
});

test('içerik hub sayfalarının üst etiketi VAR ve başlığı tekrar ETMİYOR', () => {
  const sayfalar = [
    'landing/src/app/geo/page.tsx',
    'landing/src/app/seo/page.tsx',
    'landing/src/app/rehber/page.tsx',
    'landing/src/app/danismanlik/page.tsx',
    'landing/src/app/basari-hikayeleri/page.tsx',
    'landing/src/app/degisiklikler/page.tsx',
  ];
  const sade = (s) => s.toLocaleLowerCase('tr').replace(/[^a-zçğıöşü ]/g, '').trim();
  for (const p of sayfalar) {
    const s = oku(p);
    const g = s.match(/goz="([^"]+)"/);
    const b = s.match(/baslik="([^"]+)"/);
    assert.ok(g, `${p} üst etiket taşımıyor.`);
    assert.ok(b, `${p} başlık taşımıyor.`);
    assert.notEqual(sade(g[1]), sade(b[1]),
      `${p} üst etiketi başlığı tekrar ediyor: bir satır boşa gidiyor.`);
  }
});

test('⚠️ GÖVDE METNİ ORTALANMIYOR, yalnız başlık bloğu', () => {
  /* Ortalanmış uzun metin satır başlarını kaybettiriyor. Kural `.sayfa-ust`
     üzerinde; gövde kabına taşınırsa bütün alt sayfaların okuma metni
     ortalanır ve bu hiçbir testte kırmızı yanmaz. */
  const css = oku('landing/src/styles/maket/sayfa.css');
  const ust = css.slice(css.indexOf('.sayfa-ust {'), css.indexOf('.sayfa-ust h1'));
  assert.match(ust, /text-align: center/, 'başlık bloğu ortalı değil.');
  const govde = css.slice(css.indexOf('.sayfa-govde {'), css.indexOf('.sayfa-bos'));
  assert.ok(!/text-align: center/.test(govde),
    'gövde kabı ortalanmış: alt sayfaların okuma metni ortalı çıkar.');
});

test('vaka kartı İKİ SAYFADA da aynı bileşen', () => {
  const kart = oku('landing/src/components/landing/VakaKart.tsx');
  assert.match(kart, /\{m\.kaynak\}/, 'metrik kaynağı karttan kaldırılmış.');
  assert.match(kart, /metrikler\.slice\(0, 3\)/, 'gösterilen metrik sayısı değişmiş.');

  for (const p of [
    'landing/src/components/landing/MaketVaka.tsx',
    'landing/src/app/basari-hikayeleri/page.tsx',
  ]) {
    const s = oku(p);
    assert.match(s, /VakaKart/, `${p} ortak kartı kullanmıyor: iki sayfa yine ayrışır.`);
    assert.ok(!/m\.deger/.test(s), `${p} kartı yeniden yazmış.`);
  }
});
