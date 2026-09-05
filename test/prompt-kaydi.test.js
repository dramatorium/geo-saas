/**
 * PROMPT KÜNYESİ nöbetçileri.
 *
 * ⚠️⚠️ ASIL İDDİA: künyesiz bir `generate()` çağrı noktası EKLENEMEZ. Faz 0
 *    ölçümünde şemada `promptVersion`/`skillVersion` için sıfır eşleşme vardı;
 *    yani bir taslağın kalitesi düştüğünde onu hangi prompt sürümünün yazdığı
 *    bulunamıyordu. Künyeyi eklemek yetmez, EKLENMİŞ KALMASINI kollamak gerek:
 *    yarın yeni bir üretken çağrı yazan biri künyeyi unutursa o çağrı sessizce
 *    kayıt dışı kalır ve boşluk yeniden açılır.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { PROMPTLAR, promptKunyesi } from '../services/llm/promptKaydi.js';
import { llmCagrisiKaydet } from '../services/llm/kayit.js';
import { izlemIle } from '../services/observability/izlem.js';
import prisma from '../services/db/prisma.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Yorumları SİLMEDEN etkisizleştirir: satır sayısı ve konumlar korunur.
 *
 * ⚠️ Yorumları kesip atmak satır numaralarını kaydırıyordu ve hata mesajı
 *    var olmayan bir satırı gösteriyordu. Nöbetçinin işaret ettiği yer yanlışsa
 *    nöbetçiye güven de kaybolur.
 */
function yorumsuzAmaHizali(ham) {
  return ham
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:])\/\/[^\n]*/g, (m, o) => o + ' '.repeat(m.length - o.length));
}

const JS_DOSYALARI = (() => {
  const cikti = [];
  const gez = (dizin) => {
    for (const giris of readdirSync(dizin)) {
      const tam = path.join(dizin, giris);
      if (statSync(tam).isDirectory()) { gez(tam); continue; }
      if (!tam.endsWith('.js')) continue;
      const gorece = path.relative(KOK, tam);
      // `services/llm/` üretenin TANIMI, çağrı noktası değil.
      if (gorece.startsWith(path.join('services', 'llm'))) continue;
      cikti.push({ gorece, kod: yorumsuzAmaHizali(readFileSync(tam, 'utf8')) });
    }
  };
  for (const d of ['services', 'controllers']) gez(path.join(KOK, d));
  return cikti;
})();

/**
 * Üretken LLM çağrı noktalarını tarar.
 *
 * ⚠️⚠️ AYRIM ADA GÖRE YAPILAMIYOR, ÖLÇÜLDÜ. İlk sürüm `generate|generateAll|
 *    generateFn` adlarını arıyordu ve ÜÇ YANLIŞ POZİTİF verdi: aynı adlar
 *    LLM'le ilgisiz yerel üreteçlere de bağlanıyor
 *    (`faqGenerator.js` → `generateFn = generateFaqs`,
 *     `queryGenerator.js` → yerel `generate`,
 *     `contentDrafts.js` → AYNI dosyada `generateFn` hem LLM'e hem taslak
 *     üretecine bağlanabiliyor). Yani "hangi bağa çözülüyor" sorusu dosya
 *     içinde bile tek cevaplı değil.
 *
 * ⚠️ AYIRT EDİCİ ÇAĞRI ŞEKLİ: gerçek LLM çağrısı seçenek nesnesinde `locale`
 *    taşıyor (`services/llm/generate.js` onu okuyor). Yanlış pozitiflerin
 *    hiçbiri taşımıyor.
 * ⚠️ BU AYIRT EDİCİNİN DELİĞİ VAR ve ikinci nöbetçiyle kapatılıyor: `locale`
 *    yazmadan bir LLM çağrısı eklemek bu taramadan kaçar. "Üreteni import eden
 *    her dosyada en az bir künye olmalı" testi o kaçağı dosya düzeyinde
 *    yakalıyor.
 */
