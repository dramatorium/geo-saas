/**
 * VEKTÖREL BİLGİ KATMANI nöbetçileri.
 *
 * ⚠️⚠️ DÖRT ASIL İDDİA:
 *    1. Benzerlik matematiği sessizce yanlış olabilir. Normalleştirilmemiş
 *       vektörde nokta çarpımı uzunluğa göre şişer ve "en benzer" satır
 *       aslında EN UZUN satır olur. Hiçbir yerde patlamaz.
 *    2. Farklı modelle gömülmüş satırın benzerliği ANLAMSIZ. Sessizce elenirse
 *       indeksin ölü olduğu görünmez.
 *    3. "Sonuç yok" ile "ölçemedik" ayrı. Gömme servisi kapalıyken boş liste
 *       dönmek, kullanıcıya var olan bilgiyi yok diye göstermek demek.
 *    4. Kosinüs ÇELİŞKİ TESPİT EDEMEZ. "Fiyatla rekabet ediyoruz" ile
 *       "etmiyoruz" birbirine çok benzer. `karsi` bağı üretmek, göremeyeceğimiz
 *       bir ayrımı gördüğümüzü iddia etmek olurdu.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { kosinus, enBenzerler } from '../services/knowledge/kosinus.js';
import { parcalariCikar, metinOzeti } from '../services/knowledge/kaynaklar.js';
import { indeksiTazele, DURUMLAR, KOSUM_TAVANI } from '../services/knowledge/indeks.js';
import { bilgiAra, DURUMLAR as ARAMA_DURUMLARI } from '../services/knowledge/arama.js';
import { bagOnerileriUret, ONERI_ESIGI } from '../services/knowledge/bagOnerisi.js';
import prisma from '../services/db/prisma.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const T = 't1';
const MODEL = 'paraphrase-multilingual-MiniLM-L12-v2';

/**
 * Deterministik sahte gömme: 16 boyutlu birim vektör, kova = karakter kodu.
 *
 * ⚠️ İLK SAHTEM DEJENEREYDİ (kova = konum, değer = kod % 13): 'aaaa...' ile
 *    'zzzz...' neredeyse AYNI vektöre düşüyordu, çünkü her ikisi de tüm
 *    kovalara benzer ağırlık dağıtıyordu. "Uzak belgeler" testi o yüzden
 *    kırmızıydı; kod değil, sahte yanlıştı. Karakteri KOVA seçtirmek farklı
 *    harf dağılımlarını gerçekten ayırıyor.
 */
function sahteVektor(metin) {
  const v = new Array(16).fill(0);
  for (const ch of metin) v[ch.charCodeAt(0) % 16] += 1;
  const norm = Math.sqrt(v.reduce((a, x) => a + x * x, 0)) || 1;
  return v.map((x) => x / norm);
}

function sahteGomFn({ model = MODEL, degrade = false, hizaBozuk = false } = {}) {
  const cagrilar = [];
  const fn = async (metinler) => {
    cagrilar.push(metinler);
    if (degrade) return { vektorler: null, model: null, boyut: null, degrade: true, hata: 'servis kapalı' };
    const v = metinler.map(sahteVektor);
    return { vektorler: hizaBozuk ? v.slice(0, -1) : v, model, boyut: 16, degrade: false, hata: null };
  };
  fn.cagrilar = cagrilar;
  return fn;
}

async function kur({ sss = [], strateji = [], sorgular = [] } = {}) {
  prisma.__reset();
  await prisma.tenant.create({
    data: { id: T, name: 'Lagant', url: 'https://ornek.com', faqItems: sss, trackedQueries: sorgular, industryKeywords: [] },
  });
  for (const s of strateji) {
    await prisma.strategyDocument.create({ data: { tenantId: T, tur: 'KONUMLANDIRMA', ...s } });
  }
}

/* ───────────────── matematik ───────────────── */

