/**
 * "GELMEDİ" İLE "YOK" AYNI ŞEYE İNDİRGENMESİN (nöbetçi).
 *
 * ⚠️⚠️ BU DEPONUN TEKRARLAYAN SINIFI. En son 2026-08-20'de blog listesinde
 *    canlıda ölçüldü: uç patlayınca sayfa "yazı yok" diyordu ve Next o boş
 *    çizimi önbelleğe alıyordu. Aynı sınıf panelde iki yerde daha duruyordu ve
 *    ikisinin de `catch` bloğu BOŞTU:
 *
 *    1. Bildirim zili (`loadNotifications`): uç 500/503 verince kırmızı nokta
 *       GİZLENİYOR ve listeye "Yeni bildirim yok." yazılıyordu. Açık uyarısı
 *       OLAN müşteri hiç uyarısı yokmuş gibi görüyordu, ekranda tek bir sebep
 *       satırı bile kalmıyordu.
 *    2. Boost geçmişi (`bindContent` → `#contentBoost`): uç patlayınca "Henüz
 *       boost üretimi yok." yazıyordu, yani üretimleri OLAN müşteriye hiç
 *       üretim yapılmamış gibi gösteriliyordu.
 *
 * ⚠️ Birinci grup DAVRANIŞSAL: gerçek `loadNotifications` gövdesi çıkarılıp
 *    sahte bir DOM ile çalıştırılıyor. İkincisi yapısal, çünkü `bindContent`
 *    onlarca kabı birden dolduruyor ve tamamını taklit etmek testi kırılgan
 *    yapardı; orada bunun yerine hata dalının EMPTY-STATE'TEN ÖNCE geldiği ve
 *    erken döndüğü kilitleniyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { panelKodu, calistir } from './helpers/panelKaynak.js';

const KOD = panelKodu();

/* ───────────────────────── Bildirim zili ───────────────────────── */

/** Gerçek `loadNotifications`ı sahte DOM ile kurar. */
function ziliKur({ yanit, hata }) {
  const dot = { style: { display: 'BASLANGIC' } };
  const bell = { nitelikler: {}, setAttribute(k, v) { this.nitelikler[k] = v; } };
  const bas = { outerHTML: '<div class="dd-h"><b>Bildirimler</b></div>' };
  const dd = {
    innerHTML: '',
    querySelector: (s) => (s === '.dd-h' ? bas : null),
    querySelectorAll: () => [],
  };
  const belge = {
    getElementById: (id) => (id === 'notifDD' ? dd : id === 'bellBtn' ? bell : null),
    querySelector: (s) => (s === '#bellBtn .dot' ? dot : null),
  };
  const fn = calistir('async function loadNotifications()', {
    document: belge,
    api: async () => { if (hata) throw new Error('HTTP 503'); return yanit; },
    esc: (s) => String(s == null ? '' : s),
    dateTR: (d) => String(d),
    toast: () => {},
  });
  return { fn, dd, dot, bell };
}

test('⚠️⚠️ bildirim ucu patlayınca "Yeni bildirim yok." DENMİYOR', async () => {
  const { fn, dd } = ziliKur({ hata: true });
  await fn();
  assert.match(dd.innerHTML, /Bildirimler alınamadı/,
    'arıza ekranda hiç görünmüyor: kullanıcı bir şeyin gelmediğini anlayamıyor.');
  assert.doesNotMatch(dd.innerHTML, /Yeni bildirim yok/,
    'uç arızası "uyarın yok" diye sunuluyor: açık uyarısı olan müşteri hiç uyarısı yokmuş gibi görüyor.');
  assert.match(dd.innerHTML, /Tekrar dene/, 'çıkış yolu yok: kullanıcı ancak F5 ile deneyebiliyor.');
});

test('⚠️ hata dalında zilin kırmızı noktası GİZLENMİYOR', async () => {
  const { fn, dot, bell } = ziliKur({ hata: true });
  await fn();
  assert.equal(dot.style.display, 'BASLANGIC',
    'nokta hata dalında da yazılıyor: "okunmamış yok" demenin sessiz hâli.');
  assert.equal(bell.nitelikler['aria-label'], 'Bildirimler · durum alınamadı',
    'ekran okuyucuya "okunmamış yok" deniyor; sayı bilinmiyorken bu bir iddia.');
});