function cagriNoktalari() {
  const bulgular = [];
  for (const { gorece, kod } of JS_DOSYALARI) {
    {
      for (const m of kod.matchAll(/\b(generate|generateAll|generateFn)\s*\(/g)) {
        /* Çağrının tam metni: dengeli parantezle kes. */
        let i = m.index + m[0].length - 1;
        let derinlik = 0;
        for (; i < kod.length; i += 1) {
          if (kod[i] === '(') derinlik += 1;
          else if (kod[i] === ')') { derinlik -= 1; if (derinlik === 0) break; }
        }
        const metin = kod.slice(m.index, i + 1);
        // Gerçek LLM çağrısının ayırt edicisi (bkz. fonksiyon başı).
        if (!/\blocale:\s*'/.test(metin)) continue;
        bulgular.push({
          dosya: gorece,
          satir: kod.slice(0, m.index).split('\n').length,
          metin: metin.replace(/\s+/g, ' ').slice(0, 140),
          kunyeli: /\bkunye:\s*promptKunyesi\(/.test(metin),
        });
      }
    }
  }
  return bulgular;
}

/* ⚠️ İSTİSNA YOK VE OLMAMALI. Buraya bir giriş eklemek "bu çağrının maliyeti
   künyesiz kaydedilsin" demektir; künyesiz kayıt, kaydın yarısı kadar işe
   yarıyor. Gerçekten künyelenemeyen bir çağrı çıkarsa gerekçesi buraya yazılır
   ve o gerekçe kod incelemesinde tartışılır. */
const KUNYESIZ_IZINLI = new Map([]);

test('⚠️⚠️ her üretken çağrı noktası prompt künyesi taşıyor', () => {
  const noktalar = cagriNoktalari();
  assert.ok(noktalar.length >= 12, `çağrı noktası taraması boş döndü (${noktalar.length}); desen eskimiş olabilir`);

  const kacaklar = noktalar
    .filter((n) => !n.kunyeli)
    .filter((n) => !KUNYESIZ_IZINLI.has(`${n.dosya}:${n.satir}`));

  assert.deepEqual(
    kacaklar.map((n) => `${n.dosya}:${n.satir} -> ${n.metin}`),
    [],
    'künyesiz üretken çağrı: `kunye: promptKunyesi("<ad>")` ekle ve adı '
    + 'services/llm/promptKaydi.js içine kaydet.'
  );
});

test('⚠️⚠️ üreteci import eden her dosyada en az bir künye var', () => {
  /* `locale` ayırt edicisinin deliğini DOSYA düzeyinde kapatan ikinci nöbetçi:
     biri `locale` yazmadan yeni bir LLM çağrısı eklerse yukarıdaki tarama onu
     kaçırır, ama üreteci import ettiği dosyada tek bir künye bile yoksa burası
     kırmızı verir. Tek başına yeterli değil, birlikte yeterli. */
  const kacaklar = [];
  for (const { gorece, kod } of JS_DOSYALARI) {
    if (!/from\s+'[^']*llm\/generate\.js'/.test(kod)) continue;
    if (!/kunye:\s*promptKunyesi\(/.test(kod)) kacaklar.push(gorece);
  }
  assert.deepEqual(
    kacaklar, [],
    'bu dosyalar LLM üretecini import ediyor ama hiçbir çağrısı künye taşımıyor: '
    + kacaklar.join(', ')
  );
});

test('kayıtlı her prompt adı gerçekten kullanılıyor (ölü kayıt kalmasın)', () => {
  const noktalar = cagriNoktalari();
  const kullanilan = new Set();
  for (const n of noktalar) {
    const m = n.metin.match(/kunye:\s*promptKunyesi\('([^']+)'\)/);
    if (m) kullanilan.add(m[1]);
  }
  /* ⚠️⚠️ İKİNCİ KULLANIM BİÇİMİ (09-05): skill kaydı prompt adını ORTAK
     ÜRETİM ÇEKİRDEĞİNE değişken olarak geçiriyor (`promptAdi: 'x'`), yani
     `generate()` çağrısında literal bir künye YOK ve bu tarayıcı onları
     göremiyor. Adlar ölü DEĞİL; kullanım biçimi farklı.
     ⚠️ Yazım hatası koruması KAYBOLMADI: `services/skills/sozlesme.js`
        her skill'in `promptAdi`sını AÇILIŞTA `promptKunyesi` ile doğruluyor ve
        bilinmeyen ad orada fırlatıyor. `test/skill-kutuphanesi.test.js` bunu
        ayrıca sınıyor. */
  for (const { kod } of JS_DOSYALARI.filter((d) => d.gorece.startsWith('services/skills/'))) {
    for (const m of kod.matchAll(/promptAdi:\s*'([^']+)'/g)) kullanilan.add(m[1]);
  }
  const olu = Object.keys(PROMPTLAR).filter((ad) => !kullanilan.has(ad));
  assert.deepEqual(olu, [], `PROMPTLAR içinde artık kullanılmayan ad(lar): ${olu.join(', ')}`);
});

test('⚠️⚠️ çağrı noktasındaki her ad KAYITTA var (yazım hatası CI\'da düşsün)', () => {
  /* ⚠️⚠️ BU TEST SONRADAN EKLENDİ, ÇÜNKÜ ALTTAKİ TESTTE DELİK VARDI.
     "her prompt beyan ettiği dosyada çağrılıyor" testi adı `PROMPTLAR[ad]?.dosya`
     ile arıyor ve KAYITTA OLMAYAN ad için `undefined` alıp sessizce atlıyordu.
     Yani `promptKunyesi('sss-uretim')` gibi bir yazım hatası bütün nöbetçilerden
     geçiyordu. Üretimde bedeli ağır: `promptKunyesi` bilinmeyen adda FIRLATIYOR
     ve bu fırlatma AÇILIŞTA değil ÇAĞRI ANINDA olur, yani hatayı müşterinin
     içerik üretimi patlayarak öğrenirdi. Yazım hatası CI'da düşmeli. */
  const bilinmeyen = [];
  for (const n of cagriNoktalari()) {
    const m = n.metin.match(/kunye:\s*promptKunyesi\('([^']+)'\)/);
    if (m && !PROMPTLAR[m[1]]) bilinmeyen.push(`${n.dosya}:${n.satir} -> '${m[1]}'`);
  }
  assert.deepEqual(
    bilinmeyen, [],
    'kayıtta olmayan prompt adı kullanılıyor; services/llm/promptKaydi.js içine ekle '
    + 'ya da yazımı düzelt: ' + bilinmeyen.join(' | ')
  );
});

test('her prompt beyan ettiği dosyada çağrılıyor (kayıt adresi doğru)', () => {
  const noktalar = cagriNoktalari();
  const yanlis = [];
  for (const n of noktalar) {
    const m = n.metin.match(/kunye:\s*promptKunyesi\('([^']+)'\)/);
    if (!m) continue;
    const beyan = PROMPTLAR[m[1]]?.dosya;
    if (beyan && beyan !== n.dosya) yanlis.push(`${m[1]}: kayıt "${beyan}" diyor, çağrı ${n.dosya}`);
  }
  assert.deepEqual(yanlis, [], `prompt kaydındaki dosya yolu gerçeği göstermiyor: ${yanlis.join(' | ')}`);
});

test('kayıt biçimi geçerli: sürüm pozitif tam sayı, dosya var', () => {
  for (const [ad, kayit] of Object.entries(PROMPTLAR)) {
    assert.ok(Number.isInteger(kayit.surum) && kayit.surum >= 1, `${ad}: sürüm pozitif tam sayı olmalı`);
    assert.ok(typeof kayit.dosya === 'string' && kayit.dosya.endsWith('.js'), `${ad}: dosya yolu geçersiz`);
    assert.doesNotThrow(() => readFileSync(path.join(KOK, kayit.dosya), 'utf8'), `${ad}: dosya okunamadı`);
  }
});

test('⚠️ bilinmeyen prompt adı SESSİZCE geçmiyor, fırlatıyor', () => {
  assert.throws(() => promptKunyesi('boyle-bir-prompt-yok'), /Bilinmeyen prompt adı/);
  // Yazım hatası da aynı kapıdan düşer.
  assert.throws(() => promptKunyesi('sss-uretim'), /Bilinmeyen prompt adı/);
});

test('künye çağrı noktasına { ad, surum } olarak dönüyor', () => {
  const k = promptKunyesi('sss-uretimi');
  assert.deepEqual(k, { ad: 'sss-uretimi', surum: PROMPTLAR['sss-uretimi'].surum });
});

test('künye LlmCall satırına yazılıyor', async () => {
  prisma.__reset();
  const yazimlar = [];
  await izlemIle({ izlemId: 'c'.repeat(32), tenantId: 't1' }, () => {
    llmCagrisiKaydet({
      saglayici: 'gemini',
      raw: { usageMetadata: { promptTokenCount: 4, candidatesTokenCount: 2, totalTokenCount: 6 } },
      kunye: promptKunyesi('haftalik-rapor'),
      yazimlar,
    });
  });
  await Promise.all(yazimlar);
  const [s] = await prisma.llmCall.findMany({});
  assert.equal(s.promptAdi, 'haftalik-rapor');
  assert.equal(s.promptSurumu, PROMPTLAR['haftalik-rapor'].surum);
});

test('⚠️ künyesiz kayıt uydurma ad yazmıyor, null bırakıyor', async () => {
  prisma.__reset();
  const yazimlar = [];
  llmCagrisiKaydet({ saglayici: 'openai', raw: null, yazimlar });
  await Promise.all(yazimlar);
  const [s] = await prisma.llmCall.findMany({});
  assert.equal(s.promptAdi, null);
  assert.equal(s.promptSurumu, null);
});

test('bozuk künye nesnesi satırı düşürmüyor, alanları null bırakıyor', async () => {
  prisma.__reset();
  const yazimlar = [];
  llmCagrisiKaydet({ saglayici: 'gemini', raw: null, kunye: { ad: 42, surum: 'bir' }, yazimlar });
  await Promise.all(yazimlar);
  const [s] = await prisma.llmCall.findMany({});
  assert.equal(s.promptAdi, null, 'sayı bir ad değildir');
  assert.equal(s.promptSurumu, null, 'metin bir sürüm değildir');
});
