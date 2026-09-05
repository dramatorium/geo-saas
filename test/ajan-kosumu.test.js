/**
 * AJAN KOŞUMU nöbetçileri.
 *
 * ⚠️⚠️ İDDİA DAR: "bütçe koruması var" DEMİYORUZ. Bir LLM çağrısının maliyeti
 *    ancak çağrı DÖNDÜKTEN sonra biliniyor, yani tavan tek bir dev çağrıyı
 *    engelleyemez. Sınanan şey: aşım GÖRÜLÜYOR mu, ölçülemeyen bütçe "geçti"
 *    sayılıyor mu, ve harcama İKİNCİ KEZ saklanmıyor mu.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { AJANLAR, ARACLAR, manifestAl, manifestDogrula } from '../services/agents/manifest.js';
import { ajaniKosur, kosumHarcamasi, zamanAsimiyla, DURUMLAR } from '../services/agents/kosum.js';
import { llmCagrisiKaydet } from '../services/llm/kayit.js';
import { izlem } from '../services/observability/izlem.js';
import prisma from '../services/db/prisma.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(KOK, p), 'utf8');

/* ───────────────── manifest ───────────────── */

test('kayıtlı her manifest şekil denetiminden geçiyor', () => {
  for (const [ad, m] of Object.entries(AJANLAR)) {
    assert.equal(m.ad, ad, 'anahtar ile ad ayrışmış');
    assert.doesNotThrow(() => manifestDogrula(m), `${ad}: şekil geçersiz`);
  }
});

test('⚠️⚠️ DIŞ İŞLEM ONAYSIZ OLAMAZ (şekil denetimi reddediyor)', () => {
  const kotu = { ...AJANLAR['sss-tazeleme'], ad: 'kotu', disIslem: true, onayGerekir: false };
  assert.throws(() => manifestDogrula(kotu), /onaysız olamaz/);
  /* ⚠️ Onaylı hâlin geçebilmesi için TETİKLEYİCİLER de düzeltilmeli: dış işlem
     ajanı otomatik/manuel tetiklenemiyor (aşağıdaki ayrı test). Fikstürü
     düzeltmek, kuralı gevşetmek DEĞİL: iki kural da doğru ve ikisi de geçerli
     bir manifestte aynı anda sağlanmalı. */
  assert.doesNotThrow(() => manifestDogrula({ ...kotu, onayGerekir: true, tetikleyiciler: ['onaySonrasi'] }));
});

test('⚠️⚠️ DIŞ İŞLEM AJANI OTOMATİK YA DA MANUEL TETİKLENEMEZ', () => {
  /* Zamanlayıcı ya da elle tetikleme, onay kapısının YANINDAN geçen ikinci bir
     yol açar: iş başlar, onay ancak sonra sorulur. Yalnız bir insan kararının
     ARDINDAN gelen tetikleyiciler kalıyor. */
  const temel = { ...AJANLAR['icerik-yayini'], ad: 'yayinci' };
  for (const tg of ['gunluk', 'haftalik', 'olay', 'manuel']) {
    assert.throws(
      () => manifestDogrula({ ...temel, tetikleyiciler: [tg] }),
      /otomatik tetiklenemez/,
      `${tg} tetikleyicisi dış işlem ajanında kabul edildi`
    );
  }
  assert.doesNotThrow(() => manifestDogrula({ ...temel, tetikleyiciler: ['onaySonrasi'] }));
  assert.doesNotThrow(() => manifestDogrula({ ...temel, tetikleyiciler: ['zamanli'] }));
});

test('bilinmeyen araç reddediliyor (beyan edilmeyen yetenek kullanılamaz)', () => {
  const kotu = { ...AJANLAR['sss-tazeleme'], izinliAraclar: ['shell.calistir'] };
  assert.throws(() => manifestDogrula(kotu), /bilinmeyen araç/);
});

test('araçsız ajan reddediliyor', () => {
  assert.throws(() => manifestDogrula({ ...AJANLAR['sss-tazeleme'], izinliAraclar: [] }), /boş olamaz/);
});

test('tavanlar pozitif olmalı', () => {
  for (const [alan, deger] of [['enFazlaCagri', 0], ['enFazlaMaliyetMikroUsd', 0], ['zamanAsimiMs', 10]]) {
    assert.throws(
      () => manifestDogrula({ ...AJANLAR['sss-tazeleme'], [alan]: deger }),
      new RegExp(alan)
    );
  }
});

test('bilinmeyen ajan sessizce geçmiyor', () => {
  assert.throws(() => manifestAl('boyle-bir-ajan-yok'), /Bilinmeyen ajan/);
});