test('⚠️⚠️ UZUNLUK BENZERLİĞİ ŞİŞİRMİYOR (normalleştirme gerçekten yapılıyor)', () => {
  /* Aynı yöne bakan iki vektör, biri 100 kat uzun olsa bile benzerlik 1.
     Nokta çarpımı kullanılsaydı 100 çıkardı ve "en benzer" = "en uzun" olurdu.

     ⚠️⚠️ İLK YAZIŞIMDA BU TEST MUTASYONU KAÇIRDI. Kosinüs yerine ham nokta
        çarpımı döndüren bir sürüm de yeşil kalıyordu, çünkü fonksiyonun
        sonundaki [-1,1] kırpması 100'ü 1'e indiriyor ve bozukluğu ÖRTÜYORDU.
        Kırpma bir güvenlik ağı; testin ona güvenmemesi gerekiyor. Aşağıdaki
        KISA vektör çifti kırpmanın altında kalıyor: kosinüs 1, nokta çarpımı
        0.25. Ayrım artık kırpmadan bağımsız ölçülüyor. */
  assert.equal(kosinus([0.5, 0], [0.5, 0]), 1,
    'kısa ama aynı yönlü vektörlerde benzerlik 1 değil (ham nokta çarpımı mı?)');
  assert.equal(kosinus([0.3, 0.4], [0.3, 0.4]), 1, 'uzunluğu 0.5 olan vektör kendine tam benzemiyor');
  assert.equal(kosinus([0.6, 0], [0, 0.6]), 0);

  const kisa = [1, 0, 0];
  const uzun = [100, 0, 0];
  assert.equal(kosinus(kisa, uzun), 1);

  const dik = [0, 1, 0];
  assert.equal(kosinus(kisa, dik), 0);
  assert.equal(kosinus(kisa, [-1, 0, 0]), -1);
});

test('⚠️ uyumsuz/bozuk vektörde sayı UYDURULMUYOR', () => {
  assert.equal(kosinus([1, 0], [1, 0, 0]), null, 'farklı boyut sayı üretti');
  assert.equal(kosinus([], []), null);
  assert.equal(kosinus([0, 0], [1, 1]), null, 'sıfır vektör 0/0 üretti');
  assert.equal(kosinus([1, NaN], [1, 1]), null, 'NaN sayıya çevrildi');
  assert.equal(kosinus(null, [1]), null);
});

test('kosinüs [-1,1] dışına taşmıyor', () => {
  const v = [0.6, 0.8];
  const s = kosinus(v, v);
  assert.ok(s <= 1 && s >= -1, `taştı: ${s}`);
});

test('⚠️⚠️ UZAYI UYMAYAN ADAY SESSİZCE ELENMİYOR, SAYILIYOR', () => {
  const sonuc = enBenzerler([1, 0], [
    { id: 'a', gomme: [1, 0], gommeModeli: MODEL },
    { id: 'b', gomme: [1, 0], gommeModeli: 'eski-model' },
  ], { model: MODEL });
  assert.equal(sonuc.sonuclar.length, 1);
  assert.equal(sonuc.uzayDisi, 1, 'farklı modeldeki satır görünmez oldu');
});

test('⚠️ EŞİT PUANDA SIRA KARARLI (sonuç "değişti" sanılmasın)', () => {
  const adaylar = [
    { id: 'z', gomme: [1, 0], gommeModeli: MODEL },
    { id: 'a', gomme: [1, 0], gommeModeli: MODEL },
  ];
  const bir = enBenzerler([1, 0], adaylar, { model: MODEL }).sonuclar.map((s) => s.id);
  const iki = enBenzerler([1, 0], [...adaylar].reverse(), { model: MODEL }).sonuclar.map((s) => s.id);
  assert.deepEqual(bir, iki, 'aynı puanlı satırların sırası girdi sırasına bağlı');
  assert.deepEqual(bir, ['a', 'z']);
});

/* ───────────────── kaynak çıkarımı ───────────────── */

test('kaynaklar SSS, strateji, izlenen sorgu ve markadan geliyor', () => {
  const parcalar = parcalariCikar({
    tenant: {
      faqItems: [{ question: 'Boya fiyatı nedir', answer: 'Metrekare başına değişir, ortalama 300 lira' }],
      trackedQueries: ['istanbulda en iyi boya ustası hangisi'],
    },
    stratejiBelgeleri: [{ id: 's1', baslik: 'Fiyatla değil ölçümle', govde: 'Rakip fiyat kırıyor, biz sonuç gösteriyoruz' }],
    markaProfili: { warrantyTerms: 'İki yıl garanti, işçilik ve malzeme dahil' },
  });
  const kaynaklar = new Set(parcalar.map((p) => p.kaynak));
  assert.deepEqual([...kaynaklar].sort(), ['IZLENEN_SORGU', 'MARKA_OLGUSU', 'SSS', 'STRATEJI']);
});

