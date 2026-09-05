/**
 * AGI RAG BESLEMESİ nöbetçileri.
 *
 * ⚠️⚠️ İKİ ASIL İDDİA:
 *    1. STRATEJİ HAFIZASI BESLEMEYE GİRMEZ. O, markanın İÇ kararları; dışarıya
 *       açmak rakibe strateji servis etmek olurdu.
 *    2. MÜHÜR "bu bilgi DOĞRUDUR" DEMEZ, "bu bilgiyi BİZ VERDİK" der. İkisini
 *       karıştırmak, dışarıdaki bir ajanın doğrulanmamış bir olguya güvenip
 *       karar vermesi demek.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ragBeslemesi, IZINLI_ALANLAR, BESLEME_SURUMU, ekle } from '../services/agi/ragBesleme.js';
import { olguOzeti, olguPaketle, muhurluMu, kanonik } from '../services/agi/muhur.js';
import prisma from '../services/db/prisma.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const T = 't1';

async function kur({ profil = {}, tenant = {} } = {}) {
  prisma.__reset();
  await prisma.tenant.create({
    data: {
      id: T, name: 'Lagant Yapı', url: 'https://ornek.com',
      businessType: 'HomeAndConstructionBusiness', industryKeywords: [],
      ...tenant,
    },
  });
  if (profil !== null) {
    /* ⚠️ Rıza VARSAYILAN KAPALI; testler açıkça açıyor (bkz. rıza nöbetçisi). */
    await prisma.brandProfile.create({ data: { tenantId: T, aiFeedEnabled: true, ...profil } });
  }
}

/* ───────────────── güvenlik: ne çıkar, ne çıkmaz ───────────────── */

test('⚠️⚠️ STRATEJİ HAFIZASI beslemeye GİRMİYOR', async () => {
  await kur();
  await prisma.strategyDocument.create({
    data: { tenantId: T, tur: 'KONUMLANDIRMA', baslik: 'Rakip X\'e karşı fiyatla değil ölçümle' },
  });
  const b = await ragBeslemesi({ tenantId: T });
  const metin = JSON.stringify(b);
  assert.ok(!metin.includes('Rakip X'), 'iç strateji dışarıya sızdı');
  assert.ok(!/KONUMLANDIRMA|ICP|strateji/i.test(metin), 'strateji kavramı beslemede');
});

test('⚠️⚠️ BEYAZ LİSTE: kayıtsız alan beslemeye çıkmıyor', async () => {
  await kur({ profil: { legalName: 'Lagant Yapı A.Ş.' } });
  const b = await ragBeslemesi({ tenantId: T });
  for (const o of b.olgular) {
    assert.ok(IZINLI_ALANLAR.includes(o.alan), `beyaz listede olmayan alan sızdı: ${o.alan}`);
  }
});

test('⚠️⚠️ BEYAZ LİSTE KAPISI GERÇEKTEN REDDEDİYOR (mutasyon yakalansın)', () => {
  /* ⚠️ İLK NÖBETÇİM ZAYIFTI: üretilen olguların listede olduğunu kontrol
     ediyordu, ama `ekle` zaten yalnız listedeki adlarla çağrılıyor, yani kapı
     KALDIRILSA BİLE test yeşil kalıyordu (mutasyonla ölçüldü). Kapı doğrudan
     sınanmalı: listede olmayan bir ad REDDEDİLMELİ. Beyaz listenin bütün
     değeri GELECEKTE eklenecek alanı sessizce sızdırmamak. */
  const liste = [];
  ekle(liste, 'icpTanimi', 'KOBİ pazarlama sorumlusu');
  ekle(liste, 'stratejiNotu', 'rakibe karşı konum');
  assert.equal(liste.length, 0, 'beyaz listede olmayan alan beslemeye girdi');

  ekle(liste, 'telefon', '0212');
  assert.equal(liste.length, 1, 'izinli alan reddedildi');
});

