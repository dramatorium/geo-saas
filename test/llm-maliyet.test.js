/**
 * LLM ÇAĞRI MALİYETİ nöbetçileri.
 *
 * ⚠️⚠️ BU DOSYANIN ASIL İDDİASI "maliyet hesaplanıyor" DEĞİL, "bilinmeyen
 *    maliyet SIFIR YAZILMIYOR". Faz 0'da ölçülen boşluk buydu ve bu depoda
 *    aynı hata sınıfı üç kez yakalandı (kenar verisi yokken bütün sayfaları
 *    yetim ilan etmek, kotası biten motoru sıfır skor saymak). Fiyatı bilinmeyen
 *    bir çağrıya 0 yazmak "bedavaya çalıştı" demektir ve bütçe tavanı yanlış
 *    yerden geçer.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  jetonCikar,
  modelAdi,
  fiyatTablosu,
  maliyetHesapla,
  FIYAT_DURUMU,
} from '../services/llm/maliyet.js';
import { llmCagrisiKaydet, amacBelirle } from '../services/llm/kayit.js';
import { izlemIle } from '../services/observability/izlem.js';
import prisma from '../services/db/prisma.js';

const kok = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(kok, p), 'utf8');

/* ───────────────── jeton çıkarımı ───────────────── */

test('Gemini kullanım bloğu okunuyor', () => {
  const j = jetonCikar(
    { usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 40, totalTokenCount: 160 } },
    'gemini'
  );
  assert.deepEqual(j, { girdi: 120, cikti: 40, dusunce: null, toplam: 160, kaynak: 'saglayici' });
});

test('OpenAI kullanım bloğu okunuyor', () => {
  const j = jetonCikar(
    { usage: { prompt_tokens: 300, completion_tokens: 90, total_tokens: 390 } },
    'openai'
  );
  assert.deepEqual(j, {
    girdi: 300, cikti: 90, dusunce: null, toplam: 390, kaynak: 'saglayici', ciftSayim: true,
  });
});

/* ───────────── düşünme jetonu: CANLI ÖLÇÜMDEN gelen gerileme testi ───────────── */

test('⚠️⚠️ GEMİNİ DÜŞÜNME JETONU okunuyor (canlı ölçümün gerçek sayıları)', () => {
  /* 2026-09-03, üretimdeki ilk çağrı. Bu sayılar uydurulmadı, ölçüldü:
     10 + 2 + 63 = 75. İlk sürüm yalnız 12'sini sayıyordu. */
  const j = jetonCikar(
    { usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 2, thoughtsTokenCount: 63, totalTokenCount: 75 } },
    'gemini'
  );
  assert.equal(j.dusunce, 63);
  assert.equal(j.toplam, 75);
});

test('⚠️⚠️ maliyet DÜŞÜNME JETONUNU çıktı fiyatından sayıyor (altı kat eksik ölçüm hatası)', () => {
  const tablo = { m: { girdi: 1, cikti: 10 } };
  const r = maliyetHesapla({ model: 'm', girdi: 10, cikti: 2, dusunce: 63, tablo });
  // 10x1 + (2+63)x10 = 10 + 650 = 660
  assert.equal(r.mikroUsd, 660);
  const dusuncesiz = maliyetHesapla({ model: 'm', girdi: 10, cikti: 2, tablo });
  assert.equal(dusuncesiz.mikroUsd, 30);
  assert.ok(r.mikroUsd > dusuncesiz.mikroUsd * 20, 'düşünme jetonu maliyeti baskın; sayılmazsa tavan hiçbir şey tutmaz');
});

test('⚠️⚠️ OpenAI\'de düşünme jetonu ÇİFT SAYILMIYOR (çıktının içinde geliyor)', () => {
  /* Gemini `thoughtsTokenCount`u çıktının DIŞINDA, OpenAI `reasoning_tokens`ı
     `completion_tokens` İÇİNDE sayıyor. Aynı formülü ikisine uygulamak
     OpenAI'da maliyeti şişirirdi. */
  const j = jetonCikar(
    { usage: { prompt_tokens: 10, completion_tokens: 65, total_tokens: 75, completion_tokens_details: { reasoning_tokens: 63 } } },
    'openai'
  );
  assert.equal(j.dusunce, 63);
  assert.equal(j.ciftSayim, true);
  const tablo = { m: { girdi: 1, cikti: 10 } };
  const r = maliyetHesapla({ model: 'm', girdi: j.girdi, cikti: j.cikti, dusunce: j.dusunce, ciftSayim: j.ciftSayim, tablo });
  // 10x1 + 65x10 = 660  (63 ikinci kez EKLENMİYOR)
  assert.equal(r.mikroUsd, 660);
});

