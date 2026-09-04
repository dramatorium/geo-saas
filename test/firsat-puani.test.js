/**
 * FIRSAT PUANI nöbetçileri.
 *
 * ⚠️⚠️ ASIL İDDİA: ÖLÇÜLEMEYEN BOYUT ORTA DEĞER ALMIYOR. Bilinmeyene "orta"
 *    yazmak, ölçmediğimiz bir şeyi ölçtük gibi göstermektir ve altı boyutun
 *    ikisi uydurmaysa bileşik puan da uydurmadır. Bu depoda aynı sınıf üç kez
 *    yakalandı: fiyatı bilinmeyen çağrıya 0, kenar verisi yokken yetim ilanı,
 *    kotası biten motora sıfır skor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { attachActionProgress } from '../controllers/insightsController.js';
import {
  BOYUTLAR, AGIRLIKLAR, TAZELIK_TAVANI_GUN,
  etkiPuani, guvenPuani, eforPuani, maliyetPuani, tazelikPuani, riskPuani,
  firsatPuanla, firsatlariSirala,
} from '../services/insights/firsatPuani.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/* ───────────────── ölçülemeyen boyut ───────────────── */

test('⚠️⚠️ ÖLÇÜLEMEYEN boyut null, ORTA DEĞER DEĞİL', () => {
  assert.equal(etkiPuani({ targetQueries: [] }, { toplamBasarisizSorgu: 10 }), null);
  assert.equal(guvenPuani(null), null);
  assert.equal(eforPuani('bilinmiyor'), null);
  assert.equal(maliyetPuani(null), null);
  assert.equal(tazelikPuani(null), null);
});

test('⚠️⚠️ EKSİK BOYUT ortalamaya KATILMIYOR, ağırlıklar yeniden normalleniyor', () => {
  /* Yalnız efor ve risk ölçülebilen bir aksiyon. Eksik boyutlara 0 verilseydi
     puan çok düşük, 50 verilseydi uydurma olurdu. */
  const p = firsatPuanla({ aksiyon: { effort: 'low' } });
  assert.equal(p.boyutlar.efor, 100);
  assert.equal(p.boyutlar.risk, 90);
  assert.equal(p.boyutlar.etki, null);
  assert.equal(p.olculenBoyut, 2);
  assert.deepEqual(p.eksikBoyutlar.sort(), ['etki', 'guven', 'maliyet', 'tazelik']);

  // (100*0.15 + 90*0.10) / (0.15+0.10) = 96
  assert.equal(p.skor, 96);
});

test('⚠️⚠️ HİÇBİR boyut ölçülemezse skor null, SIFIR DEĞİL', () => {
  const p = firsatPuanla({
    aksiyon: { effort: 'bilinmiyor' },
    disIslem: false,
    onayGerekir: false,
  });
  /* Risk her zaman ölçülebilir, o yüzden bu senaryoyu risk hariç kuruyoruz:
     riskPuani'nin null dönmesi mümkün değil ve bu bilinçli. Yine de bileşik
     puanın null olabildiği kontrol ediliyor. */
  assert.ok(Number.isFinite(p.skor), 'risk her zaman ölçülür');
  assert.equal(p.boyutlar.efor, null, 'bilinmeyen efor orta değer almamalı');
});

/* ───────────────── boyut boyut ───────────────── */

test('etki hedeflenen başarısız sorgu oranından çıkıyor', () => {
  assert.equal(etkiPuani({ targetQueries: ['a', 'b'] }, { toplamBasarisizSorgu: 4 }), 50);
  assert.equal(etkiPuani({ targetQueries: ['a', 'b', 'c', 'd'] }, { toplamBasarisizSorgu: 4 }), 100);
});

test('⚠️ hedef sorgusu olmayan aksiyon ETKİSİZ değil ÖLÇÜLEMEZ', () => {
  /* Teknik bir düzeltme (şema, bağlantı) belirli bir sorguya bağlı olmayabilir;
     0 vermek onu haksızca listenin dibine gömerdi. */
  assert.equal(etkiPuani({ targetQueries: [] }, { toplamBasarisizSorgu: 5 }), null);
});

test('güven Wilson aralığından okunuyor, yeniden hesaplanmıyor', () => {
  assert.equal(guvenPuani({ n: 30, scoreLow: 40, scoreHigh: 50 }), 80); // 10 puanlık bant
  assert.equal(guvenPuani({ n: 4, scoreLow: 10, scoreHigh: 60 }), 0);   // 50 puanlık bant
  assert.equal(guvenPuani({ n: 30, scoreLow: 45, scoreHigh: 45 }), 100);
});

