/**
 * Panelin kendi sınıf adları Tailwind yardımcı sınıflarıyla ÇAKIŞMASIN.
 *
 * Kullanıcı bildirimi (08-15): görünürlük skorunun etrafında mavi bir kare
 * çıkıyordu, "mavi şey var bu olmamalı". Sebep isim çakışmasıydı: panel
 * `tailwind.css`i de yüklüyor ve Tailwind'in `.ring` YARDIMCI SINIFI var
 * (`--tw-ring-color` varsayılanı mavi-500, `box-shadow: 0 0 0 3px` basıyor).
 * Donut kabının sınıf adı da `ring`ti; kap kare ve köşesi yuvarlak olmadığı
 * için yuvarlak grafiğin etrafında keskin mavi bir kare çıkıyordu.
 * Ölçüldü: `.ring` üzerinde `rgba(59, 130, 246, 0.5)` gölgesi. Aynı çakışma
 * sihirbazın ilerleme halkasında da vardı.
 *
 * ⚠️ NEDEN GENEL BİR NÖBETÇİ: tek tek `box-shadow:none` yazmak tuzağı yerinde
 *    bırakır. Bu sınıf hatası sessiz: CSS geçerli, konsol temiz, test yeşil;
 *    yalnız ekranda beklenmedik bir şey beliriyor. Tailwind panelden çıkana
 *    kadar kural şu: panelin kendi sınıf adı bir Tailwind yardımcı adıyla aynı
 *    olamaz.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { panelKaynagi } from './helpers/panelKaynak.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(root, p), 'utf8');

const tailwind = oku('public/tailwind.css');
const appHtml = oku('public/app.html');
const appJs = panelKaynagi();

/** Tailwind'de tanımlı sade sınıf adları (tek segment, değiştiricisiz). */
function tailwindSiniflari() {
  const set = new Set();
  for (const m of tailwind.matchAll(/(^|[},])\s*\.([a-zA-Z][a-zA-Z0-9-]*)\s*(?=[,{])/g)) set.add(m[2]);
  return set;
}

/** Panelin KENDİ stil bloğunda tanımladığı sınıflar (`.okp …`, `.okami-onb …`). */
function panelSiniflari() {
  const set = new Set();
  for (const m of appHtml.matchAll(/\.(?:okp|okami-onb)[^{,]*?\.([a-zA-Z][a-zA-Z0-9-]*)\s*[,{]/g)) set.add(m[1]);
  return set;
}

/** Markup'ta gerçekten kullanılan sınıf adları. */
function kullanilanSiniflar() {
  const set = new Set();
  for (const metin of [appHtml, appJs]) {
    for (const m of metin.matchAll(/class="([^"${}]+)"/g)) {
      for (const ad of m[1].split(/\s+/)) {
        if (ad && !ad.includes(':') && !ad.includes('[')) set.add(ad);
      }
    }
  }
  return set;
}

test('panelin sınıf adları Tailwind yardımcılarıyla çakışmıyor', () => {
  const tw = tailwindSiniflari();
  const panel = panelSiniflari();
  const kullanilan = kullanilanSiniflar();

  assert.ok(tw.size > 50, `Tailwind sınıfları ayrıştırılamadı (${tw.size}); test kör kalmış olabilir.`);
  assert.ok(panel.size > 100, `Panel sınıfları ayrıştırılamadı (${panel.size}); test kör kalmış olabilir.`);

  const cakisan = [...panel].filter((ad) => tw.has(ad) && kullanilan.has(ad)).sort();

  assert.deepEqual(cakisan, [],
    'Panelin kendi sınıfı bir Tailwind yardımcı sınıfıyla aynı adı taşıyor. Tailwind kuralı da uygulanır\n'
    + 've ekranda beklenmedik bir görünüm çıkar (08-15: `.ring` yüzünden skor halkasının etrafında\n'
    + 'mavi kare). Sınıfı yeniden adlandır; `box-shadow:none` gibi bastırma yamaları tuzağı bırakır.\n'
    + 'Çakışanlar: ' + cakisan.map((a) => '.' + a).join(', '));
});

test('`ring` adı geri gelmemiş', () => {
  /* Nokta atışı nöbetçi: yukarıdaki genel kural ayrıştırma değişirse körleşebilir,
     bu ise doğrudan bilinen hatayı kolluyor. */
  assert.ok(!/class="ring"/.test(appJs), 'markup yine `class="ring"` kullanıyor (Tailwind ile çakışır).');
  assert.ok(!/class="ring"/.test(appHtml), 'app.html yine `class="ring"` kullanıyor.');
  assert.ok(appHtml.includes('.okp .gauge .halka'), 'skor halkası sınıfı `halka` olmalı.');
  assert.ok(appHtml.includes('.okami-onb .halka'), 'sihirbaz ilerleme halkası sınıfı `halka` olmalı.');
});
