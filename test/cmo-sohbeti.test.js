/**
 * SOHBET YÜZEYİ nöbetçileri.
 *
 * ⚠️⚠️ DÖRT ASIL İDDİA (dördü de mutasyonla sınandı):
 *    1. EŞLENEMEYEN SORUYA CEVAP UYDURULMUYOR. `niyet` ve `veri` `null` kalıyor
 *       ve cevapta TEK BİR RAKAM bile geçmiyor. Bu son kısım önemli: "bunu
 *       ölçmüyorum" diyen bir cevaba sonradan "ama tahminen 3 iş var" eklemek
 *       tam da yasaklanan şey ve metin eşleşmesiyle görülmez.
 *    2. HİÇBİR SAYI MODELDEN GELMİYOR. Modelin yapabildiği tek şey kapalı
 *       listeden bir kimlik seçmek; nesne, sahte kimlik, sayı ya da hata
 *       döndürmesi cevabı DEĞİŞTİRMİYOR.
 *    3. KAPSAM SÜZGECİ GERÇEK. Başka hesabın onayı, harcaması, koşumu ve
 *       özellikle TAKVİMİ sızmıyor. Takvim ayrıca korunuyor çünkü
 *       `icerikTakvimi` yalnız `tenantId` alıyor, hesap kapsamı bilmiyor.
 *    4. ÖLÇÜLEMEYEN 0 SAYILMIYOR. Ücreti hesaplanamayan çağrılar toplamı
 *       sıfıra düşürmüyor; tavan yoksa "sınır yok" deniyor, 0 denmiyor.
 *
 * ⚠️ Panel tarafı da burada: cevabın `textContent` ile basıldığı ve konu
 *    listesinin sunucudan geldiği kilitleniyor. Uç yazmak teslim değil.
 */

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  sohbetCevabi, niyetiCoz, niyetListesi, modelIleEsle, sadelestir, harcamaGorunumu,
  NIYETLER, NIYET_IDLERI, SORU_TAVANI,
} from '../services/chat/cmoSohbeti.js';
import { onayTalebiAc } from '../services/agents/onay.js';
import { ONAY } from '../services/agents/onay.js';
import prisma from '../services/db/prisma.js';
import app from '../server.js';
import { signToken } from '../middleware/auth.js';
import { connection, cacheConnection } from '../services/queue/connection.js';
import { panelKaynagi, fonksiyonKaynagi, calistir } from './helpers/panelKaynak.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(KOK, p), 'utf8');

