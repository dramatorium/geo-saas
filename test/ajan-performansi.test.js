/**
 * AJAN PERFORMANSI + KADEMELİ AÇILIŞ nöbetçileri (Faz 7 · katalog N).
 *
 * ⚠️⚠️ DÖRT ASIL İDDİA:
 *    1. KÜÇÜK ÖRNEKLEMDE ORAN GÖSTERİLMİYOR. İki koşumun biri düştüğünde
 *       "%50 başarısızlık" yazmak olmayan bir örüntü uydurmaktır ve kullanıcı
 *       çalışan bir otomasyonu kapatır.
 *    2. `DEGRADED` NE BAŞARI NE BAŞARISIZLIK. Ayrı kova.
 *    3. ÖLÇÜLEMEYEN MALİYET 0 SAYILMIYOR; ortalama, ölçülebilenlere bölünüyor.
 *    4. KADEMELİ AÇILIŞ DETERMİNİSTİK. Rastgele yüzde, aynı hesabı bir istekte
 *       içeride bir istekte dışarıda bırakır: özellik yanıp söner.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { ajanPerformansi, oran, EN_AZ_ORNEK, PENCERE_GUN } from '../services/analytics/ajanPerformansi.js';
import { bayrakAcik, bayrakDurumu, yuzdeleriCoz, kova, BAYRAKLAR } from '../services/ozellikBayragi.js';
import prisma from '../services/db/prisma.js';

const W = 'w1';

async function kosum({ ajanAdi = 'sss-tazeleme', durum = 'COMPLETED', maliyet = 100, i = 0, gun = 0 }) {
  return prisma.agentRun.create({
    data: {
      ajanAdi, ajanSurumu: 1, izlemId: `iz-${i}-${Math.random()}`, workspaceId: W,
      durum, maliyetMikroUsd: maliyet, butceOlculemedi: maliyet === null,
      createdAt: new Date(Date.now() - gun * 24 * 3600 * 1000),
    },
  });
}

async function onay({ ajanAdi = 'sss-tazeleme', durum = 'BEKLIYOR' }) {
  return prisma.ajanOnayi.create({
    data: {
      ajanAdi, ajanSurumu: 1, workspaceId: W, ozet: 'test', durum,
      sonKullanma: new Date(Date.now() + 3600 * 1000),
    },
  });
}

/* ───────────────── küçük örneklem ───────────────── */

test('⚠️⚠️ EŞİĞİN ALTINDA ORAN GÖSTERİLMİYOR', () => {
  assert.equal(oran(1, 2), null, 'iki örnekten oran üretildi');
  assert.equal(oran(1, EN_AZ_ORNEK), 1 / EN_AZ_ORNEK);
  assert.equal(oran(NaN, 10), null);
});

test('⚠️⚠️ İKİ KOŞUMDAN "%50 BAŞARISIZLIK" ÇIKMIYOR', async () => {
  prisma.__reset();
  await kosum({ durum: 'FAILED', i: 1 });
  await kosum({ durum: 'COMPLETED', i: 2 });
  const p = await ajanPerformansi({ workspaceId: W });
  assert.equal(p.ajanlar[0].kosum, 2);
  assert.equal(p.ajanlar[0].basarisizlikOrani, null, 'iki koşumdan oran uyduruldu');
});

/* ───────────────── DEGRADED ayrı ───────────────── */

test('⚠️⚠️ DEGRADED NE BAŞARIYA NE BAŞARISIZLIĞA KATILIYOR', async () => {
  prisma.__reset();
  for (let i = 0; i < 6; i += 1) await kosum({ durum: 'DEGRADED', i });
  for (let i = 6; i < 10; i += 1) await kosum({ durum: 'COMPLETED', i });
  const a = (await ajanPerformansi({ workspaceId: W })).ajanlar[0];
  assert.equal(a.eksik, 6);
  assert.equal(a.tamamlanan, 4);
  assert.equal(a.basarisiz, 0);
  assert.equal(a.basarisizlikOrani, 0, 'eksik koşumlar başarısızlığa katıldı');
  assert.equal(a.eksikOrani, 0.6);
});

