/**
 * Üst menü kapsülü: etiketler sarmaz, eylemler ezilmez.
 *
 * 2026-10-01: menüye altıncı bağ ("Demo") eklenince kapsül kırıldı.
 * ÖLÇÜLDÜ (1440px, sayfa KAYDIRILMIŞ hâlde, `Range.getClientRects`):
 *   izgara 174 / 410 / 174 · eylem bloğu 174px'e sıkıştı ama 202px istiyor
 *   "Giriş yap" 2 satır · "Ücretsiz başla" 2 satır, hapın dışına taştı
 * Düzeltmeden sonra: izgara 214 / 390 / 214, iki etiket de 1 satır.
 *
 * ⚠️⚠️ KUSUR YALNIZ KAYDIRILMIŞ DURUMDA GÖRÜNÜYORDU: kapsül orada daralıyor
 *    (`.ustmenu-sarmal.yapisik`). Sayfanın tepesinde her şey yerindeydi, bu
 *    yüzden normal bir bakışta fark edilmiyor.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(root, p), 'utf8');
const css = oku('landing/src/styles/maket/taban.css');
const nav = oku('landing/src/components/landing/MaketNav.tsx');

test('⚠️⚠️ üst menü etiketleri SARMIYOR', () => {
  /* Bir gezinme etiketi sarmak yerine TAŞMALI: taşma görünür bir kusurdur
     ve fark edilir, sarma ise "tasarım böyle" sanılır. */
  assert.match(css, /\.baglar a,\s*\.nav-giris,\s*\.ustmenu \.dugme \{[^}]*white-space:\s*nowrap/,
    'üst menü etiketlerinde `white-space: nowrap` yok: dar sütunda ikiye bölünürler.');
});

test('⚠️⚠️ sağdaki iki eylem KÜÇÜLMÜYOR', () => {
  /* Flex öğeleri varsayılan `flex-shrink: 1`; sütun daralınca ikisi de
     ezilip metinlerini sarıyordu. */
  assert.match(css, /\.ustmenu-eylem > \* \{[^}]*flex:\s*none/,
    '`.ustmenu-eylem > *` için `flex: none` yok: sütun daralınca düğmeler ezilir.');
});

test('⚠️ kaydırılmış kapsülün genişliği TEK YERDE tanımlı', () => {
  /* Önce iki sayı birbiriyle çelişiyordu: sarmal 820'de kesiyordu,
     `.ustmenu` ise 860 diyordu ve ölçülen değer 820 çıkıyordu. Hangisinin
     geçerli olduğu kodda görünmüyordu. */
  const m = css.match(/\.ustmenu-sarmal\.yapisik > \.ic \{ width: min\((\d+)px/);
  assert.ok(m, 'kaydırılmış sarmalın genişliği bulunamadı.');
  assert.ok(Number(m[1]) >= 880,
    `kaydırılmış kapsül ${m[1]}px: ölçülen bütçe 880px (altında sağdaki eylemler sıkışıyor).`);
  assert.match(css, /\.ustmenu-sarmal\.yapisik \.ustmenu \{ width: 100%; \}/,
    '`.ustmenu` kaydırılmış hâlde kendi piksel genişliğini yazıyor: sarmalla çelişir.');
});

test('⚠️⚠️ üst menüdeki bağ sayısı ölçülen bütçeyi aşmıyor', () => {
  /* Bütçe ÖLÇÜLDÜ, tahmin değil: 880px kapsülde bağlar sütunu 390px ve yan
     sütunlar 214px kalıyor; sağdaki eylem bloğu 202px istiyor, yani 12px
     pay var. Altı bağ bu payla sığıyor; YEDİNCİSİ sığmaz.
     Yedinci bir bağ gerekiyorsa seçenekler: bir bağı footer'a bırakmak,
     kapsülü genişletmek ya da bağları hamburgere daha erken almak. Hangisi
     olursa olsun ölçümü tekrarla. */
  const blok = nav.slice(nav.indexOf('id="ustmenu-baglar"'), nav.indexOf('ustmenu-eylem'));
  const bagSayisi = (blok.match(/<a /g) || []).length;
  assert.ok(bagSayisi <= 6,
    `üst menüde ${bagSayisi} bağ var; ölçülen bütçe 6. Kapsül genişliğini yeniden ölçmeden ekleme.`);
});

test('maket ile senkron', () => {
  /* Maket (`~/Desktop/okami-maket/index.html`) bu kuralların kaynağı; iki
     taraf ayrışırsa bir sonraki taşıma eski hâli geri getirir. */
  let maket;
  try { maket = readFileSync('/Users/dragonlord/Desktop/okami-maket/index.html', 'utf8'); }
  catch { return; /* maket bu makinede yoksa test atlanır */ }
  for (const kural of ['white-space: nowrap', '.ustmenu-eylem > * { flex: none; }', 'min(880px']) {
    assert.ok(maket.includes(kural), `maket index.html bu kuralı taşımıyor: ${kural}`);
  }
});
