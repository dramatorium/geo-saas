/* ═══════════ LANDING: HOVER DİLİ ═══════════
 *
 * 2026-10-05 kullanıcı isteği: "landing'teki bazı kısımlara hover efekti
 * ekle". Efektler tek dosyada toplandı (`styles/maket/etkilesim.css`) ve tek
 * dil paylaşıyor: 2px kalkma + çerçeve aydınlanması + yumuşak gölge.
 *
 * ⚠️⚠️ BU NÖBETÇİNİN ASIL İŞİ ÖLÜ SEÇİCİ AVI. İlk yazımda beş seçici ÖLÜYDÜ
 *    (`.kitle-kart`, `.blog-bag`, `.satir-bag i`, `.sss-ust a span`,
 *    `.kunye-yasal a`): sınıf adlarını markup'tan doğrulamadan tahminle
 *    yazmıştım. Ölü bir hover kuralı HİÇBİR YERDE belirti vermez, yalnızca
 *    "efekt yok" diye görünür ve sebebi aranmaz. Aynı sınıf bu depoda
 *    panelde de çıktı (`.okp .bar`, markup'ı olmayan M3 kuralı).
 *
 * ⚠️ `@media (hover: hover) and (pointer: fine)` ZORUNLU: dokunmatikte
 *    `:hover` parmak kalkınca ÜSTÜNDE KALIYOR ve kart kalıcı olarak "seçili"
 *    görünüyor. `pointer: fine` dokunmatik ekranlı dizüstülerindeki sahte
 *    hover'ı da eliyor.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CSS = readFileSync(path.join(KOK, 'landing/src/styles/maket/etkilesim.css'), 'utf8');
const yorumsuz = CSS.replace(/\/\*[\s\S]*?\*\//g, '');

/** Kaynak ağacındaki bütün bileşen ve stil metni (sınıf adı aramak için). */
function kaynakMetni() {
  const parcalar = [];
  const gez = (dizin) => {
    for (const ad of readdirSync(dizin, { withFileTypes: true })) {
      const tam = path.join(dizin, ad.name);
      if (ad.isDirectory()) { gez(tam); continue; }
      if (!/\.(tsx|ts|css|js)$/.test(ad.name)) continue;
      if (ad.name === 'etkilesim.css') continue;      // kendi kendini doğrulamasın
      if (/YeniLanding 2\.tsx$/.test(ad.name)) continue; // kullanılmayan kopya
      parcalar.push(readFileSync(tam, 'utf8'));
    }
  };
  gez(path.join(KOK, 'landing/src'));
  gez(path.join(KOK, 'landing/public'));
  return parcalar.join('\n');
}

/** `etkilesim.css` içindeki kuralların seçicilerinden sınıf adlarını çıkarır. */
function sinifAdlari() {
  const adlar = new Set();
  for (const m of yorumsuz.matchAll(/(^|\})([^{}@]+)\{/g)) {
    for (const sinif of m[2].matchAll(/\.([a-z0-9_-]+)/gi)) adlar.add(sinif[1]);
  }
  return [...adlar];
}

test('⚠️⚠️ HOVER SEÇİCİLERİNİN HEPSİ GERÇEK (ölü kural yok)', () => {
  const metin = kaynakMetni();
  const eksik = sinifAdlari().filter((ad) => !metin.includes(ad));
  assert.deepEqual(eksik, [],
    `markup'ta karşılığı olmayan hover sınıfı: ${eksik.join(', ')}. `
    + 'Ölü hover kuralı hiçbir yerde belirti vermez; sınıf adını bileşenden doğrula.');
});

test('⚠️⚠️ HOVER KURALLARI `hover: hover` KAPISININ ARDINDA', () => {
  /* Dokunmatikte hover takılı kalıyor; kapı olmadan telefonda kart bir kez
     dokunulduktan sonra kalıcı olarak vurgulu duruyor. */
  const i = yorumsuz.indexOf('@media (hover: hover) and (pointer: fine)');
  assert.notEqual(i, -1, 'hover kapısı yok: dokunmatikte efektler takılı kalır');
  /* Kapının DIŞINDA `:hover` kalmamalı (hareket-azaltma bloğu hariç: orada
     yalnız mevcut efektleri SÖNDÜREN kurallar var). */
  const dis = yorumsuz.slice(0, i);
  assert.ok(!/:hover/.test(dis), 'hover kapısının ÖNÜNDE :hover kuralı var');
});

test('⚠️ HAREKET AZALTMADA kalkma gidiyor, RENK kalıyor', () => {
  /* Hareketi kapatmak geri bildirimi tamamen kaldırmak değil: kullanıcı
     neyin üzerinde olduğunu yine görmeli. */
  const i = yorumsuz.indexOf('@media (prefers-reduced-motion: reduce)');
  assert.notEqual(i, -1, 'hareket azaltma dalı yok');
  const blok = yorumsuz.slice(i);
  assert.match(blok, /transform: none/, 'kalkma kapatılmamış');
  assert.ok(!/border-color: *(unset|initial)/.test(blok),
    'çerçeve geri bildirimi de kapatılmış: neyin üzerindeyim sorusu cevapsız kalır');
});

test('⚠️ ETKİLEŞİM KATMANI EN SONDA yükleniyor', () => {
  /* Bölüm dosyalarındaki aynı özgüllükteki kuralları ezebilmesi gerekiyor;
     yukarı taşınırsa bazı kartlarda hiçbir şey değişmez. */
  const index = readFileSync(path.join(KOK, 'landing/src/styles/maket/index.css'), 'utf8');
  const satirlar = index.split('\n').filter((s) => s.trim().startsWith('@import'));
  assert.match(satirlar[satirlar.length - 1], /etkilesim\.css/,
    'etkilesim.css son sırada değil: bölüm dosyaları onu ezer');
});
