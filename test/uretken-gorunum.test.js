/**
 * ÜRETKEN ARAYÜZ nöbetçileri.
 *
 * ⚠️⚠️⚠️ ASIL İDDİA: MODEL HTML YAZMIYOR, SÖZLÜKTEN SEÇİYOR.
 *    "Üretken arayüz" denince akla gelen şey (modelin HTML üretip ekranda
 *    çalıştırılması) bu üründe yapılamaz: model çıktısı doğrudan HTML olamaz.
 *    Burada olan şey, BİZİM yazdığımız sabit bir bileşen sözlüğünden düzen
 *    seçilmesi. Sözlükte olmayan hiçbir şey ekrana çıkamaz ve çizici
 *    `textContent` kullanıyor, yani metin ne olursa olsun METİN kalıyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { gorunumuDogrula, BILESENLER, TONLAR, EYLEMLER, TAVANLAR } from '../services/ui/gorunumSemasi.js';
import { taramaGorunumu } from '../services/selfheal/tarama.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CIZICI = path.join(KOK, 'panel/08d-uretken.js');

/* ───────────────── çizicinin sınırı ───────────────── */

test('⚠️⚠️⚠️ ÇİZİCİDE `innerHTML` YOK (dosyanın varlık sebebi)', () => {
  /* Tarifi üreten taraf bir gün model çıktısı taşırsa, `innerHTML` onu
     doğrudan çalışan HTML'e çevirirdi. `textContent` ile metin metin kalır. */
  const src = readFileSync(CIZICI, 'utf8');
  const kod = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  for (const yasak of ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'eval(', 'new Function']) {
    assert.ok(!kod.includes(yasak), `üretken çizici ${yasak} kullanıyor`);
  }
  assert.match(kod, /textContent/, 'çizici metni textContent ile yazmıyor');
});

test('⚠️⚠️ ÇİZİCİ ADRES ya da KOD ÇALIŞTIRMIYOR (açık yönlendirme yok)', () => {
  const kod = readFileSync(CIZICI, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const yasak of ['.href =', 'location =', 'location.href', 'setAttribute(\'on', 'javascript:']) {
    assert.ok(!kod.includes(yasak), `çizici adres/kod yolu açıyor: ${yasak}`);
  }
});

test('⚠️⚠️ EYLEM ADLARI SUNUCU VE PANELDE BİREBİR AYNI', () => {
  /* Listede olup panelde karşılığı olmayan ad = tıklanınca hiçbir şey yapmayan
     düğme. Panelde olup listede olmayan ad = üreticinin asla öneremeyeceği
     eylem. İkisi de sessiz kusur. */
  const src = readFileSync(CIZICI, 'utf8');
  const blok = src.slice(src.indexOf('var UGEylemler = {'), src.indexOf('function ugMetin'));
  const panelAdlari = [...blok.matchAll(/^\s{2}(\w+):\s*function/gm)].map((m) => m[1]).sort();
  assert.ok(panelAdlari.length, 'panel eylem listesi ayrıştırılamadı');
  assert.deepEqual(panelAdlari, [...EYLEMLER].sort(), 'sunucu ve panel eylem listeleri ayrışmış');
});