test('⚠️ iç kimlikler ve maliyet beslemede yok', async () => {
  await kur({ profil: { legalName: 'X' } });
  const metin = JSON.stringify(await ragBeslemesi({ tenantId: T }));
  for (const yasak of ['workspaceId', 'tenantId', 'mikroUsd', 'maliyet', 'llmCall', 'lockedFields']) {
    assert.ok(!metin.includes(yasak), `iç alan sızdı: ${yasak}`);
  }
});

/* ───────────────── uydurma yok ───────────────── */

test('⚠️⚠️ BİLİNMEYEN ALAN beslemede YER ALMIYOR (null da yazılmıyor)', async () => {
  await kur({ profil: { legalName: 'Yalnız ad var' } });
  const b = await ragBeslemesi({ tenantId: T });
  const alanlar = b.olgular.map((o) => o.alan);
  assert.ok(!alanlar.includes('telefon'), 'olmayan telefon alanı beslemeye kondu');
  assert.ok(!alanlar.includes('garantiSartlari'));
  for (const o of b.olgular) {
    assert.notEqual(o.deger, null, '"alan var ama boş" iddiası ediliyor');
  }
});

test('boş dizi ve boş metin olgu üretmiyor', async () => {
  await kur({ profil: { legalName: 'X', serviceAreas: [], warrantyTerms: '   ' } });
  const alanlar = (await ragBeslemesi({ tenantId: T })).olgular.map((o) => o.alan);
  assert.ok(!alanlar.includes('hizmetBolgeleri'));
  assert.ok(!alanlar.includes('garantiSartlari'));
});

test('⚠️⚠️ RIZA KAPISI: müşteri açmadıkça besleme YOK (varsayılan kapalı)', async () => {
  /* Köprü kimlik doğrulamasız. Rıza kapısı düşerse, HERKESİN marka adresi,
     telefonu ve e-postası tek çağrıyla dışarı açılır. */
  await kur({ profil: { legalName: 'X', phone: '0212', aiFeedEnabled: false } });
  assert.equal(await ragBeslemesi({ tenantId: T }), null, 'kapalı besleme servis edildi');
});

test('⚠️⚠️ PROFİLİ OLMAYAN kiracı da KAPALI sayılıyor', async () => {
  /* "Kayıt yok" bir onay değildir. `profil?.aiFeedEnabled !== true` yerine
     `profil?.aiFeedEnabled === false` yazılsaydı, profili hiç olmayan her
     kiracı sessizce AÇIK olurdu ve bu, en kalabalık grup. */
  await kur({ profil: null });
  assert.equal(await ragBeslemesi({ tenantId: T }), null, 'profilsiz kiracı yayınlandı');
});

test('⚠️ KAPALI ile YOK ayırt EDİLEMİYOR (müşteri listesi sayılamasın)', async () => {
  await kur({ profil: { legalName: 'X', aiFeedEnabled: false } });
  const kapali = await ragBeslemesi({ tenantId: T });
  prisma.__reset();
  const yok = await ragBeslemesi({ tenantId: T });
  assert.equal(kapali, yok, 'kapalı kiracı, var olmayandan ayırt edilebiliyor');
});

test('olmayan kiracı boş besleme değil null dönüyor', async () => {
  prisma.__reset();
  assert.equal(await ragBeslemesi({ tenantId: 'yok' }), null);
});

test('kapsamsız çağrı fırlatıyor', async () => {
  await assert.rejects(() => ragBeslemesi({}), /tenantId zorunlu/);
});

/* ───────────────── işlemsel veri ───────────────── */

