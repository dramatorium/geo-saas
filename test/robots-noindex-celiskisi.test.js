/**
 * robots.txt ile `noindex` BİRBİRİNİ İPTAL ETMESİN.
 *
 * ⚠️⚠️ ÖLÇÜLEN KUSUR (08-19, Search Console bildirdi: "Blocked by robots.txt").
 *    `/login` ve `/register` hem robots.txt'te `Disallow` idi hem de sayfada
 *    `<meta name="robots" content="noindex, nofollow">` taşıyordu. İki talimat
 *    birbirini iptal ediyor: çekmeyi yasaklayınca Google `noindex` etiketini
 *    HİÇ göremiyor, yani sayfa ne indeksleniyor ne de temiz düşüyor; bağlantılı
 *    bir URL içeriği görülmeden yine de listelenebiliyor.
 *
 *    Doğru bölüşüm:
 *      · herkese açık BAĞLANTI VERİLEN sayfa → robots serbest + sayfada noindex
 *      · hiç bağlantı verilmeyen özel yüzey  → robots Disallow
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROBOTS = readFileSync(path.join(KOK, 'public', 'robots.txt'), 'utf8');

/** robots.txt'teki tüm `Disallow` yolları (yorumlar düşülür). */
function disallowYollari() {
  return ROBOTS.split('\n')
    .filter((l) => !l.trim().startsWith('#'))
    .map((l) => (l.match(/^Disallow:\s*(\S+)/) || [])[1])
    .filter(Boolean);
}

/** Next landing'in kaynağında `href="/x"` olarak geçen iç yollar. */
function landingBaglantilari() {
  const kok = path.join(KOK, 'landing', 'src');
  const bulunan = new Set();
  (function tara(dizin) {
    for (const ad of readdirSync(dizin, { withFileTypes: true })) {
      const tam = path.join(dizin, ad.name);
      if (ad.isDirectory()) { tara(tam); continue; }
      if (!/\.(tsx|ts)$/.test(ad.name)) continue;
      const metin = readFileSync(tam, 'utf8');
      for (const m of metin.matchAll(/href=["'`](\/[a-z0-9-]*)["'`]/gi)) bulunan.add(m[1]);
    }
  })(kok);
  return bulunan;
}

test('⚠️⚠️ landing`in BAĞLANTI VERDİĞİ hiçbir sayfa robots`ta engelli değil', () => {
  /* Engelli ama bağlantılı sayfa = Search Console uyarısı + kirli indeks.
     Bağlantı veriyorsak Google zaten buluyor; doğru araç sayfadaki `noindex`. */
  const engelli = disallowYollari();
  const baglantilar = landingBaglantilari();
  const catisan = [];
  for (const yol of baglantilar) {
    if (yol === '/') continue;
    for (const d of engelli) {
      const tam = d.endsWith('/') ? yol.startsWith(d) : (yol === d || yol.startsWith(`${d}/`));
      if (tam) catisan.push(`${yol} (Disallow: ${d})`);
    }
  }
  assert.deepEqual(
    catisan, [],
    'Landing bu yollara bağlantı veriyor ama robots.txt onları engelliyor:\n  '
    + catisan.join('\n  ')
    + '\nEngellenen sayfa `noindex` etiketini gösteremez; Google URL`yi içeriği olmadan listeleyebilir '
    + 've Search Console "Blocked by robots.txt" uyarısı gönderir. Ya bağlantıyı kaldır ya engeli.',
  );
});

test('⚠️ /login ve /register engelli DEĞİL, `noindex` ise DURUYOR', () => {
  /* İkisi de landing'den bağlantılı. Engel kalkınca koruma tek yerde kalıyor:
     sayfadaki meta etiket. O düşerse sayfalar gerçekten indekslenir. */
  for (const yol of ['/login', '/register']) {
    assert.ok(
      !disallowYollari().includes(yol),
      `${yol} yine engellenmiş: noindex etiketi görülemez hâle gelir`,
    );
  }
  const appHtml = readFileSync(path.join(KOK, 'public', 'app.html'), 'utf8');
  assert.match(
    appHtml, /<meta[^>]+name="robots"[^>]*content="[^"]*noindex/i,
    'panel HTML`inde `noindex` yok: engel kalktığına göre giriş/kayıt sayfaları gerçekten indekslenir',
  );
});

test('⚠️⚠️ ÖZEL yüzeyler hâlâ engelli (gevşetme tek yöne değil)', () => {
  /* Bunlara hiçbir yerden bağlantı verilmiyor, yani keşfedilmiyorlar; engel
     çekme maliyetini ve içerik ifşasını kesiyor. `/app.js` tek başına ~900 KB
     ve derlenmeden servis ediliyor (yorumları dâhil okunabiliyor). */
  const engelli = disallowYollari();
  for (const yol of ['/api/', '/dashboard', '/admin', '/billing', '/profil', '/app.js', '/app.html', '/mcp']) {
    assert.ok(engelli.includes(yol), `${yol} artık engelli değil: özel yüzey tarayıcılara açıldı`);
  }
});

test('⚠️ iki tarayıcı bloğu (genel + AI) AYNI kuralları taşıyor', () => {
  /* Dosyada `User-agent: *` bloğu ile AI botları bloğu ELLE kopyalanmış.
     Ayrışırsa AI motorlarına klasik motorlardan farklı bir site gösterilir ve
     bu ürünün kendi iddiasıyla çelişir. */
  const bloklar = ROBOTS.split(/^User-agent:/m).slice(1);
  const kurallar = bloklar
    .map((b) => b.split('\n').filter((l) => /^(Allow|Disallow):/.test(l.trim())).map((l) => l.trim()).join('\n'))
    .filter((k) => k.length);
  assert.ok(kurallar.length >= 2, 'robots.txt`te beklenen iki kural bloğu bulunamadı');
  for (const k of kurallar.slice(1)) {
    assert.equal(k, kurallar[0], 'genel bot bloğu ile AI bot bloğu ayrışmış: iki tarayıcıya farklı site gösteriliyor');
  }
});