test('araç listesi kapalı küme (yeni araç manifest.js\'e yazılmadan kullanılamaz)', () => {
  assert.ok(ARACLAR.length >= 3);
  for (const m of Object.values(AJANLAR)) {
    for (const a of m.izinliAraclar) assert.ok(ARACLAR.includes(a));
  }
});

/* ───────────────── koşum ───────────────── */

test('başarılı koşum COMPLETED yazıyor ve bağlamı kuruyor', async () => {
  prisma.__reset();
  let gorulenIzlem = null;
  const r = await ajaniKosur('sss-tazeleme', {
    tenantId: 't1',
    workspaceId: 'w1',
    calistir: () => { gorulenIzlem = izlem(); return { sssSayisi: 2, degisti: true }; },
  });

  assert.equal(r.durum, DURUMLAR.COMPLETED);
  assert.deepEqual(r.sonuc, { sssSayisi: 2, degisti: true });
  // ⚠️ Bağlam koşumun İÇİNDE kurulu olmalı: LLM kaydı buradan izlemId alıyor.
  assert.equal(gorulenIzlem.izlemId, r.izlemId);
  assert.equal(gorulenIzlem.tenantId, 't1');
  assert.equal(gorulenIzlem.is, 'sss-tazeleme');

  const [k] = await prisma.agentRun.findMany({});
  assert.equal(k.durum, 'COMPLETED');
  assert.equal(k.ajanAdi, 'sss-tazeleme');
  assert.equal(k.ajanSurumu, AJANLAR['sss-tazeleme'].surum);
  assert.ok(k.bitis, 'bitiş damgası yazılmadı');
});

test('⚠️ hata FIRLATMIYOR, FAILED olarak kaydediliyor (nöbet durmasın)', async () => {
  prisma.__reset();
  const r = await ajaniKosur('sss-tazeleme', {
    tenantId: 't1',
    calistir: () => { throw new Error('sağlayıcı patladı'); },
  });
  assert.equal(r.durum, DURUMLAR.FAILED);
  assert.equal(r.sonuc, null);
  const [k] = await prisma.agentRun.findMany({});
  assert.equal(k.durum, 'FAILED');
  assert.equal(k.hataKodu, 'AGENT_ERROR');
  assert.match(k.hataMesaji, /sağlayıcı patladı/);
});

test('⚠️⚠️ zaman aşımı gerçekten fırlatıyor (mekanizma doğrudan sınandı)', async () => {
  /* ⚠️ İLK YAZIMDA BU TEST YALANCIYDI: adı "zaman aşımı" idi ama KISA bir işi
     koşturup COMPLETED bekliyordu, yani zaman aşımı yolunu HİÇ çalıştırmıyordu.
     Manifest tavanı 120 sn olduğu için gerçek koşumla sınamak süiti iki dakika
     yavaşlatırdı; mekanizma bu yüzden doğrudan sınanıyor. */
  const asla = new Promise(() => {});
  await assert.rejects(() => zamanAsimiyla(asla, 20), (e) => {
    assert.equal(e.kod, 'AGENT_TIMEOUT');
    assert.match(e.message, /zaman aşımına/);
    return true;
  });
});

test('zaman aşımından önce biten iş sonucunu döndürüyor', async () => {
  const sonuc = await zamanAsimiyla(Promise.resolve('bitti'), 5000);
  assert.equal(sonuc, 'bitti');
});

test('⚠️ zamanlayıcı süreci ayakta TUTMUYOR (unref)', async () => {
  /* Zamanlayıcı unref edilmezse iş erken bitse bile worker kapanmaz ve süit
     asılır; bu depoda ölçülmüş tuzak (Redis açan testlerin disconnect kuralı). */
  const src = oku('services/agents/kosum.js');
  assert.ok(/unref/.test(src), 'zamanlayıcı unref edilmiyor');
});

/* ───────────────── harcama ───────────────── */

test('⚠️⚠️ harcama LlmCall\'dan TOPLANIYOR, ikinci kez saklanmıyor', async () => {
  prisma.__reset();
  const yazimlar = [];
  const r = await ajaniKosur('sss-tazeleme', {
    tenantId: 't1',
    calistir: async () => {
      // Koşumun bağlamı içinde: kayıt izlemId'yi ALS'den alıyor.
      llmCagrisiKaydet({
        saglayici: 'gemini',
        raw: { usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 2, thoughtsTokenCount: 5, totalTokenCount: 17 } },
        yazimlar,
      });
      await Promise.all(yazimlar);
      return 'ok';
    },
  });

  const satirlar = await prisma.llmCall.findMany({});
  assert.equal(satirlar.length, 1);
  assert.equal(satirlar[0].izlemId, r.izlemId, 'LLM kaydı koşuma bağlanmadı');
  assert.equal(r.harcama.cagri, 1);

  const [k] = await prisma.agentRun.findMany({});
  assert.equal(k.cagriSayisi, 1);
});

