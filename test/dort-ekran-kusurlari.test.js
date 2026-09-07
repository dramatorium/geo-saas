/**
 * KOMUTA / STRATEJİ / DAĞITIM ekranlarında canlı görüntüyle bulunan üç kusur.
 *
 * ⚠️ Üçü de gerçek panelden (kum havuzu, oturum açılmış, tam sayfa kare)
 *    görülerek bulundu; kaynağa bakarak değil. Nöbetçi geri gelmelerini engelliyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const oku = (p) => readFileSync(path.join(process.cwd(), p), 'utf8');
const yorumsuz = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  .replace(/<!--[\s\S]*?-->/g, '');

test('⚠️⚠️ "Sayfa düzeltmeleri" başlığı TEK kez basılıyor', () => {
  /* Sunucu görünümü de panel kartı da aynı başlığı koyuyordu; ekranda üst üste
     iki kez görünüyordu. Görünümün tek tüketicisi o kart ve kart zaten
     başlıklı, o yüzden sunucu tarafı kaldırıldı. */
  const gorunum = yorumsuz(oku('services/coding/degisiklikGorunumu.js'));
  const panel = yorumsuz(oku('panel/08e-dagitim.js'));
  const sunucuda = (gorunum.match(/Sayfa düzeltmeleri/g) || []).length;
  const panelde = (panel.match(/Sayfa düzeltmeleri/g) || []).length;
  assert.equal(sunucuda, 0, 'sunucu görünümü başlığı yine basıyor: ekranda çift görünür');
  assert.equal(panelde, 1, 'kartın kendi başlığı kaybolmuş: kart kardeşlerinden kopar');
});

test('⚠️ müşteriye görünen metinde Türkçe karakter eksiği yok (bağlantı satırı)', () => {
  const panel = yorumsuz(oku('panel/08b-komuta.js'));
  assert.ok(!/Bagli bir site yok/.test(panel), 'Türkçe karaktersiz metin geri gelmiş');
  assert.match(panel, /Bağlı bir site yok/);
});

/**
 * `stratejiCizGraf` gövdesini dilimler.
 *
 * ⚠️⚠️ ESKİ SINIR BOZUKTU VE SESSİZCE BOZUKTU (2026-09-07, mutasyon testiyle
 *    ölçüldü). Üst sınır olarak `function stratejiListeCiz` aranıyordu; ÖYLE
 *    BİR FONKSİYON YOK (gerçek ad `stratejiListeHtml`). `indexOf` -1 dönünce
 *    `slice(bas, -1)` DOSYANIN TAMAMINI alıyor: hedeflenen ~2.100 karakter
 *    yerine 6.153 karakter. Sonuç, iki mutasyonun birden kaçması. Bu depoda
 *    aynı sınıf ("dilim sınırı bulunamadı, nöbetçi hedefini kaybetti") bu
 *    oturumda üç ayrı testte yakalandı; sınır artık AÇIKÇA doğrulanıyor.
 */
function cizimGovdesi() {
  const s = oku('panel/08c-strateji.js');
  const bas = s.indexOf('function stratejiCizGraf');
  const son = s.indexOf('function stratejiListeHtml');
  assert.ok(bas > 0, 'stratejiCizGraf bulunamadı');
  assert.ok(son > bas, 'üst sınır (stratejiListeHtml) bulunamadı: fonksiyon adı değişmiş');
  const govde = s.slice(bas, son);
  assert.ok(govde.length < 4000,
    `çizim gövdesi beklenenden uzun (${govde.length}): dilim sınırı yine kaymış olabilir`);
  return govde;
}

test('⚠️⚠️ boş haritada tuval ve çizgi açıklaması GİZLENİYOR', () => {
  /* 440 piksellik boş tuval ekranın yarısını kaplayan ölü alandı; altındaki
     açıklama ise var olmayan bir haritanın sembollerini anlatıyordu. */
  const ciz = cizimGovdesi();
  /* Sınır DİKKATLE seçildi: `ciz.indexOf('return;')` fonksiyonun EN BAŞINDAKİ
     erken çıkışı (`if (!c || !c.getContext) return;`) yakalıyor ve dilim boş
     dalı hiç kapsamıyordu. Boş dalın sonu, dolu yolun ilk satırı. */
  const bas = ciz.indexOf('if (!dugumler.length)');
  const son = ciz.indexOf("c.style.display = 'block'");
  assert.ok(bas > 0 && son > bas, 'boş dal sınırları bulunamadı');
  const bosDal = ciz.slice(bas, son);
  assert.match(bosDal, /c\.style\.display = 'none'/, 'boş tuval gizlenmiyor');
  assert.match(bosDal, /efsane\.style\.display = 'none'/, 'çizgi açıklaması gizlenmiyor');
  assert.match(bosDal, /gösterilecek bağ yok/, 'yerine açıklayıcı tek cümle konmamış');
});

test('⚠️ harita DOLUYKEN tuval ve açıklama geri geliyor (aşırı gizleme yok)', () => {
  /* ⚠️ İDDİALAR DOLU YOLA KAPSANDI. Eskiden gövdenin TAMAMINDA `strateji-bos')`
     aranıyordu ve o dize BOŞ DALDA da geçiyor (`kap.querySelector`), yani
     temizleme kodu silindiğinde bile test yeşil kalıyordu (ölçüldü). */
  const ciz = cizimGovdesi();
  const bas = ciz.indexOf("c.style.display = 'block'");
  assert.ok(bas > 0, 'dolu yolun başı bulunamadı');
  const doluYol = ciz.slice(bas);
  assert.match(doluYol, /c\.style\.display = 'block'/, 'dolu haritada tuval geri açılmıyor');
  assert.match(doluYol, /efsane\.style\.display = ''/,
    'çizgi açıklaması geri açılmıyor: bir kez gizlendikten sonra bir daha görünmez');
  assert.match(doluYol, /document\.querySelector\('\.strateji-bos'\)/,
    'boş durum notu aranmıyor');
  assert.match(doluYol, /\.remove\(\)/,
    'boş durum notu temizlenmiyor: "gösterilecek bağ yok" dolu haritanın altında kalır');
});

test('⚠️ çizgi açıklaması varsayılan olarak KAPALI başlıyor', () => {
  /* Açık başlayıp sonra gizlenirse, veri gelene kadar bir an görünüyor. */
  const s = oku('panel/08c-strateji.js');
  const kap = s.slice(s.indexOf('id="stratejiEfsane"'), s.indexOf('id="stratejiEfsane"') + 160);
  assert.match(kap, /display:none/, 'açıklama açık başlıyor');
});