test('⚠️⚠️ HER EYLEM GERÇEKTEN BİR ŞEY YAPIYOR (ad eşleşmesi YETMEZ)', () => {
  /* ⚠️ İLK NÖBETÇİM ZAYIFTI: yalnız sunucu ve panel eylem ADLARININ eşleştiğine
     bakıyordu. `ozOnarimTara` iki listede de vardı ama panelde o adda bir
     fonksiyon HİÇ TANIMLI DEĞİLDİ; düğme tıklanınca sessizce hiçbir şey
     yapıyordu. Bu depoda daha önce de yakalanan sınıf: "kod pakette var" ile
     "kod çağrılıyor" ayrı şeyler. Artık her eylemin gövdesindeki çağrının
     panelde GERÇEKTEN tanımlı olduğu doğrulanıyor. */
  const src = readFileSync(CIZICI, 'utf8');
  const blok = src.slice(src.indexOf('var UGEylemler = {'), src.indexOf('function ugMetin'));
  const govdeler = [...blok.matchAll(/^\s{2}(\w+):\s*function\s*\(\)\s*\{([^}]*(?:\}[^}]*)*?)\},$/gm)];
  assert.equal(govdeler.length, EYLEMLER.length, 'eylem gövdeleri ayrıştırılamadı');

  /* Panelin TÜM parçalarında tanımlı üst düzey fonksiyon adları. */
  const parcalar = readdirSync(path.join(KOK, 'panel')).filter((f) => f.endsWith('.js'));
  const tanimli = new Set();
  for (const f of parcalar) {
    const kaynak = readFileSync(path.join(KOK, 'panel', f), 'utf8');
    for (const m of kaynak.matchAll(/^(?:async\s+)?function\s+(\w+)\s*\(/gm)) tanimli.add(m[1]);
  }

  for (const [, ad, govde] of govdeler) {
    /* ⚠️ YALNIZ ÇIPLAK ÇAĞRILAR: `document.getElementById(...)` bir metot
       çağrısı ve tarayıcının işi; `ozOnarimTara()` ise panelin kendi
       fonksiyonu ve TANIMLI OLMAK ZORUNDA. */
    const cagrilar = [...govde.matchAll(/(?<![.\w$])(\w+)\s*\(/g)].map((m) => m[1])
      .filter((c) => !['if', 'typeof', 'return', 'function', 'while', 'for', 'switch'].includes(c));
    assert.ok(cagrilar.length, `${ad}: gövdesinde hiçbir çağrı yok (hiçbir şey yapmayan düğme)`);
    for (const c of cagrilar) {
      assert.ok(tanimli.has(c), `${ad}: "${c}" panelde hiçbir yerde tanımlı değil (sessizce hiçbir şey yapan düğme)`);
    }
  }
});

test('⚠️⚠️ ÇİZİCİ GERÇEKTEN ÇAĞRILIYOR (tanımlı olmak yetmez)', () => {
  /* Aynı ders: `uretkenCiz` yalnız tanımlanmış olsaydı, üretken arayüz canlı
     pakette DURUYOR ama hiçbir ekranda ÇİZİLMİYOR olurdu. */
  const parcalar = readdirSync(path.join(KOK, 'panel')).filter((f) => f.endsWith('.js') && f !== '08d-uretken.js');
  const cagiran = parcalar.filter((f) => readFileSync(path.join(KOK, 'panel', f), 'utf8').includes('uretkenCiz('));
  assert.ok(cagiran.length, 'üretken çizici hiçbir ekranda çağrılmıyor');
});

/* ───────────────── beyaz liste ───────────────── */

test('⚠️⚠️ SÖZLÜKTE OLMAYAN BİLEŞEN ÇİZİLMİYOR', () => {
  const r = gorunumuDogrula([
    { tur: 'baslik', metin: 'Var' },
    { tur: 'iframe', src: 'https://kotu.example' },
    { tur: 'script', metin: 'alert(1)' },
    { tur: 'html', metin: '<img onerror=alert(1)>' },
  ]);
  assert.equal(r.gorunum.length, 1);
  assert.equal(r.gorunum[0].tur, 'baslik');
  assert.equal(r.atilan, 3, 'atılan düğümler sayılmadı');
});

test('⚠️⚠️ ATILAN DÜĞÜM SESSİZ DEĞİL (eksik kart "veri yok" diye okunmasın)', () => {
  const r = gorunumuDogrula([{ tur: 'bilinmeyen' }]);
  assert.equal(r.atilan, 1);
  assert.equal(r.gorunum.length, 0);
});

test('⚠️ TANINMAYAN ALANLAR ÇIKTIYA GEÇMİYOR', () => {
  const r = gorunumuDogrula([
    { tur: 'paragraf', metin: 'merhaba', onclick: 'alert(1)', href: 'javascript:1', style: 'x' },
  ]);
  assert.deepEqual(Object.keys(r.gorunum[0]).sort(), ['metin', 'tur']);
});

test('⚠️⚠️ DÜĞME EYLEMSİZ ÇİZİLMİYOR, EYLEM ADRES OLAMIYOR', () => {
  const r = gorunumuDogrula([
    { tur: 'dugme', metin: 'Tıkla', href: 'https://kotu.example' },
    { tur: 'dugme', metin: 'Git', eylem: 'olmayanEylem' },
    { tur: 'dugme', metin: 'Onaylar', eylem: 'onaylariAc' },
  ]);
  assert.equal(r.gorunum.length, 1, 'eylemsiz ya da uydurma eylemli düğme çizildi');
  assert.equal(r.gorunum[0].eylem, 'onaylariAc');
  assert.ok(!('href' in r.gorunum[0]));
});