test('⚠️⚠️ fiyat tablosu yoksa "geçti" DEĞİL "ölçülemedi" yazılıyor', async () => {
  prisma.__reset();
  const yazimlar = [];
  const r = await ajaniKosur('sss-tazeleme', {
    tenantId: 't1',
    calistir: async () => {
      llmCagrisiKaydet({
        saglayici: 'gemini',
        raw: { usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1, totalTokenCount: 2 } },
        yazimlar,
      });
      await Promise.all(yazimlar);
    },
  });
  // Test ortamında fiyat tablosu tanımlı değil -> maliyet null -> ölçülemedi.
  assert.equal(r.butceOlculemedi, true);
  assert.equal(r.butceAsildi, false, '"ölçülemedi" ile "aşmadı" karıştırılmamalı');
  const [k] = await prisma.agentRun.findMany({});
  assert.equal(k.butceOlculemedi, true);
  assert.equal(k.maliyetMikroUsd, null, 'ölçülemeyen maliyet 0 yazılırsa bedava görünür');
});

test('⚠️ ÇAĞRI TAVANI aşılırsa COMPLETED değil DEGRADED', async () => {
  prisma.__reset();
  const tavan = AJANLAR['sss-tazeleme'].enFazlaCagri;
  const yazimlar = [];
  const r = await ajaniKosur('sss-tazeleme', {
    tenantId: 't1',
    calistir: async () => {
      for (let i = 0; i <= tavan; i += 1) {
        llmCagrisiKaydet({ saglayici: 'gemini', raw: null, yazimlar });
      }
      await Promise.all(yazimlar);
    },
  });
  assert.equal(r.harcama.cagri, tavan + 1);
  assert.equal(r.durum, DURUMLAR.DEGRADED, 'tavan aşımı temiz COMPLETED sayılamaz');
});

test('kosumHarcamasi ölçülemeyen satırları ayrı sayıyor', async () => {
  prisma.__reset();
  await prisma.llmCall.create({ data: { izlemId: 'x1', amac: 'a', saglayici: 'g', maliyetMikroUsd: 100 } });
  await prisma.llmCall.create({ data: { izlemId: 'x1', amac: 'a', saglayici: 'g', maliyetMikroUsd: null } });
  await prisma.llmCall.create({ data: { izlemId: 'BASKA', amac: 'a', saglayici: 'g', maliyetMikroUsd: 999 } });
  const h = await kosumHarcamasi('x1');
  assert.equal(h.cagri, 2, 'başka koşumun satırı sızdı');
  assert.equal(h.mikroUsd, 100);
  assert.equal(h.olculemeyen, 1);
});

/* ───────────────── yapısal ───────────────── */

test('⚠️⚠️ manifest KODDA, veritabanında değil (güvenlik sınırı)', () => {
  const sema = oku('prisma/schema.prisma');
  const govde = sema.slice(sema.indexOf('model AgentRun'));
  const blok = govde.slice(0, govde.indexOf('\n}'));
  for (const yasak of ['izinliAraclar', 'enFazlaMaliyet', 'onayGerekir', 'zamanAsimi']) {
    assert.ok(
      !blok.includes(yasak),
      `AgentRun şemasında "${yasak}" var: araç izni ve bütçe veritabanına taşınırsa `
      + 'kod incelemesinden geçmeden değiştirilebilir olur.'
    );
  }
});

test('⚠️ ikinci durum sözlüğü kurulmadı: AnalysisState kullanılıyor', () => {
  const sema = oku('prisma/schema.prisma');
  const govde = sema.slice(sema.indexOf('model AgentRun'));
  assert.match(govde.slice(0, govde.indexOf('\n}')), /durum\s+AnalysisState/);
  assert.ok(!/enum AgentRunState/.test(sema), 'ajanlara özel ikinci durum enum\'u açılmış');
});

test('⚠️ bütçenin SONRADAN-KONTROL olduğu koda yazılı (abartılı iddia yok)', () => {
  const src = oku('services/agents/kosum.js') + oku('services/agents/manifest.js');
  assert.ok(/SONRADAN-KONTROL/.test(src), 'bütçenin sınırı yazılmamış');
  assert.ok(/ÖNCEDEN-KAPI DEĞİL/.test(src));
});

test('nöbet SSS tazelemeyi ajan sözleşmesinden geçiriyor (ölü kod değil)', () => {
  const src = oku('services/scheduler/agentHeartbeat.js');
  assert.ok(src.includes("ajaniKosur('sss-tazeleme'"), 'ajan gerçek bir akışa bağlı değil');
  assert.ok(src.includes('refreshTenantFaqs('), 'işin kendisi kaybolmuş');
});