test('⚠️⚠️ İŞLEMSEL VERİ yalnız KULLANICININ GİRDİĞİ tablodan geliyor', async () => {
  /* Site metninden çıkarılmış bir fiyatı AGI'ye "gerçek fiyat" diye sunmak,
     yanlış fiyatla satış demek olurdu. */
  await kur({
    profil: {
      legalName: 'X',
      offerings: [{ name: 'Boya', price: 1200, currency: 'TRY', unit: 'm2' }],
      warrantyTerms: '2 yıl',
      deliveryTerms: '5 iş günü',
    },
  });
  const b = await ragBeslemesi({ tenantId: T });
  const teklif = b.olgular.find((o) => o.alan === 'teklifler');
  assert.ok(teklif, 'teklifler beslemede yok');
  assert.equal(teklif.dogrulama, 'KULLANICI_GIRDI',
    'fiyat çıkarım olarak işaretlenirse tüketici onu doğrulanmış sanar');
  assert.equal(teklif.deger[0].price, 1200);

  const garanti = b.olgular.find((o) => o.alan === 'garantiSartlari');
  assert.equal(garanti.dogrulama, 'KULLANICI_GIRDI');
});

test('⚠️ ÇIKARIM olan alan öyle işaretleniyor (SSS, llms.txt, sektör)', async () => {
  await kur({
    profil: { legalName: 'X' },
    tenant: { faqItems: [{ question: 's', answer: 'c' }], llmsTxtContent: '# Marka' },
  });
  const b = await ragBeslemesi({ tenantId: T });
  for (const alan of ['sikSorulanlar', 'llmsTxt', 'sektor']) {
    const o = b.olgular.find((x) => x.alan === alan);
    assert.ok(o, `${alan} yok`);
    assert.equal(o.dogrulama, 'CIKARIM', `${alan} kullanıcı girdisi gibi sunuluyor`);
  }
});

/* ───────────────── köken ve mühür ───────────────── */

test('her olgu köken alanlarını taşıyor', async () => {
  await kur({ profil: { legalName: 'X', phone: '0212' } });
  for (const o of (await ragBeslemesi({ tenantId: T })).olgular) {
    for (const alan of ['alan', 'deger', 'kaynak', 'dogrulama', 'guven', 'ozet']) {
      assert.ok(alan in o, `${o.alan}: ${alan} eksik`);
    }
  }
});

test('⚠️ özet DEĞİŞİM TESPİTİ: değer değişince özet değişiyor', () => {
  const a = olguOzeti({ alan: 'telefon', deger: '0212', kaynakUrl: 'https://x.com' });
  const b = olguOzeti({ alan: 'telefon', deger: '0216', kaynakUrl: 'https://x.com' });
  const c = olguOzeti({ alan: 'telefon', deger: '0212', kaynakUrl: 'https://y.com' });
  assert.notEqual(a, b, 'değer değişti, özet aynı');
  assert.notEqual(a, c, 'kaynak değişti, özet aynı');
  assert.equal(a, olguOzeti({ alan: 'telefon', deger: '0212', kaynakUrl: 'https://x.com' }), 'özet kararsız');
});

test('⚠️ kanonik metin ALAN SIRASINA bağlı değil, sabit', () => {
  /* `JSON.stringify` nesne üzerinde kullanılsaydı anahtar sırası özeti
     değiştirir ve tüketici olguyu "değişmiş" sanardı. */
  const src = readFileSync(path.join(KOK, 'services/agi/muhur.js'), 'utf8');
  const kod = src.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(kod, /\[String\(alan\), d, String\(kaynakUrl \|\| ''\), an\]\.join/,
    'kanonik biçim elle sıralı değil');
});

test('⚠️⚠️ ANAHTAR YOKKEN MÜHÜR UYDURULMUYOR', async () => {
  /* Test ortamında AGI_MUHUR_ANAHTARI tanımlı değil. */
  assert.equal(muhurluMu(), false, 'ön koşul: test ortamında anahtar yok');
  const o = olguPaketle({ alan: 'telefon', deger: '0212' });
  assert.equal(o.muhur, null, 'anahtarsız sahte imza üretildi');

  await kur({ profil: { legalName: 'X' } });
  const b = await ragBeslemesi({ tenantId: T });
  assert.equal(b.muhurlu, false, 'besleme mühürsüz olduğunu söylemiyor');
});