/* ───────────────── maliyet dürüstlüğü ───────────────── */

test('⚠️⚠️ ÖLÇÜLEMEYEN MALİYET ORTALAMAYI AŞAĞI ÇEKMİYOR', async () => {
  prisma.__reset();
  for (let i = 0; i < 5; i += 1) await kosum({ maliyet: 1000, i });
  for (let i = 5; i < 10; i += 1) await kosum({ maliyet: null, i });
  const a = (await ajanPerformansi({ workspaceId: W })).ajanlar[0];
  assert.equal(a.olculemeyenMaliyet, 5);
  assert.equal(a.ortalamaMaliyetMikroUsd, 1000, 'ölçülemeyen koşumlar bedava sayıldı');
});

test('⚠️ hiç ölçülemiyorsa ortalama 0 DEĞİL null', async () => {
  prisma.__reset();
  for (let i = 0; i < 5; i += 1) await kosum({ maliyet: null, i });
  const a = (await ajanPerformansi({ workspaceId: W })).ajanlar[0];
  assert.equal(a.ortalamaMaliyetMikroUsd, null, 'ölçülemeyen maliyet 0 gösterildi');
});

/* ───────────────── kabul oranı ───────────────── */

test('⚠️⚠️ BEKLEYEN ÖNERİ "REDDEDİLMİŞ" SAYILMIYOR', async () => {
  /* Kararı olmayan bir öneriyi paydaya katmak, kabul oranını sürekli düşük
     gösterir ve otomasyon işe yaramıyor sanılır. */
  prisma.__reset();
  for (let i = 0; i < 5; i += 1) await onay({ durum: 'ONAYLANDI' });
  for (let i = 0; i < 20; i += 1) await onay({ durum: 'BEKLIYOR' });
  const a = (await ajanPerformansi({ workspaceId: W })).ajanlar[0];
  assert.equal(a.kabulOrani, 1, 'bekleyen öneriler kabul oranını düşürdü');
  assert.equal(a.onerilen, 25);
});

test('süresi dolan öneri paydaya giriyor (karar verilmemiş sayılmaz)', async () => {
  prisma.__reset();
  for (let i = 0; i < 3; i += 1) await onay({ durum: 'ONAYLANDI' });
  for (let i = 0; i < 3; i += 1) await onay({ durum: 'SURESI_DOLDU' });
  const a = (await ajanPerformansi({ workspaceId: W })).ajanlar[0];
  assert.equal(a.kabulOrani, 0.5);
});

/* ───────────────── kapsam ve pencere ───────────────── */

test('⚠️⚠️ BAŞKA ÇALIŞMA ALANININ KOŞUMU SAYILMIYOR', async () => {
  prisma.__reset();
  await prisma.agentRun.create({
    data: { ajanAdi: 'x', ajanSurumu: 1, izlemId: 'i9', workspaceId: 'w2', durum: 'FAILED' },
  });
  const p = await ajanPerformansi({ workspaceId: W });
  assert.equal(p.ajanlar.length, 0, 'çapraz çalışma alanı koşumu sızdı');
});

test('⚠️ pencere dışındaki koşum sayılmıyor', async () => {
  prisma.__reset();
  await kosum({ i: 1, gun: PENCERE_GUN + 5 });
  assert.equal((await ajanPerformansi({ workspaceId: W })).ajanlar.length, 0);
});

test('⚠️⚠️ SINIR AÇIKÇA YAZILI: "ne yaptı" ≠ "ne işe yaradı"', async () => {
  prisma.__reset();
  const p = await ajanPerformansi({ workspaceId: W });
  assert.match(p.not, /NE YAPTIĞINI/);
  assert.match(p.not, /ne işe yaradığını değil/);
});

test('kapsamsız çağrı fırlatıyor', async () => {
  await assert.rejects(() => ajanPerformansi({}), /workspaceId zorunlu/);
});

/* ───────────────── kademeli açılış ───────────────── */

