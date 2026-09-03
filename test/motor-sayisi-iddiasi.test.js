/**
 * "Kaç AI motorunda ölçüyorsunuz?" — TEK KAYNAK, SABİT SAYI YOK.
 *
 * ⚠️⚠️ NEDEN VAR (08-20, canlıdan ölçüldü). Panel YEDİ ayrı yerde "6 motor"
 *    yazıyordu ve bu sayı kodda hiçbir yerde tanımlı değildi. Prod'da
 *    `getEnabledEngines()` **8** motor döndürüyor (SERPAPI_KEY üç motoru birden
 *    açıyor: Google AI Overviews, Google AI Mode, Microsoft Copilot). Yani:
 *      · ürün olduğundan AZ gösteriliyordu,
 *      · SSS'teki motor LİSTESİ yanlıştı (Copilot vardı, iki Google yüzeyi yoktu),
 *      · ve sayı anahtarlara bağlı olduğu için istemcide sabitlenmesi
 *        yapısal olarak yanlıştı: bir anahtar çekilince sabit sayı YALAN olur.
 *
 * Kural: panel sayıyı SUNUCUDAN alır (`<body data-motorlar>`), landing ise
 * ürünün DESTEKLEDİĞİ motor sayısını (`ALL_ENGINES`) söyler.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { ALL_ENGINES } from '../services/citation/engines/index.js';
import { getPlanLimits, getPaketLimitleri, BILLING_PACKAGES } from '../config/plans.js';
import { panelKaynagi } from './helpers/panelKaynak.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(root, p), 'utf8');
/* ⚠️ Yorumlar ayıklanıyor: nöbetçi kendi gerekçesini (eski "6 motor" cümlesini
   alıntılayan notları) bulgu sanmamalı. Bu tuzak bu depoda üç kez ısırdı. */
const panelKod = panelKaynagi().replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--[\s\S]*?-->/g, '');

test('⚠️⚠️ PANELDE SABİT MOTOR SAYISI YOK', () => {
  const kacaklar = [...panelKod.matchAll(/(\d+)\s*(AI\s*)?motor/gi)]
    .map((m) => m[0])
    /* "0-100 puan" gibi sayılar değil, gerçekten "N motor" diyenler aranıyor. */
    .filter((p) => Number(p.match(/\d+/)[0]) > 0);
  assert.deepEqual(kacaklar, [],
    'panel sabit motor sayısı yazıyor; sayı anahtarlara bağlı, sunucudan gelmeli:\n  ' + kacaklar.join('\n  '));
});

test('panel motor sayısını SUNUCUDAN okuyor ve kanal gerçekten kurulu', () => {
  /* Üç halka: kabukta yer tutucu · sunucuda doldurma · panelde okuma.
     Biri kopsa panel sessizce "AI motorlarında" der ve kimse fark etmez. */
  assert.match(oku('public/app.html'), /data-motorlar="__MOTORLAR__"/, 'kabukta yer tutucu yok');
  const server = oku('server.js');
  assert.match(server, /replaceAll\('__MOTORLAR__', aktifMotorEtiketleri\(\)\)/, 'sunucu yer tutucuyu doldurmuyor');
  assert.match(server, /getEnabledEngines\(\)\.map\(\(e\) => e\.label\)/, 'etiketler motor kaydından gelmiyor');
  assert.match(panelKod, /document\.body\?\.dataset\?\.motorlar/, 'panel bayrağı okumuyor');
});

test('⚠️ liste BOŞKEN sayı yazılmıyor (uydurma "0 motor" yok)', () => {
  const fn = new Function(`${panelKod.match(/function aktifMotorlar\(\) \{[\s\S]*?\n\}/)[0]}
    ${panelKod.match(/function motorSayisiMetni\(\) \{[\s\S]*?\n\}/)[0]}
    ${panelKod.match(/function motorlardaMetni\(\) \{[\s\S]*?\n\}/)[0]}
    return { aktifMotorlar, motorSayisiMetni, motorlardaMetni };`);

  const kos = (deger) => {
    global.document = { body: { dataset: deger === null ? {} : { motorlar: deger } } };
    const api = fn();
    const cikti = [api.aktifMotorlar().length, api.motorSayisiMetni(), api.motorlardaMetni()];
    delete global.document;
    return cikti;
  };
  assert.deepEqual(kos(''), [0, 'AI motorları', 'AI motorlarında']);
  assert.deepEqual(kos(null), [0, 'AI motorları', 'AI motorlarında']);
  assert.deepEqual(kos('Gemini|ChatGPT|Grok'), [3, '3 motor', '3 AI motorunda']);
});

