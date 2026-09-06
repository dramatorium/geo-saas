/**
 * OTONOM ŞERİT: dört ekran üst menüde TEK giriş, geçiş ekran içinden.
 *
 * ⚠️⚠️ BU DOSYANIN EN ÖNEMLİ TESTİ ENJEKSİYON SEÇİCİSİ. Şerit eklenince
 *    Komuta ekranının içinde `data-screen="dagitim"` taşıyan bir BAĞLANTI
 *    doğdu; ekran enjeksiyon kontrolü çıplak `[data-screen="dagitim"]` ile
 *    bakıyordu ve o bağlantıyı EKRAN sanıp Dağıtım, Strateji ve Sohbet
 *    ekranlarını hiç enjekte etmedi. Üçü de "Ekran bulunamadı" verdi.
 *    Canlı panelde görülerek yakalandı; kaynağa bakmakla görünmüyordu.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const oku = (p) => readFileSync(path.join(process.cwd(), p), 'utf8');
const GENEL = oku('panel/05-genel-bakis.js');
const DORTLU = ['komuta', 'strateji', 'dagitim', 'sohbet'];

test('⚠️⚠️ ekran ENJEKSİYON kontrolü `.screen[data-screen=...]` kullanıyor', () => {
  for (const ad of DORTLU) {
    assert.match(GENEL, new RegExp(`_kscr\\.querySelector\\('\\.screen\\[data-screen="${ad}"\\]'\\)`),
      `${ad} kontrolü çıplak seçici kullanıyor: şeritteki bağlantıyı ekran sanıp enjeksiyonu atlar`);
  }
  assert.ok(!/_kscr\.querySelector\('\[data-screen=/.test(GENEL),
    'çıplak seçici geri gelmiş');
});

test('⚠️ üst menüde dörtlüden YALNIZ biri var', () => {
  const nav = GENEL.slice(GENEL.indexOf('<nav class="nav">'), GENEL.indexOf('</nav>'));
  const bulunan = DORTLU.filter((ad) => nav.includes(`data-screen="${ad}"`));
  assert.deepEqual(bulunan, ['komuta'],
    `menüde ${bulunan.length} giriş var; dördü tek girişte toplanmalıydı`);
});

test('⚠️ çekmece ve alt çubuk da tek girişe indi', () => {
  /* YORUMLAR ELENİYOR: enjeksiyon seçicisini anlatan açıklama yorumumun içinde
     `data-screen="dagitim"` geçiyor ve sayım onu da sayıp ürün doğruyken
     kırmızı verdi. Bu depoda tekrar eden test zayıflığı. */
  const kodsuz = GENEL.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  for (const ad of ['strateji', 'dagitim', 'sohbet']) {
    const n = (kodsuz.match(new RegExp(`data-screen="${ad}"`, 'g')) || []).length;
    assert.equal(n, 1, `${ad} gezinmede hâlâ görünüyor (yalnız enjeksiyon kontrolü kalmalı)`);
  }
});

test('⚠️⚠️ alt ekranda üst menüde EBEVEYN aktif kalıyor', () => {
  /* Eşleme olmazsa Strateji'deyken hiçbir sekme yanmaz ve şerit "neredesin"
     sorusunu cevapsız bırakır. */
  assert.match(GENEL, /const ustEkran = \{ strateji: 'komuta', dagitim: 'komuta', sohbet: 'komuta' \}/);
  assert.match(GENEL, /const navKey = ustEkran\[key\] \|\| key/);
  const aktifSayaci = (GENEL.match(/data-screen'\)===navKey/g) || []).length;
  assert.equal(aktifSayaci, 3, 'üç gezinme yüzeyinin (menü, çekmece, alt çubuk) üçü de eşlemeyi kullanmalı');
});

test('⚠️ DÖRT ekranın dördünde de şerit var', () => {
  const dosya = {
    komuta: 'panel/08b-komuta.js', strateji: 'panel/08c-strateji.js',
    dagitim: 'panel/08e-dagitim.js', sohbet: 'panel/08g-sohbet.js',
  };
  for (const [ad, p] of Object.entries(dosya)) {
    assert.match(oku(p), new RegExp(`otonomSeridi\\('${ad}'\\)`),
      `${ad} ekranında şerit yok: o ekrana girildiğinde diğer üçüne geçiş kalmıyor`);
  }
});

test('şerit dört bölümü de listeliyor ve aktif olanı işaretliyor', () => {
  /* Şerit ÇEKİRDEKTE (panel/00-cekirdek.js), Komuta ekranında değil: dört
     ekranın ortak bileşeni bir kardeş ekranın dosyasında yaşarsa bağımlılık
     yönü ters olur (08c, 08b'ye bağlanır). */
  const k = oku('panel/00-cekirdek.js');
  const bas = k.indexOf('function otonomSeridi');
  const fn = k.slice(bas, k.indexOf('\nfunction ', bas + 10));
  for (const ad of DORTLU) assert.ok(fn.includes(`'${ad}'`), `şeritte ${ad} yok`);
  assert.match(fn, /seciliMi \? ' active' : ''/, 'aktif bölüm işaretlenmiyor');
  assert.match(fn, /aria-current="page"/, 'ekran okuyucuya aktif bölüm söylenmiyor');
});

test('⚠️ şerit için YENİ tıklama dinleyicisi kurulmuyor (var olan delege yeter)', () => {
  const k = oku('panel/00-cekirdek.js');
  const bas = k.indexOf('function otonomSeridi');
  const fn = k.slice(bas, k.indexOf('\nfunction ', bas + 10));
  assert.ok(!/addEventListener|onclick/.test(fn),
    'ikinci bir dinleyici aynı tıklamayı iki kez işletir');
  assert.match(fn, /data-screen="/, 'delege dinleyicinin okuduğu öznitelik yok');
});


test('⚠️ şerit ÇEKİRDEKTE tanımlı, kardeş bir ekranın dosyasında değil', () => {
  /* Dört ekran da onu çağırıyor; Komuta dosyasında kalsaydı 08c/08e/08g
     kardeşlerine bağımlı olurdu ve yalıtılmış testlerde her seferinde
     sahtelemek gerekirdi. */
  assert.match(oku('panel/00-cekirdek.js'), /function otonomSeridi\(/);
  assert.ok(!/function otonomSeridi\(/.test(oku('panel/08b-komuta.js')),
    'şerit hâlâ Komuta dosyasında: bağımlılık yönü ters');
});
