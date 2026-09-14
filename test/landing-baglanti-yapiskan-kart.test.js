/**
 * `#baglanti` MOBİL YAPIŞKAN KART YIĞINI.
 *
 * ⚠️⚠️ NEDEN VAR (2026-08-29, kullanıcı isteği: "sadece mobilde burası sticky
 *    card olsun, biri öbürünün üstüne binsin"). Üç madde düz bir listede alt
 *    alta duruyordu; artık her kart kendi yapışma noktasında duruyor ve bir
 *    sonraki üstüne kayıyor.
 *
 * ⚠️ "SADECE MOBİLDE" ŞARTI YAPISAL: kartlar `if (!masaustu)` dalının içinde,
 *    yani masaüstünde HİÇ render edilmiyorlar. Ölçüldü (1440 ve 1024px):
 *    yapışkan kart sayısı 0, bölüm boyu 3240px (masaüstü sahnesi) değişmedi.
 *    (2026-09-13 notu: masaüstü sahnesi o gün 360svh'den 260svh'ye kısaldı,
 *    900px yükseklikte bugün 2340px; 3240 bu satırın tarihindeki ölçüm.)
 *    ⚠️ Bu ayrımı `lg:` sınıfıyla kurmak YANLIŞ olurdu: CSS `lg:` kuralları
 *       JS'in ne render ettiğinden BAĞIMSIZ uygulanır ve bu depoda tam o tuzak
 *       bir kez ölçüldü (mobil DOM'a masaüstü sahne stilleri binmişti).
 *
 * ⚠️⚠️ ZEMİN TAM OPAK OLMAK ZORUNDA. Yarı saydam yapışkan yüzey bu depoda İKİ
 *    KEZ aynı hatayı üretti: altından kayan metin yüzeyin İÇİNDEN okunuyor.
 *    Yapışkan bir yüzey ya tamamen örter ya hiç örtmez.
 *
 * ⚠️ TASARIM KARARLARI EKRAN GÖRÜNTÜSÜYLE VERİLDİ, kutu ölçümüyle değil.
 *    Kartlar arası pay bir ara `38vh` idi; kutu ölçümü "binen=1" deyip doğru
 *    görünüyordu, kare ise kartlar arasında ~280px'lik boş delik gösterdi.
 *    Listenin altındaki `pb` de öyle: son kartı yapıştırıyordu ama altında koca
 *    bir boşluk bırakıyordu ve son kartın yapışmasına gerek yok (üstüne binen
 *    bir şey zaten yok). İkisi de kaldırıldı.
 *    ÖLÇÜM (390x844, gerçek derleme, son hâl): bölüm 1,21 ekran; kart üstleri
 *    sırayla 65 / 75 / 85'e oturuyor; üç kart birden yığılı ölçülen kare var;
 *    boş ekran 0px; yatay taşma 0px.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const KAYNAK = readFileSync(
  new URL('../landing/src/components/sections/Capabilities.tsx', import.meta.url),
  'utf8',
);

/** Yorumları atar: iddialar yalnız GERÇEK kod üzerinde kurulsun. */
function kaynak(metin) {
  return metin.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
}

/** Mobil dal: `if (!masaustu) { return (...) }` bloğunun gövdesi. */
function mobilDal(metin) {
  const bas = metin.indexOf('if (!masaustu) {');
  assert.notEqual(bas, -1, 'mobil dal (`if (!masaustu)`) bulunamadı');
  const son = metin.indexOf('\n  }', bas);
  assert.notEqual(son, -1, 'mobil dalın kapanışı bulunamadı');
  return metin.slice(bas, son);
}

test('⚠️⚠️ kartlar YAPIŞKAN ve zemini TAM OPAK', () => {
  const dal = mobilDal(kaynak(KAYNAK));

  assert.match(
    dal,
    /className="sticky mb-\d/,
    'kartlar artık yapışkan değil; yığın düz listeye dönmüş',
  );
  assert.match(
    dal,
    /top: `calc\(var\(--nav-h/,
    'yapışma noktası nav yüksekliğini hesaba katmıyor; kart başlığı sabit nav hapının altında kalır',
  );

  /* ⚠️ Zemin: `bg-panel` opak bir token. `bg-panel/80` gibi saydam bir varyant
     ya da `backdrop-blur` yapışkan yüzeyde okunma hatası üretir. */
  assert.match(dal, /bg-panel(?![\w/-])/, 'kart zemini `bg-panel` değil');
  assert.doesNotMatch(
    dal,
    /bg-panel\/\d|bg-\w+\/\d{1,2}\b|backdrop-blur/,
    'yapışkan kartın zemini SAYDAM: altından kayan metin kartın içinden okunur',
  );
});

test('⚠️ her kart bir öncekinden AŞAĞI yapışıyor (yığın tek karta benzemesin)', () => {
  const dal = mobilDal(kaynak(KAYNAK));
  assert.match(
    dal,
    /\$\{i \* \d+\}px/,
    'yapışma noktası kartın sırasına bağlı değil; hepsi aynı noktaya yapışırsa '
    + 'yığın tek bir karta benzer ve kaç kart olduğu görünmez',
  );
});

test('⚠️⚠️ yığın YALNIZ mobil dalda; masaüstü dalında yapışkan kart YOK', () => {
  const kod = kaynak(KAYNAK);
  const dal = mobilDal(kod);
  const masaustuDal = kod.slice(kod.indexOf('\n  }', kod.indexOf('if (!masaustu) {')));

  assert.match(dal, /sticky mb-/, 'mobil dalda yapışkan kart yok');
  assert.doesNotMatch(
    masaustuDal,
    /className="sticky mb-/,
    'masaüstü dalına da yapışkan kart sızmış; istek "sadece mobilde" idi',
  );

  /* ⚠️ `lg:` ile kurulmuş bir ayrım kabul edilmiyor: CSS `lg:` kuralları JS'in
     ne render ettiğinden bağımsız uygulanır ve bu depoda o tuzak ölçülmüştü. */
  assert.doesNotMatch(
    dal,
    /lg:sticky|lg:static/,
    'ayrım `lg:` sınıfıyla kurulmuş; CSS bu kuralı JS dalından bağımsız uygular',
  );
});

test('⚠️ kartlar arasında EKRAN BOYUTUNDA pay yok (boş delik açardı)', () => {
  /* ⚠️ Bir ara `mb-[38vh]` denendi ve ekran görüntüsü kartlar arasında ~280px
     boş delik gösterdi; listenin altındaki `pb-[30vh]` de kartların altında
     koca bir boşluk bırakıyordu. "Yapışkan sahne + uzun kap" bu depoda ölçülmüş
     bir kusur sınıfı. */
  const dal = mobilDal(kaynak(KAYNAK));
  assert.doesNotMatch(
    dal,
    /className="sticky mb-\[\d+vh\]/,
    'kartlar arası pay ekran yüzdesine bağlanmış: aralarında boş delik açılır',
  );
  assert.doesNotMatch(
    dal,
    /<ul className="[^"]*pb-\[\d+vh\]/,
    'listenin altına ekran boyutunda pay konmuş: kartların altında boş alan kalır',
  );
});