test('⚠️⚠️ kullanım bloğu YOKSA jetonlar SIFIR değil NULL', () => {
  for (const [raw, saglayici] of [
    [null, 'gemini'],
    [{}, 'gemini'],
    [{ candidates: [] }, 'gemini'],
    [{}, 'openai'],
    [{ usageMetadata: { promptTokenCount: 5 } }, 'openai'], // yanlış sağlayıcı biçimi
  ]) {
    const j = jetonCikar(raw, saglayici);
    assert.equal(j.kaynak, 'yok', `${saglayici} / ${JSON.stringify(raw)}`);
    assert.equal(j.girdi, null);
    assert.equal(j.cikti, null);
    assert.equal(j.toplam, null);
  }
});

test('toplam gelmezse girdi+çıktıdan türetiliyor', () => {
  const j = jetonCikar({ usage: { prompt_tokens: 10, completion_tokens: 7 } }, 'openai');
  assert.equal(j.toplam, 17);
});

test('negatif ya da sayı olmayan jeton reddediliyor', () => {
  const j = jetonCikar({ usage: { prompt_tokens: -3, completion_tokens: 'çok' } }, 'openai');
  assert.equal(j.kaynak, 'yok');
});

/* ───────────────── fiyatlandırma ───────────────── */

const TABLO = { 'gemini-2.5-flash': { girdi: 0.30, cikti: 2.50 } };

test('maliyet mikro-dolar olarak hesaplanıyor', () => {
  // 1.000 jeton x 0,30 $/1M = 300 mikro-dolar; 200 x 2,50 = 500. Toplam 800.
  const r = maliyetHesapla({ model: 'gemini-2.5-flash', girdi: 1000, cikti: 200, tablo: TABLO });
  assert.equal(r.durum, FIYAT_DURUMU.HESAPLANDI);
  assert.equal(r.mikroUsd, 800);
});

test('⚠️⚠️ fiyatı tanımsız model SIFIR değil NULL maliyet veriyor', () => {
  const r = maliyetHesapla({ model: 'bilinmeyen-model', girdi: 1000, cikti: 200, tablo: TABLO });
  assert.equal(r.durum, FIYAT_DURUMU.FIYAT_YOK);
  assert.equal(r.mikroUsd, null, 'bilinmeyen fiyat 0 yazılırsa "bedavaya çalıştı" yalanı olur');
});

test('⚠️⚠️ jeton yoksa maliyet NULL ve durumu JETON_YOK', () => {
  const r = maliyetHesapla({ model: 'gemini-2.5-flash', girdi: null, cikti: null, tablo: TABLO });
  assert.equal(r.durum, FIYAT_DURUMU.JETON_YOK);
  assert.equal(r.mikroUsd, null);
});

test('⚠️⚠️ ÖNEK EŞLEŞMESİ YOK: gpt-4o fiyatı gpt-4o-mini\'ye uygulanmıyor', () => {
  const tablo = { 'gpt-4o': { girdi: 2.50, cikti: 10 } };
  const r = maliyetHesapla({ model: 'gpt-4o-mini', girdi: 1000, cikti: 1000, tablo });
  assert.equal(r.durum, FIYAT_DURUMU.FIYAT_YOK);
  assert.equal(r.mikroUsd, null, 'mini onlarca kat ucuz; önek eşleşmesi sessiz ve büyük hata olurdu');
});

test('bozuk fiyat satırı FIYAT_YOK veriyor, patlamıyor', () => {
  for (const satir of [{ girdi: 'bedava' }, { girdi: -1, cikti: 2 }, { cikti: 2 }, 'metin', null]) {
    const r = maliyetHesapla({ model: 'm', girdi: 10, cikti: 10, tablo: { m: satir } });
    assert.equal(r.durum, FIYAT_DURUMU.FIYAT_YOK);
    assert.equal(r.mikroUsd, null);
  }
});

