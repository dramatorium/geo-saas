/**
 * PANEL SAYFA DENETİMİ: HİÇBİR KONTROL EKRANDAN SESSİZCE DÜŞMESİN.
 *
 * KRİTİK: BU DEPODA EN SIK TEKRARLAYAN SINIF "SUNUCU ÜRETİYOR, PANEL
 *    GÖSTERMİYOR". Kod yorumlarında dokuzuncu örneğe kadar sayılmış. Sayfa
 *    denetimi ekranı tam da bu yüzden var: `/api/audit` altı blok üretiyordu
 *    ve panelde hiçbiri görünmüyordu.
 *
 * ⚠️⚠️ EKRAN KONTROLLERİ ANAHTARLA SEÇİYOR, hepsini basmıyor
 *    (`sdKategorileriKur` içindeki `sdSec` çağrıları). Bu, kategorilere
 *    anlamlı sıra vermek için bilinçli bir seçim; bedeli şu: `onPageAudit`e
 *    yeni bir kontrol eklenir ve hiçbir kategoriye yazılmazsa kontrol
 *    ÜRETİLİR ama EKRANDA GÖRÜNMEZ ve kimse fark etmez.
 *    Bu test o boşluğu kapatıyor.
 *
 * ⚠️ TEST KAYNAK TARIYOR, tarayıcı çalıştırmıyor (süit hermetik). Korunan şey
 *    KAPSAM: üretilen her anahtarın bir kategoride adı geçiyor mu.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const DENETIM = readFileSync(new URL('../services/seo/onPageAudit.js', import.meta.url), 'utf8');
const PANEL = readFileSync(new URL('../panel/06-veri.js', import.meta.url), 'utf8');

/** `add('title', …)` çağrılarından üretilen kontrol anahtarları. */
function uretilenAnahtarlar() {
  return [...new Set([...DENETIM.matchAll(/\badd\('([A-Za-z0-9_]+)'/g)].map((m) => m[1]))];
}

/** `sdKategorileriKur` içindeki `sdSec(checks, [...])` listelerinde geçen anahtarlar. */
function ekrandakiAnahtarlar() {
  const blok = /function sdKategorileriKur\(d\)\{([\s\S]*?)\n\}/.exec(PANEL);
  assert.ok(blok, 'sdKategorileriKur bulunamadı; ekran yeniden yazıldıysa bu testi de gözden geçir.');
  return new Set([...blok[1].matchAll(/'([A-Za-z0-9_]+)'/g)].map((m) => m[1]));
}

test('⚠️⚠️ onPageAudit\'in ÜRETTİĞİ her kontrol bir kategoride yer alıyor', () => {
  const uretilen = uretilenAnahtarlar();
  assert.ok(uretilen.length >= 8, `Beklenenden az kontrol bulundu (${uretilen.length}); tarama deseni bozulmuş olabilir.`);

  const ekranda = ekrandakiAnahtarlar();
  const eksik = uretilen.filter((k) => !ekranda.has(k));
  assert.deepEqual(
    eksik, [],
    'Bu kontroller üretiliyor ama Sayfa Denetimi ekranında hiçbir kategoriye yazılmamış, '
    + 'yani müşteri onları HİÇ görmüyor: ' + eksik.join(', ') + '. '
    + '`sdKategorileriKur` içindeki uygun kategorinin anahtar listesine ekle.',
  );
});

test('kategoriler BLOK TÜRÜNÜ bildiriyor (kontrol / bulgu)', () => {
  /* ⚠️ İki blok türü var ve karıştırılırsa ekran yalan söyler: `onPageAudit`
     her kontrolü durumuyla döndürüyor (uygun olanı da), diğer bloklar YALNIZ
     sorun varsa öğe üretiyor. İkincisinde boş liste "sorun yok" demek; bunu
     "0/0" diye çizmek sorunsuz kategoriyi başarısız gösterirdi (2026-09-20'de
     gerçek veriyle ölçüldü ve düzeltildi). */
  const blok = /function sdKategorileriKur\(d\)\{([\s\S]*?)\n\}/.exec(PANEL)[1];
  const kategoriler = [...blok.matchAll(/\{ id:'([a-z0-9]+)'/g)].map((m) => m[1]);
  assert.ok(kategoriler.length >= 5, 'Kategori sayısı beklenenden az.');
  for (const id of kategoriler) {
    const satir = new RegExp(`\\{ id:'${id}'[^\\n]*`).exec(blok)[0];
    assert.match(
      satir, /tur:'(kontrol|bulgu)'/,
      `"${id}" kategorisinde \`tur\` yok. Tür yazılmadan eklenen kategori, boş `
      + 'listeyi yanlış yorumlar ve sorunsuz bir kategoriyi başarısız gösterir.',
    );
  }
});

test('puan UYDURULMUYOR: başlıktaki sayı onPageAudit skoru', () => {
  /* ⚠️ Altı bloğu harmanlayıp yeni bir "genel puan" türetmek, ölçülmemiş bir
     metriği ölçülmüş gibi göstermek olurdu. Başlıktaki sayı `seo.score`,
     yani ağırlıkları `onPageAudit` içinde belgeli olan skor. */
  assert.match(
    PANEL, /const p = \(typeof seo\.score === 'number'\)/,
    'Sayfa denetimi puanı artık `seo.score`tan okunmuyor. Yeni bir puan '
    + 'türetildiyse ağırlıkları belgele; türetilmediyse bu satırı geri al.',
  );
});

test('ENGELLER puanın ÜSTÜNDE çiziliyor', () => {
  /* ⚠️ Denetimin kendi notu: "robots.txt kapalıyken sayfa içi iyileştirmenin
     karşılığı yok". Engel şeridi skordan SONRA çizilirse kullanıcı önce
     puanı okur ve asıl sorunu kaçırır. */
  const engelAt = PANEL.indexOf("root.querySelector('#sdEngel')");
  const puanAt = PANEL.indexOf("root.querySelector('#sdPuan')");
  assert.ok(engelAt > -1 && puanAt > -1, 'Engel ya da puan bloğu kaldırılmış.');
  assert.ok(
    engelAt < puanAt,
    'Engel şeridi puandan SONRA çiziliyor. Sıra bilinçli: engel varken puanın '
    + 'anlamı yok (aiErisimi ve siteKusurlari notları).',
  );
});