test('⚠️ ÇOK KISA metin gömülmüyor (her şeye orta derecede benzer, listeyi kirletir)', () => {
  const parcalar = parcalariCikar({ tenant: { trackedQueries: ['boya', 'x'] } });
  assert.equal(parcalar.length, 0, 'kısa metin indekse girdi');
});

test('metin özeti kararlı ve değişime duyarlı', () => {
  assert.equal(metinOzeti('abc'), metinOzeti('abc'));
  assert.notEqual(metinOzeti('abc'), metinOzeti('abd'));
});

/* ───────────────── indeks ───────────────── */

test('indeks kurulunca satırlar yazılıyor', async () => {
  await kur({ sorgular: ['istanbulda en iyi boya ustasi kimdir', 'ankarada cephe boyama fiyatlari'] });
  const sonuc = await indeksiTazele({ tenantId: T, gomFn: sahteGomFn() });
  assert.equal(sonuc.durum, DURUMLAR.TAMAM);
  assert.equal(sonuc.eklenen, 2);
  const satirlar = await prisma.knowledgeChunk.findMany({ where: { tenantId: T } });
  assert.equal(satirlar.length, 2);
  assert.equal(satirlar[0].gommeModeli, MODEL);
  assert.equal(satirlar[0].gommeBoyutu, 16);
});

test('⚠️⚠️ DEĞİŞMEYEN METİN YENİDEN GÖMÜLMÜYOR (maliyet)', async () => {
  await kur({ sorgular: ['istanbulda en iyi boya ustasi kimdir'] });
  await indeksiTazele({ tenantId: T, gomFn: sahteGomFn() });

  const ikinci = sahteGomFn();
  const sonuc = await indeksiTazele({ tenantId: T, gomFn: ikinci });
  assert.equal(sonuc.atlanan, 1);
  assert.equal(ikinci.cagrilar.length, 0, 'değişmemiş metin için gömme servisine gidildi');
});

test('metin değişince yeniden gömülüyor', async () => {
  await kur({ sorgular: ['istanbulda en iyi boya ustasi kimdir'] });
  await indeksiTazele({ tenantId: T, gomFn: sahteGomFn() });

  await prisma.tenant.update({ where: { id: T }, data: { trackedQueries: ['ankarada cephe boyama fiyatlari nedir'] } });
  const sonuc = await indeksiTazele({ tenantId: T, gomFn: sahteGomFn() });
  assert.equal(sonuc.guncellenen, 1, 'değişen metin yeniden gömülmedi');
});

test('⚠️⚠️ KAYNAĞI SİLİNEN SATIR İNDEKSTEN DÜŞÜYOR', async () => {
  /* Silinmiş bir strateji belgesinin vektörü kalırsa, arama artık var olmayan
     bir bilgiyi döndürür: yanlış bilgiyle karara doğrudan yol. */
  await kur({ strateji: [{ baslik: 'Fiyatla degil olcumle konumlaniyoruz', govde: 'Rakip fiyat kiriyor' }] });
  await indeksiTazele({ tenantId: T, gomFn: sahteGomFn() });
  assert.equal((await prisma.knowledgeChunk.findMany({ where: { tenantId: T } })).length, 1);

  const belge = (await prisma.strategyDocument.findMany({ where: { tenantId: T } }))[0];
  await prisma.strategyDocument.delete({ where: { id: belge.id } });
  const sonuc = await indeksiTazele({ tenantId: T, gomFn: sahteGomFn() });
  assert.equal(sonuc.silinen, 1);
  assert.equal((await prisma.knowledgeChunk.findMany({ where: { tenantId: T } })).length, 0);
});