test('⚠️⚠️ LANDING`in motor sayısı motor kaydıyla AYNI', () => {
  /* Landing derleme zamanında üretiliyor, yani çalışma anındaki anahtarları
     bilemez. Oradaki iddia ürünün DESTEKLEDİĞİ küme: `ALL_ENGINES`. Sayı
     kayda bağlı olmazsa yeni bir motor eklendiğinde landing eski sayıda kalır
     (08-20'de tam olarak bu oldu: kayıt 8'e çıkmış, her yerde 6 yazıyordu). */
  const beklenen = ALL_ENGINES.length;
  /* ⚠️⚠️ PAKET TAVANLARI DA GEÇERLİ SAYI (09-03). Bu nöbetçi "landing'deki her
     N motor, ürünün DESTEKLEDİĞİ kümeye eşit olmalı" diyordu ve o kural, her
     paket sekiz motoru kullanırken doğruydu. Paket başına `motorTavani`
     gelince (Ücretsiz 2, SEO 3, AI 4, Pro 8) sayfa haklı olarak paket-özel
     sayılar yazmaya başladı ve kural fazla katı kaldı.
     ⚠️ ORİJİNAL KORUMA DURUYOR: bayat bir sayı (ör. 6) hâlâ kırmızı verir,
        çünkü ne kümeye ne de tavanlardan birine eşit. Genişleyen tek şey,
        katalogda GERÇEKTEN tanımlı tavanların kabul edilmesi.
     ⚠️ Tavanlar katalogdan türetiliyor, elle yazılmıyor: tavan değişince bu
        liste kendiliğinden değişiyor. */
  const gecerli = new Set([
    beklenen,
    getPlanLimits('FREE').motorTavani,
    getPlanLimits('PRO').motorTavani,
    getPlanLimits('AGENCY').motorTavani,
    ...Object.keys(BILLING_PACKAGES).map((id) => getPaketLimitleri('PRO', id).motorTavani),
  ].filter((n) => Number.isFinite(n) && n > 0));
  const hatalar = [];
  const gez = (dizin) => {
    for (const ad of readdirSync(path.join(root, dizin), { withFileTypes: true })) {
      const yol = `${dizin}/${ad.name}`;
      if (ad.isDirectory()) { gez(yol); continue; }
      if (!/\.(tsx?|ts)$/.test(ad.name)) continue;
      const metin = oku(yol).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      for (const m of metin.matchAll(/(\d+)\s*(AI\s*)?motor/gi)) {
        if (!gecerli.has(Number(m[1]))) hatalar.push(`${yol}: "${m[0]}"`);
      }
      /* ⚠️ YAZIYLA YAZILAN SAYI DA İDDİA: `sss.ts`te "altı motorda" yazıyordu
         ve rakam arayan tarama onu göremiyordu. Sessiz kaçak tam olarak bu. */
      /* ⚠️ "bir motor" TARANMIYOR: Türkçede sayı değil belgisiz sıfat
         ("bir motor seni anmıyorsa…"). Sayı iddiası ikiden başlıyor. */
      const sayilar = { iki: 2, üç: 3, dört: 4, beş: 5, altı: 6, yedi: 7, sekiz: 8, dokuz: 9, on: 10 };
      for (const m of metin.matchAll(/(iki|üç|dört|beş|altı|yedi|sekiz|dokuz|on)\s+(AI\s*)?motor/gi)) {
        if (!gecerli.has(sayilar[m[1].toLocaleLowerCase('tr')])) hatalar.push(`${yol}: "${m[0]}"`);
      }
    }
  };
  gez('landing/src');
  assert.deepEqual(hatalar, [],
    `motor kaydı ${beklenen} motor tanımlıyor, paket tavanları ${[...gecerli].sort((a, b) => a - b).join('/')}; `
    + `landing bunların hiçbirine uymayan bir sayı söylüyor:\n  ` + hatalar.join('\n  '));
});

test('⚠️ motor kaydındaki her motorun ETİKETİ var (panel adları oradan yazıyor)', () => {
  for (const e of ALL_ENGINES) {
    assert.equal(typeof e.label, 'string', `${e.id} etiketi yok`);
    assert.ok(e.label.trim().length > 1, `${e.id} etiketi boş`);
    assert.equal(typeof e.isAvailable, 'function', `${e.id} availability kapısı yok`);
  }
  assert.equal(new Set(ALL_ENGINES.map((e) => e.id)).size, ALL_ENGINES.length, 'yinelenen motor kimliği');
});