test('⚠️⚠️ MÜHÜR DOĞRULUK İDDİASI DEĞİL ve bu koda yazılı', () => {
  const src = readFileSync(path.join(KOK, 'services/agi/muhur.js'), 'utf8');
  assert.match(src, /BU BİLGİ DOĞRUDUR" DEMİYOR/, 'mührün sınırı yazılmamış');
  assert.match(src, /BİZ VERDİK/);
});

/* ───────────────── sözleşme ───────────────── */

test('besleme sürüm ve açıklama taşıyor', async () => {
  await kur({ profil: { legalName: 'X' } });
  const b = await ragBeslemesi({ tenantId: T });
  assert.equal(b.surum, BESLEME_SURUMU);
  assert.ok(b.uretildi, 'üretim anı yok');
  assert.match(b.not, /kamuya açık/, 'beslemenin kapsamı okunmuyor');
  assert.equal(b.olguSayisi, b.olgular.length);
});

test('⚠️ uç KAMUYA AÇIK ve yalnız GET (dışarıya okutuyor, yazdırmıyor)', () => {
  /* ⚠️ NÖBETÇİ DARALTILDI (09-05): önce DOSYADA `authenticate` geçmesin diye
     bakıyordu ve aynı dosyaya kimlik doğrulamalı bir ÖNİZLEME ucu eklenince
     doğru biçimde kırmızıya döndü. Ama iddia hiçbir zaman "bu dosyada kimlik
     kapısı olmasın" değildi; iddia "KAMUYA AÇIK BESLEME ucu kapı ARKASINA
     GEÇMESİN"di. Nöbetçi artık rotanın KENDİ satırına bakıyor, yani hem
     gevşemedi hem de yanlış yeri kollamıyor. */
  const rota = readFileSync(path.join(KOK, 'routes/agi.js'), 'utf8');
  const kod = rota.replace(/\/\*[\s\S]*?\*\//g, '');

  const acikRota = kod.slice(kod.indexOf("router.get('/rag-feed/:tenantId'"));
  const acikSatir = acikRota.slice(0, acikRota.indexOf(';') + 1);
  assert.ok(acikSatir.includes("router.get('/rag-feed/:tenantId'"), 'kamuya açık rota bulunamadı');
  assert.ok(!/authenticate|requireTenantAccess|checkRole/.test(acikSatir),
    'kamuya açık besleme kimlik kapısı arkasına geçmiş; gerekçe de güncellenmeli');
  assert.match(acikSatir, /edgeLimiter/, 'kamuya açık uç sınırlayıcısız');

  assert.ok(!/router\.(post|put|patch|delete)/.test(kod), 'köprü dışarıdan yazma kabul ediyor');
});

test('⚠️⚠️ ÖNİZLEME UCU KİMLİK VE KAPSAM KAPISI ARKASINDA', () => {
  /* Önizleme rıza kapısını atlıyor; atlarken kimlik kapısını da atlasaydı,
     kapalı bir beslemeyi HERKES okuyabilirdi. */
  const kod = readFileSync(path.join(KOK, 'routes/agi.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const i = kod.indexOf("'/agi/:tenantId/onizleme'");
  assert.ok(i > -1, 'önizleme ucu yok');
  const blok = kod.slice(i, kod.indexOf(');', i));
  assert.match(blok, /authenticate/, 'önizleme kimlik doğrulaması olmadan açık');
  assert.match(blok, /requireTenantAccess/, 'önizlemede kapsam kapısı yok');
});

test('⚠️ olmayan kiracıda 404 (boş besleme değil)', () => {
  const src = readFileSync(path.join(KOK, 'controllers/agiController.js'), 'utf8');
  assert.match(src, /status\(404\)/, 'var olmayan marka var gibi gösteriliyor');
});