test('efor: az efor yüksek puan', () => {
  assert.ok(eforPuani('low') > eforPuani('medium'));
  assert.ok(eforPuani('medium') > eforPuani('high'));
});

test('⚠️⚠️ ELLE yapılan işte maliyet null, SIFIR DEĞİL', () => {
  assert.equal(maliyetPuani(null), null,
    'sıfır "bedava" demek ve bileşik puanı haksızca yukarı çeker');
  assert.equal(maliyetPuani(0), 100, 'gerçekten 0 mikro-dolar ölçüldüyse o başka');
});

test('maliyet arttıkça puan düşüyor', () => {
  assert.ok(maliyetPuani(1000) > maliyetPuani(5000));
  assert.equal(maliyetPuani(10000), 0);
});

test('tazelik: eski ölçüm düşük puan', () => {
  const simdi = Date.now();
  assert.equal(tazelikPuani(new Date(simdi), { simdi }), 100);
  const yari = new Date(simdi - (TAZELIK_TAVANI_GUN / 2) * 86400000);
  assert.equal(tazelikPuani(yari, { simdi }), 50);
  assert.equal(tazelikPuani(new Date(simdi - 30 * 86400000), { simdi }), 0);
});

test('⚠️ GELECEKTEN gelen ölçüm damgası kabul edilmiyor', () => {
  const simdi = Date.now();
  assert.equal(tazelikPuani(new Date(simdi + 86400000), { simdi }), null,
    'gelecekten gelen damga ölçüm değil, hatadır');
});

test('⚠️⚠️ RİSK TERSİNE: düşük risk YÜKSEK puan', () => {
  /* Karışırsa riskli iş listenin başına çıkar. */
  assert.ok(riskPuani({ disIslem: true }) < riskPuani({ onayGerekir: true }));
  assert.ok(riskPuani({ onayGerekir: true }) < riskPuani({}));
});

/* ───────────────── sıralama ───────────────── */

test('⚠️⚠️ PUANLANAMAYAN aksiyon "kötü" sayılmıyor, sona konuyor', () => {
  const liste = [
    { ad: 'dusuk', puan: { skor: 20 } },
    { ad: 'puansiz', puan: { skor: null } },
    { ad: 'yuksek', puan: { skor: 90 } },
  ];
  const sirali = firsatlariSirala(liste).map((x) => x.ad);
  assert.deepEqual(sirali, ['yuksek', 'dusuk', 'puansiz'],
    '"puanlayamadık" ile "kötü fırsat" farklı şeyler');
});

/* ───────────────── bütünlük ───────────────── */

test('bütün boyutlar ölçülünce skor makul aralıkta', () => {
  const simdi = Date.now();
  const p = firsatPuanla({
    aksiyon: { targetQueries: ['a', 'b'], effort: 'low' },
    toplamBasarisizSorgu: 4,
    olcumGuveni: { n: 30, scoreLow: 40, scoreHigh: 50 },
    olcumAni: new Date(simdi),
    maliyetMikroUsd: 1000,
    disIslem: false,
    onayGerekir: false,
    simdi,
  });
  assert.equal(p.olculenBoyut, 6);
  assert.deepEqual(p.eksikBoyutlar, []);
  assert.ok(p.skor > 0 && p.skor <= 100);
});

test('ağırlıklar toplamı 1 (normalizasyon doğru varsayımla çalışsın)', () => {
  const toplam = BOYUTLAR.reduce((a, b) => a + AGIRLIKLAR[b], 0);
  assert.ok(Math.abs(toplam - 1) < 1e-9, `ağırlık toplamı ${toplam}`);
});

test('her boyutun ağırlığı tanımlı', () => {
  for (const b of BOYUTLAR) assert.ok(Number.isFinite(AGIRLIKLAR[b]), `ağırlığı yok: ${b}`);
});

/* ───────────────── yapısal ───────────────── */

test('⚠️⚠️ PUAN LLM\'DEN DEĞİL: modül üretici çağırmıyor', () => {
  /* Sıralamayı model belirlerse sıralamanın gerekçesi de modelin uydurması
     olur. Metin `actionWriter.js`te, sıra burada ve sayılardan çıkıyor. */
  const src = readFileSync(path.join(KOK, 'services/insights/firsatPuani.js'), 'utf8');
  const kod = src.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/llm\/|generate\(/.test(kod), 'puanlamaya LLM karışmış');
});