test('⚠️ bozuk JSON fiyat tablosu boş tabloya düşüyor, fırlatmıyor', () => {
  assert.deepEqual(fiyatTablosu('{bozuk'), {});
  assert.deepEqual(fiyatTablosu('[1,2]'), {}, 'dizi tablo değildir');
  assert.deepEqual(fiyatTablosu(''), {});
  assert.deepEqual(fiyatTablosu('{"m":{"girdi":1,"cikti":2}}'), { m: { girdi: 1, cikti: 2 } });
});

/* ───────────────── model adı ───────────────── */

test('⚠️ model adı ÖNCE yanıttan okunuyor (sağlayıcı takma adı sürüme çözüyor)', () => {
  assert.equal(modelAdi({ model: 'gpt-4o-2024-08-06' }, 'openai'), 'gpt-4o-2024-08-06');
});

test('yanıt model taşımıyorsa ayara düşülüyor (Gemini adresi kullanıyor)', () => {
  const ad = modelAdi({ usageMetadata: {} }, 'gemini');
  assert.ok(ad === null || typeof ad === 'string');
});

/* ───────────────── amaç türetimi ───────────────── */

test('amaç bağlamdan türetiliyor, açık amaç önceliği alıyor', () => {
  assert.equal(amacBelirle({ jobType: 'CITATION_SCAN', kaynak: 'job' }), 'CITATION_SCAN');
  assert.equal(amacBelirle({ kaynak: 'cron', is: 'haftalik-nobet' }), 'haftalik-nobet');
  assert.equal(amacBelirle({ kaynak: 'http' }), 'http');
  assert.equal(amacBelirle(null), 'bilinmiyor');
  assert.equal(amacBelirle({ jobType: 'X' }, 'icerik-taslagi'), 'icerik-taslagi');
});

/* ───────────────── kayıt ───────────────── */

test('kayıt bağlamı ALS\'den alıyor: çağrı noktası hiçbir şey geçirmiyor', async () => {
  prisma.__reset();
  const yazimlar = [];
  await izlemIle({ izlemId: 'a'.repeat(32), workspaceId: 'w1', tenantId: 't1', jobType: 'ASSET_GENERATION' }, () => {
    llmCagrisiKaydet({
      saglayici: 'gemini',
      raw: { usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, totalTokenCount: 15 } },
      basarili: true,
      sureMs: 1234,
      yazimlar,
    });
  });
  await Promise.all(yazimlar);

  const satirlar = await prisma.llmCall.findMany({});
  assert.equal(satirlar.length, 1);
  const s = satirlar[0];
  assert.equal(s.workspaceId, 'w1');
  assert.equal(s.tenantId, 't1');
  assert.equal(s.izlemId, 'a'.repeat(32));
  assert.equal(s.amac, 'ASSET_GENERATION');
  assert.equal(s.saglayici, 'gemini');
  assert.equal(s.girdiJeton, 10);
  assert.equal(s.toplamJeton, 15);
  assert.equal(s.jetonKaynagi, 'saglayici');
  assert.equal(s.sureMs, 1234);
  assert.equal(s.basarili, true);
});

test('⚠️ BAŞARISIZ çağrı da satır yazıyor (sağlayıcı arızası teşhis edilebilsin)', async () => {
  prisma.__reset();
  const yazimlar = [];
  await izlemIle({ izlemId: 'b'.repeat(32), tenantId: 't1' }, () => {
    llmCagrisiKaydet({
      saglayici: 'gemini', raw: null, basarili: false,
      hataKodu: 'http_429', sureMs: 40, yazimlar,
    });
  });
  await Promise.all(yazimlar);

  const [s] = await prisma.llmCall.findMany({});
  assert.equal(s.basarili, false);
  assert.equal(s.hataKodu, 'http_429');
  assert.equal(s.maliyetMikroUsd, null);
  assert.equal(s.fiyatDurumu, FIYAT_DURUMU.JETON_YOK);
});

test('bağlam YOKKEN de yazılıyor (ölçüm kaybolmasın)', async () => {
  prisma.__reset();
  const yazimlar = [];
  llmCagrisiKaydet({ saglayici: 'openai', raw: { usage: { prompt_tokens: 1, completion_tokens: 1 } }, yazimlar });
  await Promise.all(yazimlar);
  const [s] = await prisma.llmCall.findMany({});
  assert.equal(s.workspaceId, null);
  assert.equal(s.amac, 'bilinmiyor');
});