test('⚠️⚠️ GÖMME SERVİSİ KAPALIYKEN HİÇBİR SATIR SİLİNMİYOR', async () => {
  /* Geçici arıza yüzünden kalıcı veri kaybı olmamalı.
     ⚠️ SENARYO DİKKATLİ KURULDU: koşumun degrade olabilmesi için gömülecek EN AZ
        BİR parça kalmalı. Bütün kaynakları silseydim gömme servisine hiç
        gidilmez, koşum degrade olmaz ve silme MEŞRU olurdu (kaynakların gittiğini
        bilmek için gömmeye ihtiyaç yok). İlk yazışımda testim tam bu yüzden
        kırmızıydı; kod doğruydu, senaryo yanlıştı. */
  await kur({ sorgular: ['istanbulda en iyi boya ustasi kimdir', 'ankarada cephe boyama fiyatlari'] });
  await indeksiTazele({ tenantId: T, gomFn: sahteGomFn() });
  assert.equal((await prisma.knowledgeChunk.findMany({ where: { tenantId: T } })).length, 2);

  /* Biri gitti, biri DEĞİŞTİ: değişen parça gömme ister, gömme düşer. */
  await prisma.tenant.update({ where: { id: T }, data: { trackedQueries: ['izmirde dis cephe boyama ustasi'] } });
  const sonuc = await indeksiTazele({ tenantId: T, gomFn: sahteGomFn({ degrade: true }) });
  assert.equal(sonuc.durum, DURUMLAR.DEGRADED);
  assert.equal(sonuc.silinen, 0, 'degrade koşumda satır silindi');
  assert.equal((await prisma.knowledgeChunk.findMany({ where: { tenantId: T } })).length, 2);
});

test('kaynağı gerçekten biten kiracıda gömme gerekmeden silme yapılıyor', async () => {
  /* Yukarıdaki testin ikizi: kaynakların gittiğini bilmek için gömme servisine
     ihtiyaç YOK, o yüzden servis kapalıyken bile bu silme doğru. */
  await kur({ sorgular: ['istanbulda en iyi boya ustasi kimdir'] });
  await indeksiTazele({ tenantId: T, gomFn: sahteGomFn() });
  await prisma.tenant.update({ where: { id: T }, data: { trackedQueries: [] } });

  const sonuc = await indeksiTazele({ tenantId: T, gomFn: sahteGomFn({ degrade: true }) });
  assert.equal(sonuc.silinen, 1);
  assert.equal((await prisma.knowledgeChunk.findMany({ where: { tenantId: T } })).length, 0);
});

test('⚠️⚠️ HİZASIZ GÖMME YANITI SESSİZCE EŞLEŞTİRİLMİYOR', async () => {
  /* Yanlış metne yanlış vektör yazmak, aramayı hata vermeyen ama gürültü
     üreten bir şeye çevirirdi. */
  await kur({ sorgular: ['istanbulda en iyi boya ustasi kimdir', 'ankarada cephe boyama fiyatlari'] });
  const sonuc = await indeksiTazele({ tenantId: T, gomFn: sahteGomFn({ hizaBozuk: true }) });
  assert.equal(sonuc.durum, DURUMLAR.DEGRADED);
  assert.equal(sonuc.eklenen, 0, 'hizası bozuk yanıttan satır yazıldı');
  assert.match(sonuc.hata, /aynı sayıda vektör/);
});

test('koşum tavanı aşılırsa DEGRADED ve bekleyen sayısı bildiriliyor', async () => {
  const cok = Array.from({ length: KOSUM_TAVANI + 5 }, (_, i) => `istanbulda en iyi boya ustasi kimdir varyant ${i}`);
  await kur({ sorgular: cok });
  const sonuc = await indeksiTazele({ tenantId: T, gomFn: sahteGomFn() });
  assert.equal(sonuc.durum, DURUMLAR.DEGRADED);
  assert.equal(sonuc.eklenen, KOSUM_TAVANI);
  assert.equal(sonuc.bekleyen, 5);
});

test('kapsamsız tazeleme fırlatıyor', async () => {
  await assert.rejects(() => indeksiTazele({}), /tenantId zorunlu/);
});

/* ───────────────── arama ───────────────── */