test('⚠️ SERBEST TON/RENK KABUL EDİLMİYOR ama düğüm de atılmıyor', () => {
  const r = gorunumuDogrula([{ tur: 'rozet', metin: 'Durum', ton: 'red; background:url(x)' }]);
  assert.equal(r.gorunum[0].ton, 'notr', 'serbest ton geçti');
  assert.ok(TONLAR.includes(r.gorunum[0].ton));
});

/* ───────────────── tavanlar ───────────────── */

test('⚠️ DERİNLİK TAVANI: sonsuz iç içe düzen çizimi kilitlemesin', () => {
  let derin = { tur: 'paragraf', metin: 'dip' };
  for (let i = 0; i < 20; i += 1) derin = { tur: 'kart', baslik: `k${i}`, cocuklar: [derin] };
  const r = gorunumuDogrula([derin]);
  assert.equal(r.kirpildi, true, 'derinlik kırpılmadı');

  const derinlik = (d, n = 1) => (Array.isArray(d.cocuklar) ? Math.max(...d.cocuklar.map((c) => derinlik(c, n + 1))) : n);
  assert.ok(derinlik(r.gorunum[0]) <= TAVANLAR.derinlik, 'derinlik tavanı aşıldı');
});

test('⚠️ DÜĞÜM TAVANI uygulanıyor ve kırpıldığı söyleniyor', () => {
  const cok = Array.from({ length: 200 }, (_, i) => ({ tur: 'paragraf', metin: `p${i}` }));
  const r = gorunumuDogrula(cok);
  assert.equal(r.gorunum.length, TAVANLAR.dugum);
  assert.equal(r.kirpildi, true);
});

test('metin ve madde uzunlukları kırpılıyor', () => {
  const r = gorunumuDogrula([
    { tur: 'paragraf', metin: 'a'.repeat(5000) },
    { tur: 'liste', maddeler: Array.from({ length: 50 }, (_, i) => `m${i}`) },
  ]);
  assert.equal(r.gorunum[0].metin.length, TAVANLAR.metin);
  assert.equal(r.gorunum[1].maddeler.length, TAVANLAR.madde);
});

test('dizi olmayan girdi çökmüyor', () => {
  for (const kotu of [null, undefined, 'metin', 42, {}]) {
    const r = gorunumuDogrula(kotu);
    assert.deepEqual(r.gorunum, []);
  }
});

/* ───────────────── gerçek üretici ───────────────── */

test('öz-onarım raporu geçerli bir görünüm üretiyor', () => {
  const r = taramaGorunumu({
    pencereSaat: 6,
    bulgular: [{
      kod: 'KOTA_BITTI', care: 'IC_DUGME',
      baslik: 'openai: kota doldu', ayrinti: 'Geçici olarak devre dışı bırakılabilir.',
      olcum: { toplam: 20, kota: 15 },
    }],
    acilanOneri: [{ onayId: 'o1' }],
  });
  assert.equal(r.atilan, 0, 'kendi ürettiğimiz görünüm doğrulayıcıdan düştü');
  const turler = r.gorunum.map((d) => d.tur);
  assert.ok(turler.includes('kart'));
  assert.ok(turler.includes('dugme'));

  const kart = r.gorunum.find((d) => d.tur === 'kart');
  assert.ok(kart.cocuklar.some((c) => c.tur === 'olcum'), 'ölçüm bileşeni yok');
  const olcum = kart.cocuklar.find((c) => c.tur === 'olcum');
  assert.match(olcum.not, /son 6 saat/, 'ölçümün yanında pencere yazmıyor');
});

test('⚠️ BULGU YOKKEN görünüm "sağlıklı" demiyor', () => {
  const r = taramaGorunumu({ pencereSaat: 6, bulgular: [], not: 'Bilinen bir arıza örüntüsü görülmedi. Bu, sistemin sorunsuz olduğu anlamına gelmez.' });
  const metinler = r.gorunum.map((d) => d.metin).join(' ');
  assert.match(metinler, /sorunsuz olduğu anlamına gelmez/);
});

test('sözlük ve tavanlar donuk (kazara değişmesin)', () => {
  assert.throws(() => { BILESENLER.yeni = {}; }, TypeError);
  assert.throws(() => { TAVANLAR.dugum = 9999; }, TypeError);
});