test('GERÇEKTEN boş liste hâlâ "Yeni bildirim yok." diyor (ters yön)', async () => {
  const { fn, dd, dot, bell } = ziliKur({ yanit: { notifications: [], unread: 0, hasMore: false } });
  await fn();
  assert.match(dd.innerHTML, /Yeni bildirim yok/, 'boş durum cümlesi kaybolmuş.');
  assert.doesNotMatch(dd.innerHTML, /alınamadı/, 'başarılı istekte hata metni basılıyor.');
  assert.equal(dot.style.display, 'none', 'okunmamış yokken nokta hâlâ görünüyor.');
  assert.equal(bell.nitelikler['aria-label'], 'Bildirimler · okunmamış yok');
});

test('okunmamış varken nokta ve sayı doğru (rozet listenin uzunluğundan gelmiyor)', async () => {
  const { fn, dot, bell } = ziliKur({
    yanit: { notifications: [{ title: 'Skor düştü', tone: 'neg' }], unread: 14, hasMore: true },
  });
  await fn();
  assert.equal(dot.style.display, '', 'okunmamış varken nokta gizli.');
  assert.equal(bell.nitelikler['aria-label'], 'Bildirimler · 14 okunmamış',
    'sayaç liste uzunluğundan geliyor; liste en fazla 12 kayıt döndürüyor.');
});

/* ───────────────────────── Boost geçmişi ───────────────────────── */

/** `#contentBoost` bloğu: kabın seçilmesinden bindContent'in sonuna kadar. */
function boostBlogu() {
  const bas = KOD.indexOf("const boostEl = root.querySelector('#contentBoost')");
  assert.notEqual(bas, -1, 'boost geçmişi bloğu bulunamadı');
  return KOD.slice(bas, bas + 2600);
}

test('⚠️⚠️ boost geçmişi ucu patlayınca "Henüz boost üretimi yok." DENMİYOR', () => {
  const blok = boostBlogu();
  assert.ok(!/catch \{\s*\}/.test(blok),
    'catch bloğu yine boş: uç arızası "hiç boost yapılmamış" diye sunuluyor.');
  assert.match(blok, /İyileştirme geçmişi alınamadı/,
    'hata dalında sebep yazılmıyor.');
  const hataAt = blok.indexOf('İyileştirme geçmişi alınamadı');
  /* 09-01 sade dil gecisi: musteri metni 'Henüz iyileştirme üretilmedi' oldu
     (kullanici karari: gorunur jargon kaldirildi). Kollanan davranis AYNI. */
  const bosAt = blok.indexOf('Henüz iyileştirme üretilmedi');
  assert.ok(hataAt !== -1 && bosAt !== -1 && hataAt < bosAt,
    'hata dalı boş-durumdan sonra geliyor; sıralama değişirse boş-durum yine kazanır.');
  assert.match(blok.slice(hataAt, bosAt), /return;/,
    'hata dalı erken dönmüyor: altındaki boş-durum yine de çalışır.');
  assert.match(blok, /Tekrar dene/, 'çıkış yolu yok.');
});

test('⚠️ aynı ucun `#sigVerdict` kardeşi de veri yokluğunu uydurmuyor', () => {
  /* Bu blok BAŞTAN doğruydu ve düzeltmenin referansıydı: hata dalında rozete
     hiç dokunmuyor, "Henüz boost yok" cümlesini yalnız istek BAŞARILI olup boş
     liste döndüğünde yazıyor. Bozulursa referans da kaybolur. */
  const bas = KOD.indexOf("const vEl = byId('sigVerdict')");
  assert.notEqual(bas, -1, 'sigVerdict bloğu bulunamadı');
  const blok = KOD.slice(bas, bas + 700);
  const bosAt = blok.indexOf('Henüz iyileştirme yok');
  const catchAt = blok.indexOf('catch');
  assert.ok(bosAt !== -1 && catchAt !== -1 && bosAt < catchAt,
    '"Henüz iyileştirme yok" catch dalına taşınmış: uç arızası veri yokluğu gibi görünür.');
});