test('⚠️⚠️ veritabanı yazımı patlarsa ÜRETİM DÜŞMÜYOR (hata yutuluyor)', async () => {
  const bozukDb = { llmCall: { create: async () => { throw new Error('DB kapalı'); } } };
  const yazimlar = [];
  await assert.doesNotReject(async () => {
    llmCagrisiKaydet({ saglayici: 'gemini', raw: null, db: bozukDb, yazimlar });
    await Promise.all(yazimlar);
  });
});

/* ───────────────── yapısal nöbetçi ───────────────── */

test('⚠️⚠️ generate.js\'teki HER sağlayıcı dalı ölçümden geçiyor', () => {
  const src = oku('services/llm/generate.js');

  /* Ham sağlayıcı çağrısı yalnız `olcVeKaydet` sarmalayıcısının İÇİNDE
     geçmeli. Sarmalayıcısız bir dal eklenirse o çağrının maliyeti sessizce
     kayıt dışı kalır ve bütçe tavanı eksik ölçer. */
  const hamCagrilar = [...src.matchAll(/(geminiRunQuery|openaiEngine\.runQuery|openaiPlain)\s*\(/g)];
  assert.ok(hamCagrilar.length >= 5, 'sağlayıcı çağrıları bulunamadı, desen eskimiş olabilir');

  /* ⚠️⚠️ KURAL DAR TUTULDU, PENCERE ARAMASI DEĞİL. İlk yazımda kural "çağrıdan
     önceki 260 karakterde `olcVeKaydet(` geçsin" idi ve MUTASYONLA DELİK
     ÇIKTI: `return openaiPlain(prompt, opts);` diye sarmalayıcısız bir dal
     yazıldığında, bir ÜSTTEKİ dalın `olcVeKaydet(`i hâlâ pencereye giriyor ve
     nöbetçi yeşil kalıyordu. Pencere gevşekliği, tam da korumak istediğimiz
     hatayı affediyordu.
     Yeni kural: ham sağlayıcı çağrısı YALNIZ bir ok fonksiyonunun gövdesinde
     durabilir (`() => geminiRunQuery(...)`), yani `olcVeKaydet`e geri çağrı
     olarak verilmiş olmalı. Doğrudan çağrılan bir dal anında kırmızı verir. */
  for (const m of hamCagrilar) {
    const oncesi = src.slice(Math.max(0, m.index - 40), m.index);
    // Fonksiyonun kendi tanımı çağrı değildir.
    if (/\bfunction\s+$/.test(oncesi)) continue;
    assert.ok(
      /\(\)\s*=>\s*$/.test(oncesi),
      `ölçülmeyen sağlayıcı çağrısı: ${m[1]} (indeks ${m.index}). `
      + 'Her dal `olcVeKaydet(..., () => cagri())` biçiminde sarılmalı, '
      + 'yoksa o çağrının maliyeti kayıt dışı kalır.'
    );
  }

  // Sarmalayıcının kendisi de duruyor mu (ok fonksiyonu var ama sarmalayıcı yoksa).
  const sarmalayici = (src.match(/olcVeKaydet\(/g) || []).length;
  assert.ok(sarmalayici >= 5, `olcVeKaydet çağrısı beklenenden az: ${sarmalayici}`);
});

test('⚠️ maliyet kaydı ürün akışını BEKLETMİYOR (await edilmiyor)', () => {
  const src = oku('services/llm/kayit.js') + oku('services/llm/generate.js');
  assert.ok(
    !/await\s+llmCagrisiKaydet\(/.test(src),
    'llmCagrisiKaydet await edilirse müşterinin üretimi ölçüm yazımını bekler'
  );
});

test('şemadaki LlmCall alanları kayıt katmanıyla uyuşuyor', () => {
  const sema = oku('prisma/schema.prisma');
  const blok = sema.slice(sema.indexOf('model LlmCall'));
  const govde = blok.slice(0, blok.indexOf('\n}'));
  const kayit = oku('services/llm/kayit.js');
  for (const alan of [
    'izlemId', 'workspaceId', 'tenantId', 'amac', 'saglayici', 'model', 'grounding',
    'girdiJeton', 'ciktiJeton', 'toplamJeton', 'jetonKaynagi', 'maliyetMikroUsd',
    'fiyatDurumu', 'basarili', 'hataKodu', 'sureMs',
  ]) {
    assert.ok(govde.includes(alan), `şemada eksik alan: ${alan}`);
    assert.ok(kayit.includes(alan), `kayıt katmanında yazılmayan alan: ${alan}`);
  }
});