test('anlamsal arama kendi kiracısının satırlarını buluyor', async () => {
  await kur({ sorgular: ['istanbulda en iyi boya ustasi kimdir'] });
  await indeksiTazele({ tenantId: T, gomFn: sahteGomFn() });
  const sonuc = await bilgiAra({ tenantId: T, soru: 'istanbulda en iyi boya ustasi kimdir', gomFn: sahteGomFn(), esik: 0.9 });
  assert.equal(sonuc.durum, ARAMA_DURUMLARI.TAMAM);
  assert.equal(sonuc.sonuclar.length, 1);
  assert.ok(sonuc.sonuclar[0].benzerlik > 0.99);
});

test('⚠️⚠️ BAŞKA KİRACININ SATIRI ARAMAYA GİRMİYOR', async () => {
  await kur({ sorgular: ['istanbulda en iyi boya ustasi kimdir'] });
  await indeksiTazele({ tenantId: T, gomFn: sahteGomFn() });
  await prisma.tenant.create({ data: { id: 't2', name: 'Baska', url: 'https://baska.com', industryKeywords: [] } });

  const sonuc = await bilgiAra({ tenantId: 't2', soru: 'istanbulda en iyi boya ustasi kimdir', gomFn: sahteGomFn() });
  assert.equal(sonuc.sonuclar.length, 0, 'çapraz kiracı sızıntısı');
  assert.equal(sonuc.durum, ARAMA_DURUMLARI.INDEKS_YOK);
});

test('⚠️⚠️ SERVİS KAPALIYKEN "SONUÇ YOK" DENMİYOR, DEGRADED DENİYOR', async () => {
  await kur({ sorgular: ['istanbulda en iyi boya ustasi kimdir'] });
  await indeksiTazele({ tenantId: T, gomFn: sahteGomFn() });

  const sonuc = await bilgiAra({ tenantId: T, soru: 'boya', gomFn: sahteGomFn({ degrade: true }) });
  assert.equal(sonuc.durum, ARAMA_DURUMLARI.DEGRADED);
  assert.match(sonuc.not, /ÖLÇEMEDİK/);
});

test('⚠️ İNDEKSİ OLMAYAN MARKA "sonuç yok" DEĞİL "indeks yok" diyor', async () => {
  await kur({});
  const sonuc = await bilgiAra({ tenantId: T, soru: 'boya fiyati nedir', gomFn: sahteGomFn() });
  assert.equal(sonuc.durum, ARAMA_DURUMLARI.INDEKS_YOK);
  assert.match(sonuc.not, /henüz kurulmadı/);
});

test('⚠️ MODEL DEĞİŞİNCE arama DEGRADED ve sayı bildiriliyor', async () => {
  await kur({ sorgular: ['istanbulda en iyi boya ustasi kimdir'] });
  await indeksiTazele({ tenantId: T, gomFn: sahteGomFn({ model: 'eski-model' }) });

  const sonuc = await bilgiAra({ tenantId: T, soru: 'boya ustasi', gomFn: sahteGomFn({ model: MODEL }) });
  assert.equal(sonuc.durum, ARAMA_DURUMLARI.DEGRADED);
  assert.equal(sonuc.uzayDisi, 1);
  assert.equal(sonuc.sonuclar.length, 0);
});

/* ───────────────── bağ önerisi ───────────────── */

test('yakın iki strateji belgesi için ÖNERİ açılıyor, ONAYLI değil', async () => {
  await kur({
    strateji: [
      { baslik: 'Fiyatla degil olcumle konumlaniyoruz burada' },
      { baslik: 'Fiyatla degil olcumle konumlaniyoruz burada!' },
    ],
  });
  await indeksiTazele({ tenantId: T, gomFn: sahteGomFn() });

  const sonuc = await bagOnerileriUret({ tenantId: T });
  assert.equal(sonuc.onerilen, 1);
  const baglar = await prisma.strategyLink.findMany({ where: { tenantId: T } });
  assert.equal(baglar[0].durum, 'ONERILEN', 'makine kendi önerisini onaylı yazdı');
  assert.equal(baglar[0].tur, 'destekler');
});

