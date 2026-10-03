/* ═══════════ LANDING: MOBİL TUZAKLARI ═══════════
 *
 * 2026-10-03 kullanıcı bildirimi: "mobildeki uyumsuzlukları gider". Kod
 * taramasında iki sınıf çıktı, ikisi de iOS Safari'ye özgü ve masaüstünde
 * GÖRÜNMEZ:
 *
 *   1. 16px ALTINDAKİ GİRDİ: iOS Safari böyle bir alana dokunulduğunda sayfayı
 *      zorla yakınlaştırıyor ve kullanıcı geri çıkamıyor. İletişim formu 15px,
 *      hero adres alanı jeton üzerinden 15,3px (jeton yalnız 600px altında
 *      16'ya çıkıyordu, yani tablet genişlikleri açıkta kalıyordu).
 *   2. `100vh`: iOS'ta adres çubuğu GİZLİYKEN ki yüksekliktir. Sayfa yeni
 *      açıldığında çubuk görünür ve 100vh ekrandan taşar; yapışık sahnenin
 *      altı kesiliyordu.
 *
 * ⚠️ BU NÖBETÇİ TARAYICIDA ÖLÇMÜYOR. Gerçek doğrulama iOS simülatörü ister
 *    (bu depoda Playwright WebKit dört kez yanılttı). Burada kolladığımız şey
 *    kuralın yerinde durması.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STIL = path.join(KOK, 'landing/src/styles/maket');
const dosyalar = readdirSync(STIL).filter((f) => f.endsWith('.css'));
const oku = (f) => readFileSync(path.join(STIL, f), 'utf8');

/** Bir CSS bloğunun gövdesini döndürür. */
function blok(icerik, secici) {
  const i = icerik.indexOf(secici + ' {');
  assert.notEqual(i, -1, `${secici} kuralı yok`);
  return icerik.slice(i, icerik.indexOf('}', i));
}

test('⚠️⚠️ GİRDİ PUNTOSU 16px ALTINA DÜŞMÜYOR (iOS zorla yakınlaştırma)', () => {
  /* ⚠️ Çözüm `user-scalable=no` DEĞİL: o yakınlaştırmayı herkese kapatır ve
     göremeyen kullanıcıyı dışarıda bırakır. Doğru çözüm puntoyu eşiğe
     çıkarmak. */
  const hedefler = [
    ['iletisim.css', '.iletisim-form textarea'],
    ['hero-cta.css', '.hero-cta-girdi'],
  ];
  for (const [dosya, secici] of hedefler) {
    const govde = blok(oku(dosya), secici);
    const m = govde.match(/font-size:\s*([^;]+);/);
    assert.ok(m, `${dosya} ${secici}: font-size yok`);
    const deger = m[1].trim();
    assert.match(deger, /^1[6-9]px|^[2-9]\d*px/,
      `${dosya} ${secici}: punto ${deger}. 16px altı bir girdiye dokunan iOS kullanıcısında `
      + 'sayfa zorla yakınlaşıyor ve geri çıkış yok.');
  }
});

test('⚠️ hiçbir girdi kuralı JETONLA punto almıyor (jeton kırılıma bağlı)', () => {
  /* `--g2` 600px altında 16px, üstünde 15,3px. Jetona bağlanan bir girdi
     tablet genişliklerinde eşiğin altında kalır; bu tam olarak yaşandı. */
  const govde = blok(oku('hero-cta.css'), '.hero-cta-girdi');
  assert.ok(!/font-size:\s*var\(/.test(govde),
    'girdi puntosu jetondan geliyor: jeton kırılıma bağlı, girdi eşiği değişmez olmalı');
});

test('⚠️⚠️ TAM EKRAN YÜKSEKLİKLERİ `svh` YEDEĞİ taşıyor (iOS adres çubuğu)', () => {
  /* Yapışık sahne, pisti ve örtüsü ÜÇÜ BİRLİKTE: birini çevirip ötekini
     bırakmak turuncu bölümün süresini kaydırır. */
  const soz = oku('soz.css');
  const taban = oku('taban.css');
  assert.match(soz, /height:\s*420vh;\s*height:\s*420svh/, 'pist svh yedeği taşımıyor');
  assert.match(soz, /height:\s*100vh;\s*height:\s*100svh/, 'yapışık sahne svh yedeği taşımıyor');
  assert.match(taban, /margin-top:\s*-100vh;\s*margin-top:\s*-100svh/, 'örtü svh yedeği taşımıyor');
});

test('⚠️ `dvh` KULLANILMIYOR (kaydırmaya bağlı sahnede her karede düzen)', () => {
  for (const f of dosyalar) {
    assert.ok(!/\d+dvh/.test(oku(f)),
      `${f}: dvh adres çubuğu büyüyüp küçülürken yüksekliği değiştirir, kaydırma sahnesinde jank üretir`);
  }
});

test('⚠️ `user-scalable=no` / `maximum-scale` YOK (yakınlaştırma kapatılmamış)', () => {
  const layout = readFileSync(path.join(KOK, 'landing/src/app/layout.tsx'), 'utf8');
  assert.ok(!/user-scalable\s*[=:]\s*(no|0)/.test(layout), 'yakınlaştırma kapatılmış: erişilebilirlik gerilemesi');
  assert.ok(!/maximum-scale\s*[=:]\s*1/.test(layout), 'azami ölçek 1: yakınlaştırma fiilen kapalı');
});
