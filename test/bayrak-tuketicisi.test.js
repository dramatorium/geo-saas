/**
 * ÖZELLİK BAYRAKLARININ GERÇEKTEN BİR TÜKETİCİSİ VAR MI.
 *
 * ⚠️⚠️ NEDEN VAR (09-06 denetim bulgusu). `SENTETIK_KITLE` ve `BILGI_KATMANI`
 *    kayıtlıydı, `bayrakDurumu()` ile API'ye bildiriliyordu ve işletmeci
 *    onları birer kontrol sanıyordu; ama kod tabanının hiçbir yerinde
 *    okunmuyorlardı. `SENTETIK_KITLE=0` yazan biri beş persona LLM çağrısının
 *    kesildiğini sanıyor, gerçekte para yanmaya devam ediyordu.
 *
 * ⚠️⚠️ BU, DEPODA DOKUZ KEZ YAKALANAN SINIFIN BAYRAK KATMANINDAKİ HÂLİ: kod
 *    pakette var ama çağrılmıyor. Bayraklarda özellikle sinsi, çünkü bayrağın
 *    "kapalı" davranışı zaten hiçbir şey yapmamak; çalışmadığı hiçbir yerde
 *    görünmüyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { BAYRAKLAR, bayrakAcik, bayrakDurumu, yuzdeleriCoz } from '../services/ozellikBayragi.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** Bayrağın TANIMLANDIĞI dosya: kendi kaydını tüketici saymıyoruz. */
const TANIM = path.join(KOK, 'services/ozellikBayragi.js');

function jsDosyalari(kok, biriken = []) {
  let girisler;
  try { girisler = readdirSync(kok); } catch { return biriken; }
  for (const ad of girisler) {
    if (ad === 'node_modules' || ad.startsWith('.')) continue;
    const tam = path.join(kok, ad);
    const st = statSync(tam);
    if (st.isDirectory()) jsDosyalari(tam, biriken);
    else if (ad.endsWith('.js') || ad.endsWith('.mjs')) biriken.push(tam);
  }
  return biriken;
}

const ARANAN = ['services', 'controllers', 'routes', 'workers', 'panel']
  .flatMap((d) => jsDosyalari(path.join(KOK, d)))
  .filter((f) => f !== TANIM);

test('nöbetçi gerçekten dosya geziyor (boşa dönmüyor)', () => {
  assert.ok(ARANAN.length >= 100, `taranan dosya sayısı beklenenden az (${ARANAN.length})`);
});

test('⚠️⚠️ KAYITLI HER BAYRAĞIN EN AZ BİR TÜKETİCİSİ VAR', () => {
  const adlar = Object.values(BAYRAKLAR);
  assert.ok(adlar.length >= 1, 'bayrak kaydı boş; nöbetçi boşa dönüyor');

  const tuketicisiz = [];
  for (const bayrak of adlar) {
    const okuyanlar = ARANAN.filter((f) => {
      const kod = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      /* ⚠️ Yalnız adın geçmesi yetmiyor: bayrak `BAYRAKLAR.X` ya da düz metin
         olarak `bayrakAcik` çağrısına girmiş olmalı. */
      return new RegExp(`BAYRAKLAR\\.${bayrak}\\b`).test(kod)
        || new RegExp(`bayrakAcik\\(\\s*['"\`]${bayrak}['"\`]`).test(kod);
    });
    if (!okuyanlar.length) tuketicisiz.push(bayrak);
  }

  assert.deepEqual(tuketicisiz, [],
    'Tüketicisi olmayan bayrak(lar): bu bayraklar API`de yüzde bildiriyor ama '
    + 'hiçbir davranışı değiştirmiyor. Ya tüket ya kayıttan çıkar.\n  '
    + tuketicisiz.join(', '));
});

test('⚠️ kayıtlı olmayan bayrak sorulamıyor (yazım hatası sessizce kapalı dönmesin)', () => {
  assert.throws(() => bayrakAcik('BOYLE_BIR_BAYRAK_YOK', 'ws1'), /Kayıtlı olmayan/);
  /* Prototip alanı da bayrak sanılmamalı. */
  assert.throws(() => bayrakAcik('constructor', 'ws1'), /Kayıtlı olmayan/);
});

test('⚠️⚠️ BOZUK YÜZDE DEĞERİ KAPALI SAYILIYOR, AÇIK DEĞİL', () => {
  /* Yapılandırma hatasının güvenli tarafı "özellik açılmadı". */
  const h = yuzdeleriCoz('KIRMIZI_TAKIM=abc,SENTETIK_KITLE=,X=150');
  assert.equal(h.get('KIRMIZI_TAKIM'), 0);
  assert.equal(h.get('SENTETIK_KITLE'), 0);
  assert.equal(h.get('X'), 0, '100 üstü değer açık sayılıyor');
});

test('⚠️⚠️ KİMLİK YOKSA KADEMELİ AÇILIŞ KAPALI (ama %100 açık)', () => {
  /* Bu davranış doğru; hata, çağıranın kimliği geçirmemesiydi ve o düzeltildi
     (`services/agents/kosum.js`). Nöbetçi ikisini birlikte tutuyor. */
  const y = yuzdeleriCoz('KIRMIZI_TAKIM=50');
  assert.equal(bayrakAcik(BAYRAKLAR.KIRMIZI_TAKIM, null, { yuzdeler: y }), false);

  /* ⚠️ TEK BİR KİMLİK İÇİN "açık olmalı" DİYE İDDİA YAZILAMAZ: %50'de kimliğin
     hangi kovaya düştüğü karma değerine bağlı ve bu kasten belirsiz. İlk
     yazımda `'ws1'` için `true` bekledim ve test kırmızı döndü; doğru iddia
     dağılımın kendisi. */
  const kimlikler = Array.from({ length: 200 }, (_, i) => `ws-${i}`);
  const acik = kimlikler.filter((k) => bayrakAcik(BAYRAKLAR.KIRMIZI_TAKIM, k, { yuzdeler: y }));
  assert.ok(acik.length > 60 && acik.length < 140,
    `%50 açılışta 200 kimlikten ${acik.length} tanesi açık; dağılım bozuk`);

  /* ⚠️ KARARLI: aynı kimlik her sorguda aynı cevabı almalı, yoksa bir
     kullanıcı sayfayı yenilediğinde özellik gelip gidiyor demektir. */
  for (const k of acik.slice(0, 5)) {
    assert.equal(bayrakAcik(BAYRAKLAR.KIRMIZI_TAKIM, k, { yuzdeler: y }), true, `${k}: kararsız`);
  }

  const tam = yuzdeleriCoz('KIRMIZI_TAKIM=100');
  assert.equal(bayrakAcik(BAYRAKLAR.KIRMIZI_TAKIM, null, { yuzdeler: tam }), true,
    '%100 bile kimliksiz kapalı dönüyor');
});

test('⚠️ bayrak durumu kayıtla birebir aynı listeyi veriyor', () => {
  const d = bayrakDurumu({ yuzdeler: yuzdeleriCoz('') });
  assert.deepEqual(d.map((x) => x.bayrak).sort(), Object.values(BAYRAKLAR).sort());
  for (const x of d) assert.equal(x.yuzde, 0, 'yapılandırılmamış bayrak açık görünüyor');
});
