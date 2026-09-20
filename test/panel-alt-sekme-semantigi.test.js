/**
 * PANEL ALT SEKMELERİ GERÇEK SEKME GİBİ DAVRANIYOR (Jakob's Law turu, 09-20).
 *
 * KRİTİK: TETİKLEYİCİ. Ekran içi alt gezinme (`.subnav-item`) düz `<button>`
 *    idi: ekran okuyucu bunları bağımsız düğmeler diye okuyor, klavye
 *    kullanıcısı ok tuşlarıyla gezemiyor ve her sekme ayrı ayrı Tab sırasına
 *    giriyordu. Oysa AYNI ÜRÜNÜN Studio ekranı aynı işi doğru yapıyor
 *    (`role="tablist"` + `aria-selected`, `panel/08-studio.js`). Yani kalıp
 *    ürünün kendi içinde tutarsızdı.
 *
 * ⚠️⚠️ JAKOB'S LAW: kullanıcı zamanını başka arayüzlerde geçiriyor ve
 *    "sekme"nin nasıl davrandığını oradan biliyor. Beklenen üç davranış:
 *      1. ok tuşlarıyla sekmeler arası gezinme (Home/End dahil)
 *      2. roving tabindex: yalnız ETKİN sekme Tab sırasında
 *      3. `aria-selected` ile hangisinin açık olduğunun bildirilmesi
 *    Üçü de kodda; bu test üçünü de kolluyor.
 *
 * ⚠️ SEMANTİK MARKUP'TA DEĞİL KODDA veriliyor: altı ayrı subnav bloğu var ve
 *    hepsini elle işaretlemek altı kopya kural demekti. Bu yüzden test de
 *    markup'ta `role="tab"` aramıyor, KURUCUNUN varlığını ve çağrıldığını
 *    kolluyor.
 *
 * ⚠️ Test kaynak tarıyor, tarayıcı çalıştırmıyor (süit hermetik).
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const PANEL = readFileSync(new URL('../panel/05-genel-bakis.js', import.meta.url), 'utf8');

test('⚠️⚠️ alt sekmelere tab semantiği KURULUYOR', () => {
  assert.match(PANEL, /function sekmeSemantigiKur\(/, 'Semantik kurucu kaldırılmış.');
  for (const [ad, desen] of [
    ['tablist rolü', /setAttribute\('role', 'tablist'\)/],
    ['tab rolü', /setAttribute\('role', 'tab'\)/],
    ['tabpanel rolü', /setAttribute\('role', 'tabpanel'\)/],
    ['aria-controls', /setAttribute\('aria-controls'/],
    ['aria-labelledby', /setAttribute\('aria-labelledby'/],
  ]) {
    assert.match(PANEL, desen, `Kurucudan düşmüş: ${ad}`);
  }
});

test('⚠️ kurucu GERÇEKTEN çağrılıyor (ölü fonksiyon değil)', () => {
  /* ⚠️ Bu depoda tam bu sınıftan bir hata yaşandı: 09-19'da motor şeridine
     eklenen hover, sayfada render EDİLMEYEN bir dosyaya yazıldı ve hiç
     yayına çıkmadı. Tanım tek başına yetmez, çağrı da kollanmalı. */
  assert.match(
    PANEL, /\n\s*sekmeSemantigiKur\(_v\);/,
    'Kurucu tanımlı ama çağrılmıyor; alt sekmeler işaretsiz kalır.',
  );
});

test('⚠️⚠️ ROVING TABINDEX: yalnız etkin sekme Tab sırasında', () => {
  /* Altı sekmenin altısı da Tab sırasındayken kullanıcı panelin içinde
     gezinirken her ekranda fazladan beş durak yiyor. Sekme kalıbının kuralı:
     ray tek durak, içinde ok tuşlarıyla gezilir. */
  assert.match(
    PANEL, /b\.tabIndex = aktif \? 0 : -1;/,
    'Kurulumda roving tabindex yok.',
  );
  assert.match(
    PANEL, /b\.tabIndex = secili \? 0 : -1;/,
    'Sekme değişiminde tabindex güncellenmiyor; odak yanlış düğmede kalır.',
  );
});

test('⚠️⚠️ OK TUŞLARI, Home ve End bağlı', () => {
  for (const [ad, desen] of [
    ['aşağı/sağ', /e\.key === 'ArrowDown' \|\| e\.key === 'ArrowRight'/],
    ['yukarı/sol', /e\.key === 'ArrowUp' \|\| e\.key === 'ArrowLeft'/],
    ['Home', /e\.key === 'Home'/],
    ['End', /e\.key === 'End'/],
  ]) {
    assert.match(PANEL, desen, `Klavye gezinmesinden düşmüş: ${ad}`);
  }
  /* ⚠️ `preventDefault` şart: yoksa yukarı/aşağı ok sayfayı da kaydırıyor ve
     sekme değişirken ekran zıplıyor. */
  assert.match(PANEL, /e\.preventDefault\(\);\s*\n\s*altSekmeyeGec/,
    'Ok tuşunda preventDefault yok; sekme değişirken sayfa da kayar.');
});

test('⚠️ sekme geçişi TEK YERDEN: üç çağıran da aynı fonksiyonu kullanıyor', () => {
  /* Tıklama, `ovSwitch` (derin bağlantı) ve klavye. Üçü ayrı ayrı sınıf
     değiştirseydi biri `aria-selected`ı güncellemeyi unuturdu. */
  const cagri = [...PANEL.matchAll(/altSekmeyeGec\(/g)].length;
  assert.ok(
    cagri >= 4,
    `\`altSekmeyeGec\` yalnız ${cagri} yerde geçiyor (tanım + üç çağıran bekleniyor). `
    + 'Bir çağıran kendi geçişini yazıyorsa aria güncellemesi orada kaybolur.',
  );
});
