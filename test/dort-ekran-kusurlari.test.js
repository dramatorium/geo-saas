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

test('⚠️⚠️ boş haritada tuval ve çizgi açıklaması GİZLENİYOR', () => {
  /* 440 piksellik boş tuval ekranın yarısını kaplayan ölü alandı; altındaki
     açıklama ise var olmayan bir haritanın sembollerini anlatıyordu. */
  const s = oku('panel/08c-strateji.js');
  const ciz = s.slice(s.indexOf('function stratejiCizGraf'), s.indexOf('function stratejiListeCiz'));
  assert.ok(ciz.length > 0, 'çizim fonksiyonu bulunamadı');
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
  const s = oku('panel/08c-strateji.js');
  const ciz = s.slice(s.indexOf('function stratejiCizGraf'), s.indexOf('function stratejiListeCiz'));
  assert.match(ciz, /c\.style\.display = 'block'/, 'dolu haritada tuval geri açılmıyor');
  assert.match(ciz, /strateji-bos'\)/, 'boş durum notu temizlenmiyor: dolu haritanın altında kalır');
});

test('⚠️ çizgi açıklaması varsayılan olarak KAPALI başlıyor', () => {
  /* Açık başlayıp sonra gizlenirse, veri gelene kadar bir an görünüyor. */
  const s = oku('panel/08c-strateji.js');
  const kap = s.slice(s.indexOf('id="stratejiEfsane"'), s.indexOf('id="stratejiEfsane"') + 160);
  assert.match(kap, /display:none/, 'açıklama açık başlıyor');
});