test('⚠️⚠️ KARAR DETERMİNİSTİK (özellik yanıp sönmüyor)', () => {
  const y = new Map([[BAYRAKLAR.KIRMIZI_TAKIM, 50]]);
  const ilk = bayrakAcik(BAYRAKLAR.KIRMIZI_TAKIM, 'ws-abc', { yuzdeler: y });
  for (let i = 0; i < 20; i += 1) {
    assert.equal(bayrakAcik(BAYRAKLAR.KIRMIZI_TAKIM, 'ws-abc', { yuzdeler: y }), ilk,
      'aynı hesap için karar değişti');
  }
});

test('⚠️⚠️ BAYRAK ADI HASH\'E GİRİYOR (aynı %10 hep aynı hesaplar olmasın)', () => {
  /* Yalnız kimliği hash'lemek, her yeni özelliğin AYNI kobay grubuna açılması
     demekti. */
  const kimlik = 'ws-abc';
  const a = kova(BAYRAKLAR.KIRMIZI_TAKIM, kimlik);
  const b = kova(BAYRAKLAR.SENTETIK_KITLE, kimlik);
  assert.notEqual(a, b, 'iki farklı bayrak aynı kovayı veriyor');
});

test('0 ve 100 uçları kesin', () => {
  /* ⚠️ Eskiden `BILGI_KATMANI` kullanılıyordu; o bayrak 09-06'da kayıttan
     çıkarıldı çünkü kod tabanında hiçbir tüketicisi yoktu ve işletmeci onu bir
     kontrol sanıyordu (`test/bayrak-tuketicisi.test.js`). */
  const kapali = new Map([[BAYRAKLAR.SENTETIK_KITLE, 0]]);
  const acik = new Map([[BAYRAKLAR.SENTETIK_KITLE, 100]]);
  for (const k of ['a', 'b', 'c', 'd']) {
    assert.equal(bayrakAcik(BAYRAKLAR.SENTETIK_KITLE, k, { yuzdeler: kapali }), false);
    assert.equal(bayrakAcik(BAYRAKLAR.SENTETIK_KITLE, k, { yuzdeler: acik }), true);
  }
});

test('⚠️⚠️ BOZUK YAPILANDIRMA "KAPALI" SAYILIYOR, "HERKESE AÇIK" DEĞİL', () => {
  const y = yuzdeleriCoz('KIRMIZI_TAKIM=abc,KAYITSIZ=999,SENTETIK_KITLE=-5');
  assert.equal(y.get('KIRMIZI_TAKIM'), 0);
  assert.equal(y.get('KAYITSIZ'), 0, '100 üstü değer herkese açık sayıldı');
  assert.equal(y.get('SENTETIK_KITLE'), 0);
});

test('⚠️ KAYITLI OLMAYAN BAYRAK SESSİZCE "KAPALI" DÖNMÜYOR, FIRLATIYOR', () => {
  /* Yazım hatası sessizce kapalı dönerse, açılmış sanılan bir özellik hiç
     açılmaz ve kimse fark etmez. */
  assert.throws(() => bayrakAcik('YAZIM_HATASI', 'ws'), /Kayıtlı olmayan/);
});

test('⚠️ kimliksiz çağrı kapalı (kademeli açılış anlamsızlaşmasın)', () => {
  const y = new Map([[BAYRAKLAR.KIRMIZI_TAKIM, 50]]);
  assert.equal(bayrakAcik(BAYRAKLAR.KIRMIZI_TAKIM, null, { yuzdeler: y }), false);
});

test('yüzde dağılımı kabaca isabetli (10 için %5-%18 arası)', () => {
  const y = new Map([[BAYRAKLAR.KIRMIZI_TAKIM, 10]]);
  let acik = 0;
  for (let i = 0; i < 1000; i += 1) {
    if (bayrakAcik(BAYRAKLAR.KIRMIZI_TAKIM, `ws-${i}`, { yuzdeler: y })) acik += 1;
  }
  assert.ok(acik >= 50 && acik <= 180, `dağılım bozuk: 1000 hesaptan ${acik}`);
});

test('bayrak durumu tüm kayıtlı bayrakları listeliyor', () => {
  const d = bayrakDurumu({ yuzdeler: new Map() });
  assert.equal(d.length, Object.keys(BAYRAKLAR).length);
  for (const b of d) assert.equal(b.yuzde, 0);
});