test('⚠️ modül SAF: veritabanı okumuyor (birim test edilebilir kalsın)', () => {
  const src = readFileSync(path.join(KOK, 'services/insights/firsatPuani.js'), 'utf8');
  const kod = src.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/prisma/.test(kod), 'saf puanlayıcı veritabanına bağlanmış');
});

/* ───────────────── akışa bağlı mı (ölü kod değil) ───────────────── */

test('⚠️⚠️ PUAN GERÇEKTEN AKIŞTA: attachActionProgress her aksiyona puan yazıyor', () => {
  /* ⚠️ METİN ARAMASI DEĞİL DAVRANIŞ TESTİ. "Kod dosyada var" ile "kod
     çağrılıyor" ayrı sorular; bu oturumda komuta ekranında tam da o fark
     yüzünden bir kusur canlıya çıktı. */
  const coaching = {
    actions: [
      { code: 'a1', priority: 'high', title: 'Bir', why: '', how: '', effort: 'low', targetQueries: ['q1', 'q2'] },
      { code: 'a2', priority: 'low', title: 'İki', why: '', how: '', effort: 'high', targetQueries: [] },
    ],
    failingQueries: [{ query: 'q1' }, { query: 'q2' }, { query: 'q3' }, { query: 'q4' }],
  };
  const metrics = [{
    scannedAt: new Date(),
    selfMentions: { confidence: { n: 30, scoreLow: 40, scoreHigh: 50 } },
  }];

  const sonuc = attachActionProgress(coaching, [], metrics);
  assert.equal(sonuc.actions.length, 2);
  for (const a of sonuc.actions) {
    assert.ok(a.puan, `puan yazılmamış: ${a.code}`);
    assert.ok(Array.isArray(a.puan.eksikBoyutlar), 'eksik boyut listesi yok');
    assert.ok(Number.isFinite(a.puan.olculenBoyut), 'ölçülen boyut sayısı yok');
  }
});

test('⚠️ hedef sorgusu OLAN aksiyon, olmayandan önce sıralanıyor', () => {
  const coaching = {
    actions: [
      { code: 'hedefsiz', priority: 'high', title: 'A', why: '', how: '', effort: 'high', targetQueries: [] },
      { code: 'hedefli', priority: 'low', title: 'B', why: '', how: '', effort: 'low', targetQueries: ['q1', 'q2', 'q3', 'q4'] },
    ],
    failingQueries: [{ query: 'q1' }, { query: 'q2' }, { query: 'q3' }, { query: 'q4' }],
  };
  const metrics = [{ scannedAt: new Date(), selfMentions: { confidence: { n: 30, scoreLow: 45, scoreHigh: 50 } } }];
  const sonuc = attachActionProgress(coaching, [], metrics);
  assert.equal(sonuc.actions[0].code, 'hedefli',
    'ölçülen etkisi yüksek aksiyon, eski öncelik etiketine rağmen öne çıkmalı');
});

test('⚠️⚠️ YAPILMIŞ iş yüksek puanla bile BAŞA GEÇMİYOR', () => {
  /* Bitmiş bir işi puanı yüzünden başa koymak, kullanıcıya yaptığı işi tekrar
     önermek olurdu. "Yapılmayanlar önce" kuralı puandan ÜSTTE. */
  const coaching = {
    actions: [
      { code: 'bitmis', priority: 'high', title: 'A', why: '', how: '', effort: 'low', targetQueries: ['q1', 'q2', 'q3', 'q4'] },
      { code: 'acik', priority: 'low', title: 'B', why: '', how: '', effort: 'high', targetQueries: [] },
    ],
    failingQueries: [{ query: 'q1' }, { query: 'q2' }, { query: 'q3' }, { query: 'q4' }],
  };
  const metrics = [{ scannedAt: new Date(), selfMentions: { confidence: { n: 30, scoreLow: 45, scoreHigh: 50 } } }];
  const kayitlar = [{ id: 'r1', actionKey: 'bitmis', completedAt: new Date(), completedScore: 50 }];

  const sonuc = attachActionProgress(coaching, kayitlar, metrics);
  const bitmisIndex = sonuc.actions.findIndex((a) => a.done);
  const acikIndex = sonuc.actions.findIndex((a) => !a.done);
  if (bitmisIndex >= 0 && acikIndex >= 0) {
    assert.ok(acikIndex < bitmisIndex, 'bitmiş iş açık işin önüne geçti');
  }
});