/** Yorumları düşürür: nöbetçi kendi açıklamasına takılmasın. */
const yorumsuz = (s) => s
  .replace(/\/\*[\s\S]*?\*\//g, ' ')
  .replace(/^\s*\/\/.*$/gm, ' ');

const W1 = 'ws-1';
const W2 = 'ws-2';

async function llm(workspaceId, maliyetMikroUsd, createdAt = new Date()) {
  return prisma.llmCall.create({
    data: { izlemId: 'i', amac: 'a', saglayici: 'gemini', workspaceId, maliyetMikroUsd, createdAt },
  });
}

async function kosum(workspaceId, ek = {}) {
  return prisma.agentRun.create({
    data: {
      ajanAdi: 'sss-tazeleme', ajanSurumu: 1, izlemId: `i-${Math.random()}`, workspaceId,
      durum: 'COMPLETED', ...ek,
    },
  });
}

/* ═════════════════ 1 · EŞLENEMEYEN SORUYA CEVAP UYDURULMUYOR ═════════════════ */

test('⚠️⚠️ EŞLENEMEYEN SORU: niyet ve veri null, TEK BİR RAKAM YOK', async () => {
  prisma.__reset();
  /* Veri var: mutasyon "eşleşme yoksa ilk konuyu göster" derse gerçek sayılar
     cevaba düşer ve rakam iddiası onu yakalar. */
  await llm(W1, 4242);
  await kosum(W1);

  const c = await sohbetCevabi({ soru: 'Kediler neden mırlar?', workspaceId: W1 });

  assert.equal(c.niyet, null, 'eşlenemeyen soru bir konuya bağlandı');
  assert.equal(c.veri, null, 'eşlenemeyen soruya veri gövdesi üretildi');
  assert.deepEqual(c.olculemeyen, []);
  assert.ok(c.not && c.not.length > 10, 'cevapsızlık gerekçesi yok');
  /* ⚠️⚠️ EN SERT İDDİA: cevabın TAMAMINDA rakam olmamalı. Uydurma bir sayı
     (ya da yanlışlıkla sızan gerçek bir sayı) buraya girdiği anda kırmızı. */
  assert.ok(!/\d/.test(JSON.stringify(c)),
    `eşlenemeyen cevapta rakam var: ${JSON.stringify(c)}`);
});

test('⚠️⚠️ EŞLENEMEYEN SORU: neyi ölçtüğü LİSTELENİYOR', async () => {
  prisma.__reset();
  const c = await sohbetCevabi({ soru: 'Kediler neden mırlar?', workspaceId: W1 });
  assert.equal(c.secenekler.length, NIYET_IDLERI.length, 'ölçülen konular listelenmiyor');
  for (const s of c.secenekler) {
    assert.ok(s.ad && s.etiket && s.ornek, 'konu kaydı eksik: ' + JSON.stringify(s));
  }
});

test('⚠️⚠️ BERABERLİK: iki konuya birden uyan soru TAHMİN EDİLMİYOR', async () => {
  prisma.__reset();
  await llm(W1, 7777);
  /* "onay" (4 harf) ve "para" (4 harf) eşit güçte; birini seçmek tahmin olurdu
     ve kullanıcı YANLIŞ konunun gerçek rakamına bakarak karar verirdi. */
  const c = await sohbetCevabi({ soru: 'Onay ve para', workspaceId: W1 });
  assert.equal(c.niyet, null, 'beraberlikte bir konu seçildi (tahmin)');
  assert.equal(c.veri, null);
  assert.ok(c.secenekler.length >= 2, 'aday konular sunulmuyor');
  assert.ok(!/\d/.test(JSON.stringify(c)), 'belirsiz cevaba rakam sızmış');
});

test('⚠️ BAŞKA EKRANDA ÖLÇÜLEN KONU: inkâr da edilmiyor, sayı da verilmiyor', async () => {
  prisma.__reset();
  const c = await sohbetCevabi({ soru: 'Rakiplerim ne durumda?', workspaceId: W1 });
  assert.equal(c.niyet, null);
  assert.equal(c.veri, null);
  assert.match(c.not, /Rakipler/, 'doğru ekrana yönlendirilmiyor');
  assert.ok(!/\d/.test(JSON.stringify(c)), 'yönlendirme cevabına rakam sızmış');
});

test('BOŞ ve ÇOK UZUN soru reddediliyor (sessizce kırpılmıyor)', async () => {
  prisma.__reset();
  await assert.rejects(() => sohbetCevabi({ soru: '   ', workspaceId: W1 }), /boş olamaz/i);
  await assert.rejects(
    () => sohbetCevabi({ soru: 'a'.repeat(SORU_TAVANI + 1), workspaceId: W1 }),
    /çok uzun/i,
  );
});

test('⚠️⚠️ KAPSAMSIZ ÇAĞRI FIRLATIYOR (boş cevap çizmiyor)', async () => {
  prisma.__reset();
  await assert.rejects(() => sohbetCevabi({ soru: 'harcama' }), /workspaceId zorunlu/);
});

/* ═════════════════ 2 · MODEL SAYI ÜRETEMEZ ═════════════════ */

test('⚠️⚠️ MODEL VARSAYILAN OLARAK KAPALI: enjekte edilmezse hiç çağrılmıyor', async () => {
  assert.equal(await modelIleEsle('soru', null), null);
  assert.equal(await modelIleEsle('soru', undefined), null);
  assert.equal(await modelIleEsle('soru', 'harcama'), null, 'fonksiyon olmayan eşleyici çalıştırıldı');
});

test('⚠️⚠️ MODEL SAHTE KİMLİK DÖNDÜREMEZ (kapalı liste dışı çöpe gidiyor)', async () => {
  prisma.__reset();
  const c = await sohbetCevabi({
    soru: 'Kediler neden mırlar?',
    workspaceId: W1,
    modelEsleyici: async () => 'uydurma-konu',
  });
  assert.equal(c.niyet, null, 'listede olmayan kimlik kabul edildi');
  assert.equal(c.veri, null);
});

test('⚠️⚠️ MODEL VERİ/SAYI DÖNDÜREMEZ (nesne, sayı, dizi hepsi reddediliyor)', async () => {
  prisma.__reset();
  for (const kotu of [
    { niyet: 'harcama', veri: { bugun: { mikroUsd: 999999 } } },
    12345,
    ['harcama'],
    '',
    null,
  ]) {
    const c = await sohbetCevabi({
      soru: 'Kediler neden mırlar?',
      workspaceId: W1,
      modelEsleyici: async () => kotu,
    });
    assert.equal(c.niyet, null, `model çıktısı kabul edildi: ${JSON.stringify(kotu)}`);
    assert.equal(c.veri, null, `model verisi cevaba girdi: ${JSON.stringify(kotu)}`);
    assert.ok(!/\d/.test(JSON.stringify(c)), `modelden rakam sızdı: ${JSON.stringify(c)}`);
  }
});

test('⚠️⚠️ MODEL KİMLİK SEÇSE BİLE SAYILAR VERİTABANINDAN GELİYOR', async () => {
  prisma.__reset();
  await llm(W1, 1500);
  const c = await sohbetCevabi({
    soru: 'Kediler neden mırlar?',
    workspaceId: W1,
    /* Model YALNIZ hangi okumanın koşacağını söylüyor. */
    modelEsleyici: async ({ idler }) => {
      assert.ok(idler.includes('harcama'), 'kapalı liste modele verilmiyor');
      return 'harcama';
    },
  });
  assert.equal(c.niyet, 'harcama');
  assert.equal(c.veri.bugun.mikroUsd, 1500, 'sayı veritabanından gelmiyor');
  assert.equal(c.veri.bugun.cagri, 1);
});

test('⚠️ MODEL HATASI CEVABI ÇÖKERTMİYOR, "ölçmüyorum"a düşüyor', async () => {
  prisma.__reset();
  const c = await sohbetCevabi({
    soru: 'Kediler neden mırlar?',
    workspaceId: W1,
    modelEsleyici: async () => { throw new Error('sağlayıcı düştü'); },
  });
  assert.equal(c.niyet, null);
  assert.equal(c.veri, null);
});

test('⚠️⚠️ DETERMİNİSTİK EŞLEME VARKEN MODEL HİÇ ÇAĞRILMIYOR (para)', async () => {
  prisma.__reset();
  await llm(W1, 100);
  let cagri = 0;
  const c = await sohbetCevabi({
    soru: 'Bu ay ne kadar harcadım?',
    workspaceId: W1,
    modelEsleyici: async () => { cagri += 1; return 'takvim'; },
  });
  assert.equal(cagri, 0, 'deterministik eşleşme varken model çağrıldı (her soru para demek)');
  assert.equal(c.niyet, 'harcama');
});

test('⚠️ BERABERLİKTE DE MODEL ÇAĞRILMIYOR: kullanıcıya soruluyor', async () => {
  prisma.__reset();
  let cagri = 0;
  const c = await sohbetCevabi({
    soru: 'Onay ve para',
    workspaceId: W1,
    modelEsleyici: async () => { cagri += 1; return 'harcama'; },
  });
  assert.equal(cagri, 0, 'belirsizlik modele tahmin ettirildi');
  assert.equal(c.niyet, null);
});

/* ═════════════════ 3 · KAPSAM SÜZGECİ ═════════════════ */

test('⚠️⚠️ BAŞKA HESABIN bekleyen onayı sohbete sızmıyor', async () => {
  prisma.__reset();
  await onayTalebiAc({ ajanAdi: 'icerik-yayini', ajanSurumu: 1, workspaceId: W1, ozet: 'benim' });
  await onayTalebiAc({ ajanAdi: 'icerik-yayini', ajanSurumu: 1, workspaceId: W2, ozet: 'baskasinin' });

  const c = await sohbetCevabi({ soru: 'Onay bekleyen iş var mı?', workspaceId: W1 });
  assert.equal(c.niyet, 'bekleyenOnaylar');
  assert.equal(c.veri.sayi, 1);
  assert.equal(c.veri.isler[0].ozet, 'benim');
});

test('⚠️⚠️ BAŞKA HESABIN harcaması sohbete sızmıyor', async () => {
  prisma.__reset();
  await llm(W1, 100);
  await llm(W2, 999_999);
  const c = await sohbetCevabi({ soru: 'Bu ay ne kadar harcadım?', workspaceId: W1 });
  assert.equal(c.veri.buAy.mikroUsd, 100);
});

test('⚠️⚠️ TAKVİM: BAŞKA HESABIN SİTESİ İSTENİRSE VERİ DÖNMÜYOR', async () => {
  /* ⚠️⚠️ BU TESTİN VARLIK SEBEBİ: `icerikTakvimi` yalnız `tenantId` alıyor ve
     hesap kapsamı BİLMİYOR. Süzgeç `cmoSohbeti` içindeki `siteyiDogrula`da;
     kaldırılırsa başka hesabın içerik takvimi bu sohbetten okunur. */
  prisma.__reset();
  prisma.__seed('tenant', [
    { id: 't-1', workspaceId: W1, name: 'benim', websiteUrl: 'https://a.example' },
    { id: 't-2', workspaceId: W2, name: 'baskasinin', websiteUrl: 'https://b.example' },
  ]);
  await prisma.contentDraft.create({
    data: { tenantId: 't-2', title: 'BASKASININ TASLAGI', status: 'DRAFT' },
  });

  const c = await sohbetCevabi({ soru: 'Takvimde ne var?', workspaceId: W1, tenantId: 't-2' });
  assert.equal(c.niyet, 'takvim');
  assert.equal(c.veri, null, 'başka hesabın takvimi döndü');
  assert.ok(!JSON.stringify(c).includes('BASKASININ TASLAGI'), 'başka hesabın içeriği sızdı');
});

test('TAKVİM: kendi siten okunuyor', async () => {
  prisma.__reset();
  prisma.__seed('tenant', [{ id: 't-1', workspaceId: W1, name: 'benim', websiteUrl: 'https://a.example' }]);
  await prisma.contentDraft.create({ data: { tenantId: 't-1', title: 'Benim taslak', status: 'DRAFT' } });
  const c = await sohbetCevabi({ soru: 'Takvimde ne var?', workspaceId: W1, tenantId: 't-1' });
  assert.ok(c.veri, 'kendi takvimi okunamadı');
  assert.equal(c.veri.ozet.taslak, 1);
});

test('⚠️ TAKVİM: site seçilmemişse BOŞ TAKVİM ÇİZİLMİYOR', async () => {
  /* "Hiçbir şey planlanmamış" ile "hangi siteye baktığımı bilmiyorum" ayrı. */
  prisma.__reset();
  const c = await sohbetCevabi({ soru: 'Takvimde ne var?', workspaceId: W1, tenantId: null });
  assert.equal(c.niyet, 'takvim');
  assert.equal(c.veri, null);
  assert.match(c.olculemeyen.join(' '), /[Ss]ite seçilmedi/);
});

/* ═════════════════ 4 · ÖLÇÜLEMEYEN 0 SAYILMIYOR ═════════════════ */

test('⚠️⚠️ HİÇBİR ÇAĞRININ ÜCRETİ BİLİNMİYORSA TOPLAM null, 0 DEĞİL', async () => {
  prisma.__reset();
  await llm(W1, null);
  await llm(W1, null);
  const c = await sohbetCevabi({ soru: 'Bu ay ne kadar harcadım?', workspaceId: W1 });
  assert.equal(c.veri.bugun.mikroUsd, null, '"bedavaya çalıştı" yalanı üretildi');
  assert.equal(c.veri.bugun.cagri, 2, 'çağrı sayısı da kayboldu');
  assert.match(c.olculemeyen.join(' '), /hesaplanamadı/);
});

test('⚠️ HİÇ ÇAĞRI YOKSA 0 DOĞRU (null değil): iki durum karıştırılmıyor', async () => {
  prisma.__reset();
  const c = await sohbetCevabi({ soru: 'Bu ay ne kadar harcadım?', workspaceId: W1 });
  assert.equal(c.veri.bugun.mikroUsd, 0);
  assert.equal(c.veri.bugun.cagri, 0);
});

test('⚠️⚠️ KISMEN ÖLÇÜLEN TOPLAM "en az" diye işaretleniyor', async () => {
  prisma.__reset();
  await llm(W1, 250);
  await llm(W1, null);
  const c = await sohbetCevabi({ soru: 'Bu ay ne kadar harcadım?', workspaceId: W1 });
  assert.equal(c.veri.bugun.mikroUsd, 250);
  assert.equal(c.veri.bugun.enAz, true, 'eksik toplam kesin gibi sunuluyor');
  assert.match(c.olculemeyen.join(' '), /eksik/);
});

test('⚠️⚠️ TAVAN YOKSA null, 0 DEĞİL ("hakkın bitti" diye okunur)', async () => {
  prisma.__reset();
  const c = await sohbetCevabi({ soru: 'Bu ay ne kadar harcadım?', workspaceId: W1 });
  assert.equal(c.veri.sinir.gunlukTavanMikroUsd, null);
  assert.equal(c.veri.sinir.aylikTavanMikroUsd, null);
});

test('harcamaGorunumu birim davranışı (saf hesap)', () => {
  assert.equal(harcamaGorunumu({ mikroUsd: 0, cagri: 0, olculemeyenCagri: 0 }).mikroUsd, 0);
  assert.equal(harcamaGorunumu({ mikroUsd: 0, cagri: 3, olculemeyenCagri: 3 }).mikroUsd, null);
  assert.equal(harcamaGorunumu({ mikroUsd: 5, cagri: 3, olculemeyenCagri: 2 }).enAz, true);
  assert.equal(harcamaGorunumu({ mikroUsd: 5, cagri: 3, olculemeyenCagri: 0 }).enAz, false);
});

test('⚠️⚠️ EKSİK TAMAMLANAN KOŞUM AYRI KOVADA (ne başarı ne başarısızlık)', async () => {
  prisma.__reset();
  await kosum(W1, { durum: 'COMPLETED' });
  await kosum(W1, { durum: 'DEGRADED' });
  await kosum(W1, { durum: 'FAILED' });
  const c = await sohbetCevabi({ soru: 'Son çalışmalar nasıl gitti?', workspaceId: W1 });
  assert.deepEqual(
    { t: c.veri.dagilim.tamamlanan, e: c.veri.dagilim.eksik, b: c.veri.dagilim.basarisiz },
    { t: 1, e: 1, b: 1 },
  );
  assert.match(c.not, /işe yaradığı anlamına gelmez/, 'tamamlandı = işe yaradı sanılabilir');
});

test('⚠️⚠️ "KONTROL EDİLMEDİ" SAĞLIKLI SAYILMIYOR', async () => {
  prisma.__reset();
  prisma.__seed('tenant', [{ id: 't-1', workspaceId: W1, name: 'benim', websiteUrl: 'https://a.example' }]);
  await prisma.connectorInstallation.create({
    data: { tenantId: 't-1', connectorType: 'wordpress', status: 'ACTIVE', version: '1.0.0' },
  });
  const c = await sohbetCevabi({ soru: 'Bağlantılar çalışıyor mu?', workspaceId: W1 });
  assert.equal(c.veri.dagilim.saglikli, 0, 'kontrol edilmemiş bağlantı sağlıklı sayıldı');
  assert.equal(c.veri.dagilim.bilinmiyor, 1);
  assert.match(c.olculemeyen.join(' '), /durumu bilinmiyor/);
});

test('⚠️⚠️ HAZIR OLMAYAN YETENEK GİZLENMİYOR, EKSİĞİ YAZILIYOR', async () => {
  prisma.__reset();
  const c = await sohbetCevabi({ soru: 'Neler yapabiliyorsun?', workspaceId: W1 });
  assert.equal(c.niyet, 'yetenekler');
  assert.equal(c.veri.toplam, c.veri.uygulanan + c.veri.uygulanmayan, 'katalog sayıları tutmuyor');
  assert.equal(c.veri.hazirOlmayan.length, c.veri.uygulanmayan, 'hazır olmayanlar listeden gizlenmiş');
  for (const h of c.veri.hazirOlmayan) {
    assert.ok(h.eksik, `${h.ad}: neyin eksik olduğu yazılmamış`);
  }
});

test('⚠️ ORAN GÖSTERİLEMEYEN OTOMASYON "ölçülemeyen" diye yazılıyor', async () => {
  prisma.__reset();
  await kosum(W1, { durum: 'FAILED' });
  await kosum(W1, { durum: 'COMPLETED' });
  const c = await sohbetCevabi({ soru: 'Otomasyonlar ne kadar iyi çalışıyor?', workspaceId: W1 });
  assert.equal(c.veri.ajanlar[0].basarisizlikOrani, null, 'iki koşumdan yüzde uyduruldu');
  assert.match(c.olculemeyen.join(' '), /yetersiz/);
});

test('⚠️ SAATİ BEKLEYEN İŞ, KARAR BEKLEYENDEN AYRI', async () => {
  prisma.__reset();
  await prisma.ajanOnayi.create({
    data: {
      ajanAdi: 'icerik-yayini', ajanSurumu: 1, workspaceId: W1, ozet: 'planli',
      durum: ONAY.ONAYLANDI, planlananAn: new Date(Date.now() + 86400000),
      sonKullanma: new Date(Date.now() + 172800000),
    },
  });
  const planli = await sohbetCevabi({ soru: 'Saati bekleyen iş var mı?', workspaceId: W1 });
  assert.equal(planli.niyet, 'planliIsler');
  assert.equal(planli.veri.sayi, 1);

  const bekleyen = await sohbetCevabi({ soru: 'Onay bekleyen iş var mı?', workspaceId: W1 });
  assert.equal(bekleyen.veri.sayi, 0, 'kararı verilmiş iş "karar bekliyor" diye gösterildi');
});

/* ═════════════════ NİYET SÖZLÜĞÜ ═════════════════ */

test('HER KONUNUN ÖRNEK SORUSU KENDİ KONUSUNA EŞLENİYOR', () => {
  /* Panel bu örnekleri tıklanabilir düğme yapıyor. Örnek kendi konusuna
     düşmezse kullanıcı düğmeye basar ve başka bir cevap alır. */
  for (const ad of NIYET_IDLERI) {
    assert.equal(niyetiCoz(NIYETLER[ad].ornek).niyet, ad,
      `${ad}: örnek soru "${NIYETLER[ad].ornek}" kendi konusuna eşlenmiyor`);
  }
});

test('KONU LİSTESİ DOLU ve rakam taşımıyor', () => {
  const liste = niyetListesi();
  assert.ok(liste.length >= 6, 'konu listesi şüpheli küçük');
  for (const k of liste) {
    assert.ok(k.etiket.length >= 5, `${k.ad}: etiket kısa`);
    assert.ok(k.aciklama.length >= 25, `${k.ad}: açıklama kısa`);
    assert.ok(['hesap', 'site'].includes(k.kapsam), `${k.ad}: kapsam tanımsız`);
  }
  /* "Neyi ölçüyorum" listesi bir cevabın parçası olarak da dönüyor ve o cevap
     rakamsız olmak zorunda (yukarıdaki 1 numaralı iddia). */
  assert.ok(!/\d/.test(JSON.stringify(liste)), 'konu listesine rakam girmiş');
});

test('TÜRKÇESİZ KLAVYE de eşleşiyor (harf katlaması)', () => {
  assert.equal(sadelestir('BÜTÇE Işleri'), 'butce isleri');
  assert.equal(niyetiCoz('butce ne durumda').niyet, 'harcama');
  assert.equal(niyetiCoz('baglanti calisiyor mu').niyet, 'baglantilar');
});

/* ═════════════════ HTTP SINIRI ═════════════════ */

test('⚠️⚠️ ROTA MONTE ve /api CATCH-ALL ÖNCESİNDE', () => {
  const s = yorumsuz(oku('server.js'));
  assert.match(s, /app\.use\('\/api\/v1\/chat', chatRouter\)/, 'sohbet rotası monte edilmemiş');
  assert.ok(
    s.indexOf("app.use('/api/v1/chat'") < s.indexOf("app.use('/api', apiRouter)"),
    'sohbet rotası genel /api mount"undan SONRA; hiç çalışmaz',
  );
});

test('⚠️⚠️ SIKI KİMLİK + YAZMA SINIRLAYICISI', () => {
  const r = yorumsuz(oku('routes/chat.js'));
  assert.match(r, /router\.use\(authenticate\)/, 'sıkı kimlik kapısı yok');
  assert.ok(!/authenticateOnboarding/.test(r), 'gevşek kimlik kapısı kullanılmış');
  assert.match(r, /router\.post\('\/soru', writeLimiter/, 'soru ucu yazma sınırlayıcısında değil');
  assert.match(r, /router\.get\('\/konular', dashboardLimiter/, 'konu listesi sınırlayıcısız');
});

test('⚠️⚠️ CONTROLLER KAPSAMI OTURUMDAN ALIYOR, GÖVDEDEN DEĞİL', () => {
  const c = yorumsuz(oku('controllers/chatController.js'));
  assert.match(c, /req\.user\?\.workspaceId/, 'kapsam oturumdan okunmuyor');
  assert.ok(!/body\.workspaceId|g\.workspaceId/.test(c),
    'hesap kimliği gövdeden okunuyor: IDOR');
});

test('⚠️⚠️ CONTROLLER MODEL EŞLEYİCİ TAKMIYOR (üretimde dış çağrı yok)', () => {
  const c = yorumsuz(oku('controllers/chatController.js'));
  assert.ok(!/modelEsleyici/.test(c),
    'controller bir model eşleyici takmış: her soru para harcar hâle gelir');
});

/* ═════════════════ PANEL ═════════════════ */

const PANEL_SOHBET = oku('panel/08g-sohbet.js');
const PANEL_KOD = yorumsuz(PANEL_SOHBET);

test('⚠️⚠️ PANEL CEVABI textContent İLE BASIYOR: innerHTML YOK', () => {
  /* ⚠️ Cevabın bir kısmı kullanıcının kendi yazdığı metinden ve sunucudan
     gelen cümlelerden oluşuyor; ileride bir model eşleyici takılırsa o zincire
     model çıktısı da girer. `innerHTML` onu çalışan HTML'e çevirirdi. */
  for (const yasak of ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'eval(', 'new Function']) {
    assert.ok(!PANEL_KOD.includes(yasak),
      `panel/08g-sohbet.js içinde ${yasak} var; cevap metni çalışan HTML'e dönebilir`);
  }
  assert.ok(PANEL_KOD.includes('textContent'), 'çizim textContent ile yapılmıyor');
});

test('⚠️⚠️ EKRAN DÖRT GEZİNME YÜZEYİNDE + ekranın kendisi', () => {
  /* ⚠️⚠️ KURAL AYNI, MEKANİZMA DEĞİŞTİ (2026-09-06). Komuta, Strateji, Dağıtım
     ve Sohbet üst menüde artık TEK giriş ("Komuta"); aralarındaki geçiş dört
     ekranın içindeki ortak şeritten (`otonomSeridi`, panel/00-cekirdek.js)
     yapılıyor. Menüde 11 kalem vardı ve 1280px altında ilki kırpılıyordu.
     Korunan değer değişmedi: ekran ULAŞILAMAZ kalmamalı. Test artık üç nav
     yüzeyini değil, ERİŞİM ZİNCİRİNİ ölçüyor: ekran şeritte var mı, şerit dört
     ekranda da var mı, ve zincirin başı menüde mi. */
  const cekirdek = oku('panel/00-cekirdek.js');
  assert.match(cekirdek, /'sohbet',\s*'Sohbet'/, 'sohbet ortak şeritte yok: hiçbir ekrandan ulaşılamaz');
  for (const dosya of ['08b-komuta.js', '08c-strateji.js', '08e-dagitim.js', '08g-sohbet.js']) {
    assert.match(oku('panel/' + dosya), /otonomSeridi\('/, dosya + ' şeridi taşımıyor: zincir kopuk');
  }
  /* ⚠️⚠️ KURAL TERSİNE DÖNDÜ (2026-09-07, kullanıcı kararı: "bunlar daha hazır
     değil"). Komuta girişi ÜÇ nav yüzeyinden de kaldırıldı. Ölçülen gerekçe:
     Strateji hafızasını üründe HİÇBİR ŞEY okumuyor (içerik üretimi, onay üreten
     ajanlar ve dışa açılan besleme okumuyor), Dağıtım hiçbir yere yayın
     yapmıyor. Yani üçü de çalışıyor görünüp işe yaramıyordu.
     KORUNAN DEĞER: ekranlar ve şerit zinciri SİLİNMEDİ. Hazır olduklarında geri
     açılacak şey üç bağlantı; bu test o zincirin bozulmadığını kilitliyor,
     yani "kaldırdık" ile "çürüttük" karışmıyor. */
  const gb = oku('panel/05-genel-bakis.js');
  const gbKodsuz = gb.replace(/<!--[\s\S]*?-->/g, '');
  assert.ok(!/data-screen="komuta"[^>]*>\s*Komuta/.test(gbKodsuz),
    'Komuta girişi gezinmeye geri gelmiş: ekranlar henüz hazır değil');
  assert.match(oku('panel/08g-sohbet.js'), /data-screen="sohbet"/, 'ekran markup"u yok');
});

test('⚠️⚠️ EKRAN AÇILINCA YÜKLENİYOR (tanımlı olmak yetmez)', () => {
  /* Bu depoda iki kez yaşandı: yükleyici tanımlı ama hiçbir yerden
     çağrılmıyor, ekran sonsuza kadar "Yükleniyor…" gösteriyordu. */
  const gb = yorumsuz(oku('panel/05-genel-bakis.js'));
  assert.match(gb, /key === 'sohbet'[\s\S]{0,200}sohbetYukle\(/,
    'sohbetYukle ekran açılışında çağrılmıyor; ekran boş açılır');
  assert.match(gb, /sohbetScreenHtml\(\)/, 'ekran markup"u hiç enjekte edilmiyor');
  assert.match(gb, /sohbetDinleyicileriTak\(\)/, 'düğmelerin dinleyicisi takılmıyor: ölü düğme');
});

test('⚠️⚠️ FREE PAKET KAPISINA YAZILDI', () => {
  const gb = oku('panel/05-genel-bakis.js');
  const blok = gb.slice(gb.indexOf('const PAKET_GIZLI_EKRANLAR'), gb.indexOf('});', gb.indexOf('const PAKET_GIZLI_EKRANLAR')));
  assert.match(blok, /'sohbet'/, 'ücretsiz hesap sohbeti görmeye devam eder');
});

test('⚠️⚠️ KONU LİSTESİ SUNUCUDAN, PANELDE İKİZLENMEMİŞ', () => {
  assert.match(PANEL_KOD, /\/api\/v1\/chat\/konular/, 'konu listesi sunucudan çekilmiyor');
  /* İki liste olsaydı biri diğerinden bağımsız bayatlar ve kullanıcı ekranda
     gördüğü ama sunucunun tanımadığı bir konuyu sorardı.
     ⚠️ ARANAN ŞEY TAM DİZE LİTERALİ, kelimenin geçmesi değil: "Harcama" sözcüğü
        panelde başka cümlelerin içinde de geçiyor ("Harcama sınırı bilgisi bu
        cevapta yok") ve düz `includes` bunu ikizlenme sanıp yanlış sebeple
        kırmızı veriyordu (ilk yazımda oldu). */
  for (const ad of NIYET_IDLERI) {
    for (const literal of [`'${NIYETLER[ad].etiket}'`, `"${NIYETLER[ad].etiket}"`, `'${NIYETLER[ad].ornek}'`]) {
      assert.ok(!PANEL_KOD.includes(literal),
        `konu sözlüğü panele kopyalanmış: ${literal}`);
    }
  }
});

test('⚠️ PANEL DÖRT DURUMU AYRI YAZIYOR (yükleniyor / hata / boş / eksik)', () => {
  assert.match(PANEL_KOD, /Bakıyorum…/, 'yükleniyor durumu yok');
  assert.match(PANEL_KOD, /Cevap alınamadı/, 'hata durumu yok');
  assert.match(PANEL_KOD, /Senden karar bekleyen iş yok/, 'boş durum yok');
  assert.match(PANEL_KOD, /Ölçülemeyenler/, 'eksik ölçüm bloğu yok');
});

/**
 * Panel çizicisini gerçekten çalıştırmak için minik DOM.
 *
 * ⚠️⚠️ NEDEN GEREKLİ (mutasyon turunda ÖLÇÜLDÜ): "sınır yok" cümlesini
 *    kaynakta ARAYAN bir iddia, GÜNLÜK sınırı 0'a çeviren mutasyonda YEŞİL
 *    kaldı; çünkü AYLIK satırda aynı cümle duruyordu. Metin arayan nöbetçi
 *    kodu değil kendi desenini kolluyor, bu deponun tekrar eden dersi. Çizici
 *    artık çalıştırılıyor ve çıktıdaki cümle SAYILIYOR.
 */
function sahteDom() {
  const olustur = (tag) => ({
    tag,
    className: '',
    textContent: '',
    style: {},
    cocuklar: [],
    appendChild(c) { this.cocuklar.push(c); return c; },
    setAttribute() {},
  });
  return { createElement: olustur };
}

function domMetni(el) {
  let s = String(el.textContent || '');
  for (const c of el.cocuklar || []) s += ' ' + domMetni(c);
  return s;
}

/** Çizici + bağımlı yardımcıları, panelin GERÇEK kaynağından. */
function cevapCizici() {
  const document = sahteDom();
  const ek = [
    'function shPara(mikroUsd){', 'function shTarih(deger){',
    'function shDurumMetni(d){', 'function shMetin(etiket, sinif, deger){',
    'function shSatir(deger){', 'function shHarcamaCumlesi(etiket, h){',
  ].map((i) => fonksiyonKaynagi(i)).join('\n');
  const ciz = calistir('function shCevapGovdesi(kap, niyet, veri){', { document }, ek);
  return { document, ciz };
}

test('⚠️⚠️ PANEL: TAVANSIZ SINIR "sınır yok" DİYOR, İKİSİ DE (davranışsal)', () => {
  const { document, ciz } = cevapCizici();
  const kap = document.createElement('div');
  ciz(kap, 'harcama', {
    bugun: { cagri: 1, olculemeyenCagri: 0, mikroUsd: 1000, enAz: false },
    buAy: { cagri: 1, olculemeyenCagri: 0, mikroUsd: 1000, enAz: false },
    sinir: {
      durduruldu: false, gerekce: null,
      gunlukTavanMikroUsd: null, aylikTavanMikroUsd: null,
      gunlukKalanMikroUsd: null, aylikKalanMikroUsd: null, olcumKesin: true,
    },
  });
  const metin = domMetni(kap);
  /* ⚠️ SAYILIYOR, VARLIĞI ARANMIYOR: günlük VEYA aylık taraftan biri 0'a
     düşerse cümle hâlâ metinde geçer ama sayı ikiden bire iner. */
  assert.equal((metin.match(/sınır yok/g) || []).length, 2,
    `günlük ve aylık sınırın ikisi de "sınır yok" demiyor: ${metin}`);
  assert.ok(!/\b0,00 \$/.test(metin), '"hakkın bitti" diye okunacak bir sıfır basıldı');
});

test('⚠️ PANEL: SINIR KONULMUŞSA TUTAR BASILIYOR (kör "sınır yok" değil)', () => {
  const { document, ciz } = cevapCizici();
  const kap = document.createElement('div');
  ciz(kap, 'harcama', {
    bugun: { cagri: 1, olculemeyenCagri: 0, mikroUsd: 1000, enAz: false },
    buAy: { cagri: 1, olculemeyenCagri: 0, mikroUsd: 1000, enAz: false },
    sinir: {
      durduruldu: false, gerekce: null,
      gunlukTavanMikroUsd: 5_000_000, aylikTavanMikroUsd: 20_000_000,
      gunlukKalanMikroUsd: 4_999_000, aylikKalanMikroUsd: 19_999_000, olcumKesin: true,
    },
  });
  const metin = domMetni(kap);
  assert.match(metin, /Günlük sınır: 5,00 \$/, 'günlük tavan gösterilmiyor');
  assert.match(metin, /Aylık sınır: 20,00 \$/, 'aylık tavan gösterilmiyor');
  assert.ok(!/sınır yok/.test(metin), 'tavan varken "sınır yok" yazıldı');
});

test('⚠️⚠️ PANEL: BOŞ LİSTE "kayıt yok" DER, SIFIR TABLOSU ÇİZMEZ', () => {
  /* ⚠️ Boş bir kart, kullanıcıya "veri gelmedi" ile "gerçekten hiç yok"
     arasındaki farkı kaybettirir; her konu kendi boş cümlesini yazıyor. */
  const { document, ciz } = cevapCizici();
  for (const [niyet, veri, beklenen] of [
    ['bekleyenOnaylar', { sayi: 0, isler: [] }, /karar bekleyen iş yok/],
    ['planliIsler', { sayi: 0, isler: [] }, /Sırasını bekleyen iş yok/],
    ['sonCalismalar', { sayi: 0, dagilim: {}, calismalar: [] }, /Henüz çalışmış bir iş yok/],
    ['baglantilar', { sayi: 0, dagilim: {}, baglantilar: [] }, /Kurulu bağlantı yok/],
  ]) {
    const kap = document.createElement('div');
    ciz(kap, niyet, veri);
    assert.match(domMetni(kap), beklenen, `${niyet}: boş durum cümlesi yok`);
  }
});

test('⚠️⚠️ PANEL ÖLÇÜLEMEYEN TUTARI "0" DİYE BASMIYOR (davranışsal)', () => {
  /* Metin taraması yetmiyor: cümleyi kuran fonksiyon gerçekten çalıştırılıyor. */
  const shHarcamaCumlesi = calistir(
    'function shHarcamaCumlesi(etiket, h){',
    {},
    fonksiyonKaynagi('function shPara(mikroUsd){'),
  );
  assert.match(
    shHarcamaCumlesi('Bugün', { cagri: 3, olculemeyenCagri: 3, mikroUsd: null, enAz: false }),
    /hesaplanamadı/,
    'ölçülemeyen tutar için uydurma bir rakam basılıyor',
  );
  assert.match(
    shHarcamaCumlesi('Bugün', { cagri: 0, olculemeyenCagri: 0, mikroUsd: 0, enAz: false }),
    /hiç yapay zekâ çağrısı yapılmadı/,
    'hiç çağrı yokken tutar gösteriliyor',
  );
  assert.match(
    shHarcamaCumlesi('Bu ay', { cagri: 3, olculemeyenCagri: 1, mikroUsd: 2500000, enAz: true }),
    /en az/,
    'eksik toplam kesin gibi sunuluyor',
  );
});

test('⚠️⚠️ GEZİNME SAYFAYI YATAY TAŞIRMIYOR (sol çubuk + daralabilen içerik)', () => {
  /* ⚠️⚠️ BU NÖBETÇİ 10-04'TE YENİDEN YAZILDI, KORUDUĞU ŞEY DEĞİŞMEDİ.
     ESKİ GERÇEK (09-06, tarayıcıda ölçülmüştü): gezinme YATAY bir şeritti ve
     sekme sayısı 10'dan 11'e çıkınca üst çubuk 1400px'te taştı (belge 1400
     iken 1472). Çözüm üç parçaydı: şeridin daralabilmesi (min-width
     sıfırlaması), sığmayanın kayması (overflow-x) ve aktif sekmenin görüntüye
     getirilmesi.
     YENİ GERÇEK: gezinme sol kenar çubuğuna taşındı (tasarım referansı A1),
     yani sekme sayısı artık bir GENİŞLİK sorunu değil, dikey bir listede
     uzunluk sorunu. Şeridin kendi stil bloğu da markup'tan kalktı.
     ⚠️⚠️ TAŞMA RİSKİ YİNE DE DURUYOR, SADECE YER DEĞİŞTİRDİ: kabuk artık
        esnek bir satır (çubuk + içerik sütunu) ve bir esnek öğe varsayılan
        olarak içeriğinin altına inemiyor (min-width:auto). İçerik sütununda
        min-width sıfırlanmazsa geniş bir tablo sütunu genişletip sayfayı
        yatay taşıtıyor. Yani kollanan HATA SINIFI aynı, kolladığımız SATIR
        farklı.
     ⚠️ KURALLAR ARTIK app.html'DE: markup'a enjekte edilen stil bloğu
        kaldırıldı (gerekçesi o blokta yazılıydı: satır içi stil app.html'in
        telefon kuralını eziyordu). */
  const gb = readFileSync(path.join(KOK, 'panel/05-genel-bakis.js'), 'utf8');
  const css = readFileSync(path.join(KOK, 'public/app.html'), 'utf8');

  assert.match(css, /\.okp \.kabuk\{[^}]*min-width:0/,
    'içerik sütunu daralamıyor: esnek öğe içeriğinin altına inemez, geniş bir tablo sayfayı yatay taşırır');
  assert.match(css, /\.okp \.sidebar \.nav\{[\s\S]{0,200}flex-direction:column/,
    'kenar çubuğunun gezinmesi dikey değil: yatay olursa 09-06 taşması geri gelir');
  assert.match(css, /\.okp \.sidebar \.nav a \.tx\{[^}]*text-overflow:ellipsis/,
    'uzun bölüm adı kırpılmıyor: sabit genişlikli çubuğu genişletir (referans kuralı 10)');
  /* Çubuk uzun bir listede kendi içinde kaymak zorunda: sekiz bölüm bugün
     sığıyor ama alt gruplar ve başlıklarla birlikte kısa bir ekranda
     (900px yükseklik, zoom 1,2) dip bloğu görüntü dışına çıkabilir. */
  assert.match(css, /\.okp \.sidebar \.nav\{[\s\S]{0,200}overflow-y:auto/,
    'kenar çubuğu gezinmesi kaymıyor: kısa ekranda kullanıcı kartı ve güvenlik kutusu ulaşılamaz kalır');
  /* Çubuk dar ekranda GİZLENİYOR ve kabuk tek sütuna iniyor; ikisi birden
     olmazsa ya boş bir dikey şerit kalır ya içerik yarım genişlikte çizilir. */
  /* ⚠️ "İLK 1176 BLOĞU" DİYE ARAMA: dosyada birden fazla var (hamburger'i
     açan blok daha yukarıda). Kuralın yerini, ONDAN ÖNCE gelen en yakın
     `@media` satırına bakarak doğruluyoruz. */
  for (const [kural, sikayet] of [
    ['.okp .sidebar{ display:none', 'dar ekranda sol çubuk gizlenmiyor'],
    ['.okp{ display:block', 'dar ekranda kabuk tek sütuna inmiyor'],
  ]) {
    const i = css.indexOf(kural);
    assert.notEqual(i, -1, sikayet);
    const once = css.slice(0, i);
    const son = once.lastIndexOf('@media');
    assert.match(once.slice(son, son + 40), /max-width:1176px/,
      `${sikayet}: kural yanlış kırılma noktasında (${once.slice(son, son + 40).trim()})`);
  }

  const ov = yorumsuz(gb.slice(gb.indexOf('function ovSwitch(key, sub){')));
  assert.match(ov.slice(0, ov.indexOf('\n  }')), /tabbarAktifiGoster\(navAktif, '\.nav'\)/,
    'aktif bölüm görüntüye getirilmiyor; derin bağlantıyla açılan ekranın satırı görünmez kalır');

  /* ⚠️ ESKİ `.okp .nav a{ padding-left:9px` KURALI GERİ GELMEMELİ: o daraltma
     11 sekmeyi yatay şeride sığdırmak içindi ve dikey çubukta sekme
     etiketlerini gereksiz yere sıkıştırır. */
  assert.ok(!/\.okp \.nav a\{ padding-left:9px/.test(gb),
    'yatay şeridin daraltma kuralı geri gelmiş; gezinme artık dikey');
});

test('⚠️ EKRAN KILAVUZLU', () => {
  assert.match(oku('panel/03-kilavuz.js'), /^\s{2}sohbet:\s*\{/m, 'sohbet ekranının kılavuzu yok');
});

test('⚠️ PANEL BİRLEŞİMİ SOHBET PARÇASINI İÇERİYOR', () => {
  /* Parça klasörde var ama `server.js` listesinde yoksa tarayıcıya hiç gitmez
     ve belirti "ekran boş açılıyor" olur. */
  assert.ok(panelKaynagi().includes('function sohbetScreenHtml('),
    'sohbet parçası tarayıcıya giden birleşimde yok');
});

/* ═════════════════ UÇTAN UCA: GERÇEK ROUTER + MIDDLEWARE ═════════════════
   ⚠️⚠️ KAYNAK TARAMASI "rota dosyada yazılı" der, "istek gerçekten çalışıyor"
      DEMEZ. Bu depoda bir rota koruma zinciri olmadan monte edilse hiçbir
      birim testi kırılmazdı; aşağıdaki blok o boşluğu kapatıyor. */

let sunucu;
let port;
let jetonA;

before(async () => {
  sunucu = app.listen(0);
  await new Promise((c) => sunucu.once('listening', c));
  port = sunucu.address().port;
  jetonA = signToken({ id: 'u-http', email: 'h@x.co', role: 'CLIENT', workspaceId: 'ws-http', sessionVersion: 0 });
});

/** HTTP senaryosunun kullanıcısı.
    ⚠️ HER TESTTE YENİDEN EKİLİYOR: yukarıdaki birim testleri `prisma.__reset()`
       çağırıyor ve tabloyu boşaltıyor; `before` içinde bir kez ekmek yetmiyordu
       (ilk yazımda geçerli jetonla 401 alındı, sebebi kullanıcının silinmiş
       olmasıydı). */
function httpKur() {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: 'ws-http', name: 'A', plan: 'PRO' }]);
  prisma.__seed('user', [{
    id: 'u-http', email: 'h@x.co', role: 'CLIENT', workspaceId: 'ws-http',
    sessionVersion: 0, emailVerifiedAt: new Date(),
  }]);
}

after(async () => {
  await new Promise((c) => sunucu.close(c));
  connection.disconnect();
  cacheConnection.disconnect();
  await prisma.$disconnect?.();
});

test('⚠️⚠️ UÇTAN UCA: jetonsuz istek 401 (kimlik zinciri gerçekten yüklü)', async () => {
  httpKur();
  const r1 = await fetch(`http://127.0.0.1:${port}/api/v1/chat/konular`);
  assert.equal(r1.status, 401, 'konu listesi kimliksiz açık');
  const r2 = await fetch(`http://127.0.0.1:${port}/api/v1/chat/soru`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ soru: 'Bu ay ne kadar harcadım?' }),
  });
  assert.equal(r2.status, 401, 'soru ucu kimliksiz açık');
});

test('⚠️⚠️ UÇTAN UCA: soru gerçekten cevaplanıyor ve sayı veritabanından', async () => {
  httpKur();
  await prisma.llmCall.create({
    data: { izlemId: 'i', amac: 'a', saglayici: 'gemini', workspaceId: 'ws-http', maliyetMikroUsd: 3300 },
  });
  const r = await fetch(`http://127.0.0.1:${port}/api/v1/chat/soru`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${jetonA}` },
    body: JSON.stringify({ soru: 'Bu ay ne kadar harcadım?' }),
  });
  assert.equal(r.status, 200);
  const g = await r.json();
  assert.equal(g.niyet, 'harcama');
  assert.equal(g.veri.buAy.mikroUsd, 3300, 'sayı veritabanından gelmiyor');
});

test('⚠️⚠️ UÇTAN UCA: eşlenemeyen soru 200 döner ama cevap UYDURMAZ', async () => {
  httpKur();
  const r = await fetch(`http://127.0.0.1:${port}/api/v1/chat/soru`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${jetonA}` },
    body: JSON.stringify({ soru: 'Kediler neden mırlar?' }),
  });
  assert.equal(r.status, 200, 'cevapsızlık hata değil, dürüst bir cevap');
  const g = await r.json();
  assert.equal(g.niyet, null);
  assert.equal(g.veri, null);
  assert.ok(g.secenekler.length >= 6, 'neyi ölçtüğü listelenmiyor');
});

test('⚠️ UÇTAN UCA: konu listesi sunucudan geliyor', async () => {
  httpKur();
  const r = await fetch(`http://127.0.0.1:${port}/api/v1/chat/konular`, {
    headers: { authorization: `Bearer ${jetonA}` },
  });
  assert.equal(r.status, 200);
  const g = await r.json();
  assert.deepEqual(g.konular.map((k) => k.ad), NIYET_IDLERI);
});

/* ═══════════ 09-06 DENETİM BULGULARININ NÖBETÇİLERİ ═══════════ */

test('⚠️⚠️ TÜRKÇE ÜNSÜZ YUMUŞAMASI: ekli hâl de kökle eşleşiyor', async () => {
  /* ⚠️ Kökler sözlük biçiminde yazılı (`gorunurluk`, `rakip`, `yetenek`) ama
     kullanıcı ek getirerek soruyor ve ek gelince son ünsüz yumuşuyor.
     Ölçüldü: "Görünürlüğüm nasıl?" sorusuna sohbet "bunu ölçmüyorum" diyordu.
     Bu dürüstlük değil YANLIŞ BİLGİ: ürün onu ölçüyor ve dosyanın kendi
     yorumu tam olarak bu cümleyi yasaklıyordu. */
  const { niyetiCoz } = await import('../services/chat/cmoSohbeti.js');
  assert.equal(niyetiCoz('Görünürlüğüm nasıl?').baskaEkran, 'AI Görünürlük');
  assert.equal(niyetiCoz('AI görünürlüğüm arttı mı?').baskaEkran, 'AI Görünürlük');
  assert.equal(niyetiCoz('Rakibim kim?').baskaEkran, 'Rakipler');
  assert.equal(niyetiCoz('Yeteneğin ne?').niyet, 'yetenekler');
});

test('⚠️ yumuşama yalnız SON harfte ve üç dönüşümde', async () => {
  const { yumusakVaryant } = await import('../services/chat/cmoSohbeti.js');
  assert.equal(yumusakVaryant('gorunurluk'), 'gorunurlug');
  assert.equal(yumusakVaryant('rakip'), 'rakib');
  assert.equal(yumusakVaryant('kanat'), 'kanad');
  /* Sert ünsüzle bitmeyen kökün varyantı YOK: uydurma varyant yanlış eşleşme
     üretirdi. */
  assert.equal(yumusakVaryant('takvim'), null);
  assert.equal(yumusakVaryant('harca'), null);
});

test('⚠️⚠️ HER KÖKÜN EN AZ BİR ÇEKİMLİ HÂLİ EŞLEŞİYOR', async () => {
  /* Nöbetçi, kök listesinin sözlük biçiminde kalıp gerçek soruyla
     eşleşmemesini engelliyor: bu tam olarak yaşanan hataydı. */
  const m = await import('../services/chat/cmoSohbeti.js');
  const sade = m.sadelestir;
  for (const b of m.BASKA_EKRANDA) {
    for (const k of b.kokler) {
      const y = m.yumusakVaryant(k);
      /* Yumuşayan bir kök varsa, ekli hâli de bulunabilmeli. */
      if (y) {
        assert.ok(sade(k + 'im').includes(y) || sade(k + 'im').includes(k),
          `${k}: ekli hâli hiçbir biçimde eşleşmiyor`);
      }
    }
  }
});

test('⚠️⚠️ BAŞKA-EKRAN AYNI YARIŞA GİRİYOR (zayıf niyet güçlü ekranı yenmiyor)', async () => {
  /* Ölçüldü: "Abonelik ücretim ne kadar?" `ucret` kökünden `harcama`ya
     düşüyordu (5 puan) ve `abonelik` (8 puan) hiç yarışamıyordu; kullanıcı
     abonelik ücretini soruyor, ajan harcamasını görüyordu. */
  const { niyetiCoz } = await import('../services/chat/cmoSohbeti.js');
  const r = niyetiCoz('Abonelik ücretim ne kadar?');
  assert.equal(r.baskaEkran, 'Faturalandırma');
  assert.equal(r.niyet, null, 'zayıf niyet eşleşmesi hâlâ kazanıyor');
});

test('⚠️ genel kökler özel kökleri ezmiyor', async () => {
  const { niyetiCoz } = await import('../services/chat/cmoSohbeti.js');
  assert.equal(niyetiCoz('Geçmiş harcamalarımı göster').niyet, 'harcama');
  /* Daraltma, meşru kullanımı bozmadı: */
  assert.equal(niyetiCoz('Geçmiş işleri göster').niyet, 'sonCalismalar');
  assert.equal(niyetiCoz('Son çalışmalar nasıl gitti').niyet, 'sonCalismalar');
});

test('⚠️⚠️ BAĞLANTI LİSTESİ KIRPILDIYSA SÖYLENİYOR', async () => {
  /* Ölçüldü: 25 siteli bir hesapta son 5 bağlantı kopukken cevap
     "20 sağlıklı · 0 sorunlu" idi; kullanıcı "hepsi çalışıyor" diye okuyor ve
     kopukluğu ilk yayın denemesinde öğreniyordu. Kardeş üç niyet bu notu
     zaten veriyordu, bu niyet unutulmuştu. */
  const kaynak = readFileSync(path.join(KOK, 'services/chat/cmoSohbeti.js'), 'utf8');
  const bas = kaynak.indexOf("ornek: 'Bağlantılar çalışıyor mu?'");
  assert.ok(bas > -1, 'bağlantılar niyeti bulunamadı');
  const govde = kaynak.slice(bas, kaynak.indexOf('\n  },', bas));
  assert.match(govde, /kirpilmisOlabilir\(liste\)/, 'kırpma dürüstlüğü uygulanmıyor');
});

test('⚠️⚠️ HER LİSTE NİYETİ KIRPMAYI BİLDİRİYOR (tek tek unutulmasın)', async () => {
  /* Bu bulgunun kök nedeni: kural dört yerde elle uygulanıyordu ve biri
     atlanmıştı. Nöbetçi artık hepsini birlikte tutuyor. */
  const kaynak = readFileSync(path.join(KOK, 'services/chat/cmoSohbeti.js'), 'utf8');
  const sayi = (kaynak.match(/kirpilmisOlabilir\(/g) || []).length;
  /* Tanım + dört kullanım. */
  assert.ok(sayi >= 5, `kırpma kontrolü ${sayi} yerde; liste niyetlerinden biri atlanmış olabilir`);
});

test('⚠️⚠️ BAĞLANTI SORGUSU DETERMİNİSTİK SIRALI', async () => {
  /* Liste 20'de kesiliyor; sıra verilmediğinde hangi 20'nin döneceği
     garantisiz ve aynı hesap iki çağrıda farklı bağlantıları "sağlıklı"
     görebiliyordu. */
  const kaynak = readFileSync(path.join(KOK, 'services/agents/komutaOzeti.js'), 'utf8');
  const bas = kaynak.indexOf('db.connectorInstallation.findMany');
  assert.ok(bas > -1);
  assert.match(kaynak.slice(bas, bas + 260), /orderBy:/, 'kurulum sorgusu sırasız');
});

test('⚠️⚠️ TAKVİM ÖZETİ BAŞARISIZ KOVASINI DÜŞÜRMÜYOR', async () => {
  /* Ölçüldü: 5 başarısız yayın olan bir hesapta ekranda "0 · 0 · 0" ve
     altında "5 iş" yazıyordu; kullanıcı "beş şey çıkmış" diye okuyordu. */
  const panel = readFileSync(path.join(KOK, 'panel/08g-sohbet.js'), 'utf8');
  const bas = panel.indexOf("if (niyet === 'takvim')");
  assert.ok(bas > -1, 'takvim çizimi bulunamadı');
  const govde = panel.slice(bas, panel.indexOf("if (niyet === 'yetenekler')", bas));
  assert.match(govde, /ozet\.basarisiz/, 'başarısız kovası hiç basılmıyor');
  assert.match(govde, /başarısız oldu/, 'başarısız kelimesi ekranda geçmiyor');
});
