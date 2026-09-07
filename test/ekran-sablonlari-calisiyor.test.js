/**
 * DÖRT EKRANIN ŞABLONU GERÇEKTEN ÇALIŞIYOR MU.
 *
 * ⚠️⚠️ NEDEN VAR (2026-09-07, mutasyon testiyle ölçüldü). Bu depoda EN SIK
 *    tekrarlanan arıza sınıfı "kod pakette var ama çalışınca patlıyor" ve dört
 *    kez yaşandı. Son biçimi: şablon dizesi ters tırnaklı (template literal) ve
 *    İÇİNDEKİ YORUMA `${...}` yazılınca tarayıcı onu değişken sanıp
 *    `ReferenceError` fırlatıyor, ekran komple boş kalıyor. `node --check`
 *    bunu GÖREMEZ (sözdizimi geçerli), var olan nöbetçi de yalnız ters tırnak
 *    SAYIYOR.
 *    Ölçüldü: `panel/08e-dagitim.js` ve `panel/08g-sohbet.js` şablon yorumuna
 *    `${body}` eklendiğinde 4843 testin 4843'ü YEŞİL kaldı; aynı mutasyon
 *    `08b`/`08c` üzerinde yakalanıyordu, çünkü o iki ekranın şablonu bir
 *    testte gerçekten koşuyor. Yani koruma ekranların YARISINDA yoktu.
 *
 * ⚠️ Bu dosya iddiayı SAYMIYOR, ÇALIŞTIRIYOR: şablon üretilip HTML'i
 *    inceleniyor. Yeni bir ekran eklendiğinde listeye girmesi gerekiyor ve
 *    aşağıdaki kapsam nöbetçisi girmediğini kırmızıyla söylüyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const EKRANLAR = [
  { ad: 'komuta', dosya: 'panel/08b-komuta.js', fn: 'komutaScreenHtml' },
  { ad: 'strateji', dosya: 'panel/08c-strateji.js', fn: 'stratejiScreenHtml' },
  { ad: 'dagitim', dosya: 'panel/08e-dagitim.js', fn: 'dagitimScreenHtml' },
  { ad: 'sohbet', dosya: 'panel/08g-sohbet.js', fn: 'sohbetScreenHtml' },
];

/** Parçayı yalıtılmış kapsamda koşturur (panel tek küresel kapsamda birleşiyor). */
function parcayiCalistir(dosya) {
  const kaynak = readFileSync(path.join(KOK, dosya), 'utf8');
  const kapsam = {
    document: {
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: () => ({ style: {}, classList: { add() {}, remove() {} }, appendChild() {} }),
      documentElement: {},
      addEventListener() {},
    },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    window: { addEventListener() {} },
    esc: (s) => String(s ?? ''),
    otonomSeridi: () => '<div class="oto-serit"></div>',
    api: async () => ({}),
    toast: () => {},
    setTimeout: () => 0,
    clearTimeout: () => {},
    Math,
    Date,
    JSON,
    console,
  };
  vm.createContext(kapsam);
  vm.runInContext(kaynak, kapsam);
  return kapsam;
}

for (const ekran of EKRANLAR) {
  test(`⚠️⚠️ ${ekran.ad} şablonu ÇALIŞIYOR (yorumdaki \${...} ekranı öldürmüyor)`, () => {
    const kapsam = parcayiCalistir(ekran.dosya);
    const uret = kapsam[ekran.fn];
    assert.equal(typeof uret, 'function', `${ekran.fn} tanımlı değil: parça adı ya da fonksiyon değişmiş`);

    let html;
    try {
      html = uret();
    } catch (err) {
      assert.fail(`${ekran.ad} şablonu çalışırken patladı: ${err.message}\n`
        + 'Ters tırnaklı şablonun İÇİNDEKİ bir yoruma ${...} yazılmış olabilir; '
        + 'tarayıcı onu değişken sanar ve ekran komple boş kalır.');
    }
    assert.equal(typeof html, 'string', `${ekran.ad} şablonu dize döndürmüyor`);
    assert.ok(html.length > 200, `${ekran.ad} şablonu beklenmedik biçimde kısa (${html.length})`);
    assert.ok(html.includes('<'), `${ekran.ad} şablonu HTML üretmiyor`);
    /* Şablonun İÇİNDE işlenmemiş yer tutucu kalmamalı: `${` çıktıya düştüyse
       dize tek tırnakla yazılmış ve enterpolasyon hiç koşmamış demektir. */
    assert.ok(!html.includes('${'), `${ekran.ad} çıktısında işlenmemiş \${...} var`);
  });
}

test('⚠️ dört ekranın DÖRDÜ de bu nöbetçinin kapsamında', () => {
  /* Kapsam açığı sessizce büyümesin: `otonomSeridi` sekme listesi ile bu
     dosyanın listesi aynı kümeyi göstermeli. Liste elle yazılı kalıyor (hangi
     dosyada olduğunu ancak insan bilir) ama SAPMA ölçülüyor. */
  const cekirdek = readFileSync(path.join(KOK, 'panel/00-cekirdek.js'), 'utf8');
  const bas = cekirdek.indexOf('function otonomSeridi');
  assert.ok(bas > 0, 'otonomSeridi bulunamadı: ortak şerit taşınmış olabilir');
  const son = cekirdek.indexOf('\nfunction ', bas + 10);
  assert.ok(son > bas, 'otonomSeridi gövdesinin sonu bulunamadı: dilim sınırı bozuk');
  const govde = cekirdek.slice(bas, son);

  /* Şerit adları `sekmeler` dizisinin ilk sütununda; işaretlemede
     `data-screen` olarak basılıyor (`data-oto` DEĞİL, ilk yazımda öyle
     sanmıştım ve nöbetçi hiçbir sekme bulamadan yeşil kalacaktı). */
  const dizi = govde.slice(govde.indexOf('var sekmeler'), govde.indexOf('return '));
  assert.ok(dizi.length > 100, 'sekme dizisi bulunamadı: şerit yeniden yazılmış olabilir');
  const sekmeler = [...dizi.matchAll(/\['([a-z]+)',/g)].map((m) => m[1]);
  assert.ok(sekmeler.length >= 4,
    `şeritte beklenenden az sekme bulundu (${sekmeler.length}): nöbetçi hedefini kaybetmiş olabilir`);
  const kapsanan = new Set(EKRANLAR.map((e) => e.ad));
  for (const s of new Set(sekmeler)) {
    assert.ok(kapsanan.has(s),
      `"${s}" ekranı şeritte var ama şablon nöbetçisinin listesinde yok: `
      + 'yeni ekran eklendi ve çalışma zamanı kapsamı dışında kaldı.');
  }
});