/* ⚠️⚠️ İKİ DOSYA BİRDEN: kardeş `llms-full.txt` 2026-08-28'e kadar hiçbir
   nöbetçinin kapsamında değildi ve giriş cümlesinde ALTI motor sayıyordu
   (Google AI Mode ile Microsoft Copilot eksikti). İkisi de herkese açık ve
   aynı tarayıcılar okuyor. */
for (const dosya of ['public/llms.txt', 'public/llms-full.txt']) {
  test(`⚠️⚠️ \`${dosya}\` motor listesi kayıtla AYNI (AI motorlarının okuduğu dosya)`, () => {
    /* Bu dosyaları doğrudan AI motorları okuyor; eksik ya da yanlış motor
       listesi burada, panelde olduğundan daha pahalı. 08-20'de `llms.txt` altı
       motor sayıyordu ve ikisi (Google AI Mode, Microsoft Copilot) hiç
       yazmıyordu; 08-28'de aynı kaçak `llms-full.txt`te bulundu. */
    const metin = oku(dosya);
    for (const e of ALL_ENGINES) {
      /* Etiketler dosyada okunur biçimde geçiyor ("Microsoft Copilot (Bing)"),
         eşleşme etiketin AYIRT EDİCİ ilk kelimeleri üzerinden yapılıyor. */
      const iz = e.label.replace(/\s*\(.*$/, '');
      assert.ok(metin.includes(iz), `${dosya} "${iz}" motorunu saymıyor`);
    }
    const sayilar = { iki: 2, üç: 3, dört: 4, beş: 5, altı: 6, yedi: 7, sekiz: 8, dokuz: 9, on: 10 };
    for (const m of metin.matchAll(/(\d+|iki|üç|dört|beş|altı|yedi|sekiz|dokuz|on)\s+(AI\s*)?motor/gi)) {
      const n = Number(m[1]) || sayilar[m[1].toLocaleLowerCase('tr')];
      if (n) assert.equal(n, ALL_ENGINES.length, `${dosya} yanlış motor sayısı: "${m[0]}"`);
    }
  });
}

/* ⚠️⚠️ SATIŞ MATERYALİ DE BİR İDDİADIR (08-28). `outreach/ajans-one-pager.md`
   "6 motorda ölçüm" diyordu ve iki motoru (Google AI Mode, Grok) hiç saymıyordu;
   dosya bugüne kadar HİÇBİR nöbetçinin kapsamında değildi. Bu metin ajanslara
   PDF olarak gidiyor, yani yanlış sayı panelde olduğundan daha pahalı: yazılı
   bir vaat oluyor. Motor listesi de İSİM üzerinden denetleniyor, çünkü sekiz
   satırlık ama yanlış isimli bir liste yalnız sayı bakan bir testi geçerdi. */
test('⚠️⚠️ OUTREACH materyalinin motor sayısı ve LİSTESİ kayıtla AYNI', () => {
  const beklenen = ALL_ENGINES.length;
  const sayilar = { iki: 2, üç: 3, dört: 4, beş: 5, altı: 6, yedi: 7, sekiz: 8, dokuz: 9, on: 10 };
  const hatalar = [];

  const gez = (dizin) => {
    for (const ad of readdirSync(path.join(root, dizin), { withFileTypes: true })) {
      const yol = `${dizin}/${ad.name}`;
      if (ad.isDirectory()) { gez(yol); continue; }
      if (!/\.(md|txt)$/i.test(ad.name)) continue;
      const metin = oku(yol);

      for (const m of metin.matchAll(/(\d+)\s*(AI\s*)?motor/gi)) {
        if (Number(m[1]) !== beklenen) hatalar.push(`${yol}: "${m[0]}"`);
      }
      for (const m of metin.matchAll(/(iki|üç|dört|beş|altı|yedi|sekiz|dokuz|on)\s+(AI\s*)?motor/gi)) {
        if (sayilar[m[1].toLocaleLowerCase('tr')] !== beklenen) hatalar.push(`${yol}: "${m[0]}"`);
      }

      /* Sayı doğru olup liste eksik kalabilir: motor ADLARI da aranıyor, ama
         yalnız motor sayısını İDDİA EDEN dosyalarda (her outreach notu motor
         listelemek zorunda değil). */
      const sayiIddiasi = /(\d+|iki|üç|dört|beş|altı|yedi|sekiz|dokuz|on)\s*(AI\s*)?motor/i.test(metin);
      if (!sayiIddiasi) continue;
      for (const e of ALL_ENGINES) {
        const iz = e.label.replace(/\s*\(.*$/, '');
        if (!metin.includes(iz)) hatalar.push(`${yol}: "${iz}" motoru listede yok`);
      }
    }
  };
  gez('outreach');

  assert.deepEqual(hatalar, [],
    `motor kaydı ${beklenen} motor tanımlıyor, outreach materyali başka şey söylüyor:\n  ` + hatalar.join('\n  '));
});

/* ⚠️ Yasaklı sözcük ürün konumlandırmasının MERKEZİNDEYDİ: one-pager'ın başlığı
   ve tablo satırı bu kelimeyle yazılmıştı. Kullanıcının açık kuralı: ne panelde
   ne de dilimizde geçmeyecek, yerine ölçüm/sonuç/doğrulama. */
test('⚠️ OUTREACH materyalinde yasaklı sözcük yok (ölçüm/sonuç/doğrulama)', () => {
  /* ⚠️ Yasaklı sözcük aşağıdaki kalıpta GEÇMEK ZORUNDA (nöbetçi neyi aradığını
     yazmadan arayamaz). Tarama yalnız `outreach/` altını geziyor, yani bu dosya
     kendi kalıbını bulgu sanmıyor. Aynı tuzak bu depoda üç kez ısırdı. */
  const hatalar = [];
  const gez = (dizin) => {
    for (const ad of readdirSync(path.join(root, dizin), { withFileTypes: true })) {
      const yol = `${dizin}/${ad.name}`;
      if (ad.isDirectory()) { gez(yol); continue; }
      if (!/\.(md|txt)$/i.test(ad.name)) continue;
      for (const m of oku(yol).matchAll(/kanıt\w*|proof/gi)) hatalar.push(`${yol}: "${m[0]}"`);
    }
  };
  gez('outreach');
  assert.deepEqual(hatalar, [], 'yasaklı sözcük satış materyalinde:\n  ' + hatalar.join('\n  '));
});

test('⚠️⚠️ LANDING MOTOR ŞERİDİNDE KAYITTAKİ KADAR LOGO VAR', () => {
  /* ⚠️⚠️ SAYIYI DENETLEYEN TEST VARDI, LİSTEYİ DENETLEYEN YOKTU ve kaçak tam
     oradan geçti: 2026-08-28'de `EngineLogos.tsx` ALTI logo taşıyordu (ChatGPT,
     Gemini, Perplexity, Claude, Grok, Copilot), eksik ikisi GOOGLE AI OVERVIEWS
     ve GOOGLE AI MODE idi. Aynı sayfa metinde "8 yapay zekâ motoru" diyordu ve
     yukarıdaki sayı testi YEŞİL kalıyordu, çünkü yalnız YAZIYA bakıyordu.
     Bu, deponun "6 yazıyor, 8 var" sınıfının ÜÇÜNCÜ tekrarıydı.
     ⚠️ İddia sayı DEĞİL İSİM üzerinden: motor kaydındaki her etiketin şeritte
        bir karşılığı olmalı, yoksa sekiz satırlık ama yanlış isimli bir liste
        de testi geçerdi. */
  const kaynak = oku('landing/src/components/ui/EngineLogos.tsx');
  const dizi = kaynak.slice(kaynak.indexOf('export const ENGINES'));
  const adlar = [...dizi.matchAll(/\{\s*name:\s*"([^"]+)"/g)].map((m) => m[1]);
  assert.equal(adlar.length, ALL_ENGINES.length,
    `motor kaydı ${ALL_ENGINES.length} motor tanımlıyor, şeritte ${adlar.length} logo var:\n  `
    + adlar.join('\n  '));
  for (const e of ALL_ENGINES) {
    /* Şeritte kısa ad kullanılabiliyor ("Copilot" ↔ "Microsoft Copilot (Bing)"),
       o yüzden eşleşme İKİ YÖNLÜ kapsama üzerinden. */
    const iz = e.label.replace(/\s*\(.*$/, '');
    const var_mi = adlar.some((a) => a === iz || iz.includes(a) || a.includes(iz));
    assert.ok(var_mi, `motor şeridinde "${iz}" yok (kayıtta var)`);
  }
});