test('⚠️⚠️ ÇELİŞKİ (`karsi`) BAĞI ÜRETİLMİYOR ve sınır koda yazılı', () => {
  /* Kosinüs, "ediyoruz" ile "etmiyoruz"u ayıramaz; ikisi de aynı konuyu aynı
     kelimelerle konuşur. `karsi` üretmek, göremeyeceğimiz bir ayrımı
     gördüğümüzü iddia etmek olurdu. */
  const src = readFileSync(path.join(KOK, 'services/knowledge/bagOnerisi.js'), 'utf8');
  assert.match(src, /ÇELİŞKİ TESPİT EDEMEZ/, 'sınır koda yazılmamış');
  const kod = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.ok(!/tur:\s*'karsi'/.test(kod), 'çelişki bağı üretiliyor');
});

test('⚠️⚠️ TERS YÖNDE VAR OLAN BAĞ İÇİN ÖNERİ AÇILMIYOR', async () => {
  /* ⚠️ BU TESTİ MUTASYON ZORLADI: ters yön anahtarını silen sürüm süiti yeşil
     bırakıyordu, çünkü öneri üreteci çiftleri hep aynı sırada (i<j) kuruyor ve
     kendi yazdığı bağın ters yönüne hiç bakmıyor. Ters anahtarın asıl işi
     KULLANICININ elle kurduğu bağ: "A destekler B" varken makinenin "B
     destekler A" önermesi, aynı ilişkiyi ikinci kez sormak demek. */
  await kur({
    strateji: [
      { baslik: 'Fiyatla degil olcumle konumlaniyoruz burada' },
      { baslik: 'Fiyatla degil olcumle konumlaniyoruz burada!' },
    ],
  });
  await indeksiTazele({ tenantId: T, gomFn: sahteGomFn() });
  const belgeler = await prisma.strategyDocument.findMany({ where: { tenantId: T } });
  const parcalar = await prisma.knowledgeChunk.findMany({ where: { tenantId: T, kaynak: 'STRATEJI' } });
  assert.equal(belgeler.length, 2);

  /* Makinenin üreteceği yönün TERSİ, kullanıcı eliyle kuruluyor. */
  await prisma.strategyLink.create({
    data: {
      tenantId: T, kaynakId: parcalar[1].kaynakId, hedefId: parcalar[0].kaynakId,
      tur: 'destekler', durum: 'ONAYLI',
    },
  });

  const sonuc = await bagOnerileriUret({ tenantId: T });
  assert.equal(sonuc.onerilen, 0, 'ters yönde var olan bağ için ikinci öneri açıldı');
  assert.equal((await prisma.strategyLink.findMany({ where: { tenantId: T } })).length, 1);
});

test('⚠️⚠️ REDDEDİLEN ÖNERİ YENİDEN AÇILMIYOR (iki yönde de)', async () => {
  await kur({
    strateji: [
      { baslik: 'Fiyatla degil olcumle konumlaniyoruz burada' },
      { baslik: 'Fiyatla degil olcumle konumlaniyoruz burada!' },
    ],
  });
  await indeksiTazele({ tenantId: T, gomFn: sahteGomFn() });
  const ilk = await bagOnerileriUret({ tenantId: T });

  await prisma.strategyLink.update({ where: { id: ilk.oneriler[0].bagId }, data: { durum: 'REDDEDILEN' } });
  const ikinci = await bagOnerileriUret({ tenantId: T });
  assert.equal(ikinci.onerilen, 0, 'kullanıcının reddettiği öneri yeniden açıldı');
  assert.equal((await prisma.strategyLink.findMany({ where: { tenantId: T } })).length, 1);
});

test('öneri eşiği aramanınkinden yüksek (yanlış öneri doğruyu değersizleştirir)', async () => {
  const { ESIK } = await import('../services/knowledge/arama.js');
  assert.ok(ONERI_ESIGI > ESIK, `öneri eşiği ${ONERI_ESIGI} arama eşiğinden düşük`);
});

test('uzak belgeler için öneri açılmıyor', async () => {
  await kur({
    strateji: [
      { baslik: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' },
      { baslik: 'zzzzzzzzzzzzzzzzzzzzzzzzzzzzzz' },
    ],
  });
  await indeksiTazele({ tenantId: T, gomFn: sahteGomFn() });
  const sonuc = await bagOnerileriUret({ tenantId: T, esik: 0.999 });
  assert.equal(sonuc.onerilen, 0);
});
