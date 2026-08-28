/**
 * SAHTE PRISMA <-> GERÇEK İSTEMCİ SAPMA NÖBETÇİSİ.
 *
 * ⚠️⚠️ NEDEN VAR (2026-08-28 karşıt inceleme turu). Süitin tamamı
 *    `test/helpers/fakePrisma.js` üzerinden koşuyor. Sahte istemcinin gerçek
 *    istemciden AYRILDIĞI her nokta, binlerce testin sessizce yanlış ölçtüğü
 *    bir nokta demek. Bu turda ölçülen iki sapma:
 *
 *      1) Sahtede `wordpressInstallation` (küçük `p`) diye HAYALET bir tablo
 *         vardı ve `services/wordpress/connector.js` tam da o adı çağırıyordu.
 *         Üretilen istemcide o delege YOK (`wordPressInstallation`, büyük `P`),
 *         yani makbuz ucu üretimde HER çağrıda `Cannot read properties of
 *         undefined` verip 500 dönüyordu ve `WordPressInstallation` tablosuna
 *         tek satır yazılmıyordu. Süit yeşildi, üstelik bir test YANLIŞ adı
 *         doğruluyordu.
 *      2) Sahte istemci her `create`de satıra `createdAt`/`updatedAt`
 *         damgalıyordu, yani ŞEMADA OLMAYAN kolonları VAR gibi gösteriyordu.
 *         `services/studio/deploymentService.js` bu yüzden
 *         `DeploymentVerification` üzerinde `orderBy: { createdAt }` çağırıyor
 *         ve etki ölçümünün altı kod yolunu birden düşürüyordu.
 *
 * ⚠️ TERS YÖN KUSUR DEĞİL: gerçek istemcide olup sahtede olmayan model
 *    sorun değil, sahte bilerek sadeleştirilmiş. Kusur, sahtede olup gerçekte
 *    OLMAYAN tablo (kimsenin fark etmediği bir 500 demek).
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createFakePrisma } from './helpers/fakePrisma.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TARANAN_DIZINLER = ['controllers', 'services', 'middleware', 'routes', 'workers'];

/** Şemadaki model adları -> Prisma delege adı (YALNIZ ilk harf küçülür). */
function semaDelegeAdlari() {
  const sema = readFileSync(path.join(KOK, 'prisma/schema.prisma'), 'utf8');
  return new Set(
    [...sema.matchAll(/^model\s+(\w+)\s*\{/gm)]
      .map((m) => m[1][0].toLowerCase() + m[1].slice(1)),
  );
}

/**
 * Üretilmiş istemcideki delege adları (`modelProps` birleşimi).
 *
 * ⚠️ `prisma generate` çalışmamış bir ağaçta dosya YOK; o durumda `null`
 *    dönüyoruz ve şemadan türetilen listeye düşüyoruz. CI'da `prisma generate`
 *    testlerden ÖNCE koşuyor, yani orada gerçek liste okunuyor.
 */
function uretilmisDelegeAdlari() {
  const dosya = path.join(KOK, 'node_modules/.prisma/client/index.d.ts');
  if (!existsSync(dosya)) return null;
  const eslesme = readFileSync(dosya, 'utf8').match(/modelProps:\s*([^\n]+)/);
  if (!eslesme) return null;
  const adlar = [...eslesme[1].matchAll(/"(\w+)"/g)].map((m) => m[1]);
  return adlar.length ? new Set(adlar) : null;
}

const URETILMIS = uretilmisDelegeAdlari();
const GERCEK_ADLAR = URETILMIS || semaDelegeAdlari();

function* jsDosyalari(dir) {
  let girisler;
  try { girisler = readdirSync(dir); } catch { return; }
  for (const ad of girisler) {
    const p = path.join(dir, ad);
    if (statSync(p).isDirectory()) yield* jsDosyalari(p);
    else if (p.endsWith('.js')) yield p;
  }
}

/** Yorumları boşlukla doldurur (nöbetçi kendi açıklamasına takılmasın). */
function yorumsuz(kaynak) {
  return kaynak
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|\s)\/\/[^\n]*/g, (m) => m.replace(/[^\n]/g, ' '));
}

/* ═══════ 1) Sahtede tanımlı her tablo GERÇEKTEN var mı ═══════ */

test('⚠️⚠️ sahte istemcide TANIMLI her tablo gerçek istemcide de VAR', () => {
  const sahte = createFakePrisma();
  const tablolar = Object.keys(sahte)
    .filter((k) => sahte[k] && typeof sahte[k].create === 'function');

  assert.ok(tablolar.length > 40, 'sahte istemci beklenenden az tablo taşıyor; tarama bozuk');
  const hayalet = tablolar.filter((ad) => !GERCEK_ADLAR.has(ad));
  assert.deepEqual(hayalet, [],
    `Sahte istemcide var, GERÇEK istemcide YOK: ${hayalet.join(', ')}\n`
    + 'Bu adı çağıran üretim kodu canlıda "Cannot read properties of undefined" ile 500 verir '
    + 'ama süit yeşil kalır. Adı düzelt (Prisma delege adı = model adının yalnız İLK harfi küçük) '
    + 'ya da tabloyu sahteden kaldır.');
});

test('şemadan türetilen delege adları üretilmiş istemciyle BİREBİR aynı', () => {
  /* Delege adı kuralını kilitliyor: `WordPressInstallation` -> `wordPressInstallation`.
     Kural değişirse (ya da şemaya model eklenip `prisma generate` unutulursa)
     yukarıdaki testin dayandığı liste sessizce yanlışlaşırdı. */
  if (!URETILMIS) {
    assert.ok(true, 'üretilmiş istemci yok; şemadan türetme kullanılıyor');
    return;
  }
  const semadan = [...semaDelegeAdlari()].sort();
  assert.deepEqual(semadan, [...URETILMIS].sort(),
    'şema modelleri ile üretilmiş istemcinin `modelProps` listesi ayrışmış: '
    + '`npx prisma generate` çalıştır.');
});

/* ═══════ 2) Üretim kodu var olmayan bir delegeyi çağırıyor mu ═══════ */

test('⚠️⚠️ üretim kodu YALNIZ BÜYÜK/KÜÇÜK HARF farkıyla yanlış delege adı çağırmıyor', () => {
  /* ⚠️ Bu sınıfın belirtisi yok: `prisma.wordpressInstallation` `undefined`
     döner, hata ancak `.findUnique(` çağrılınca ve YALNIZ o kod yolu koşarsa
     çıkar. Statik tarama tek ucuz yakalama yolu.
     ⚠️ Yalnız HARF FARKI olanlar raporlanıyor: Prisma modeli olmayan
        `x.y.z(` biçimleri (başka istemciler) yanlış pozitif üretmesin. */
  const kucukten = new Map([...GERCEK_ADLAR].map((ad) => [ad.toLowerCase(), ad]));
  const bulgular = [];
  for (const dizin of TARANAN_DIZINLER) {
    for (const dosya of jsDosyalari(path.join(KOK, dizin))) {
      const kod = yorumsuz(readFileSync(dosya, 'utf8'));
      for (const m of kod.matchAll(/\b(?:prisma|tx|db|client)\.(\w+)\.(\w+)\s*\(/g)) {
        const ad = m[1];
        if (GERCEK_ADLAR.has(ad)) continue;
        const dogrusu = kucukten.get(ad.toLowerCase());
        if (!dogrusu) continue; // Prisma modeli değil, karışma
        const satir = kod.slice(0, m.index).split('\n').length;
        bulgular.push(`${path.relative(KOK, dosya)}:${satir} -> ${ad} (doğrusu: ${dogrusu})`);
      }
    }
  }
  assert.deepEqual(bulgular, [],
    'Var olmayan bir Prisma delegesi çağrılıyor; üretimde TypeError + 500:\n'
    + bulgular.join('\n'));
});

/* ═══════ 3) Zaman damgası TABLO BAZLI mı ═══════ */

test('⚠️⚠️ sahte istemci ŞEMADA OLMAYAN zaman damgasını uydurmuyor', async () => {
  const db = createFakePrisma();

  const dogrulama = await db.deploymentVerification.create({
    data: { tenantId: 't', deploymentId: 'd', kind: 'IMPACT', passed: true },
  });
  assert.equal(dogrulama.createdAt, undefined,
    'DeploymentVerification.createdAt ŞEMADA YOK; sahte onu uydurursa o kolona '
    + '`orderBy` veren üretim kodu testte yeşil, canlıda 500 olur');
  assert.equal(dogrulama.updatedAt, undefined, 'DeploymentVerification.updatedAt de şemada yok');

  const dagitim = await db.contentDeployment.create({
    data: { tenantId: 't', revisionId: 'r', targetId: 'g' },
  });
  assert.ok(dagitim.createdAt instanceof Date, 'ContentDeployment.createdAt ŞEMADA VAR, damgalanmalı');
  assert.ok(dagitim.updatedAt instanceof Date, 'ContentDeployment.updatedAt ŞEMADA VAR, damgalanmalı');
});

test('her sahte tablo için zaman damgası ŞEMAYLA aynı fikirde', async () => {
  /* Tek tek örnek yerine SÜPÜRME: yeni bir tablo eklenince de kendiliğinden
     denetleniyor. Yukarıdaki iki örnek okunabilirlik için ayrıca duruyor. */
  const sema = readFileSync(path.join(KOK, 'prisma/schema.prisma'), 'utf8');
  const kolonlar = new Map();
  let aktif = null;
  for (const rawLine of sema.split('\n')) {
    const line = rawLine.replace(/\/\/.*$/, '');
    const model = line.match(/^\s*model\s+(\w+)\s*\{/);
    if (model) {
      aktif = new Set();
      kolonlar.set(model[1][0].toLowerCase() + model[1].slice(1), aktif);
      continue;
    }
    if (!aktif) continue;
    if (/^\s*\}/.test(line)) { aktif = null; continue; }
    const alan = line.match(/^\s{2,}(\w+)\s+\S/);
    if (alan) aktif.add(alan[1]);
  }

  const db = createFakePrisma();
  const sapma = [];
  for (const tablo of Object.keys(db)) {
    if (!db[tablo] || typeof db[tablo].create !== 'function') continue;
    const beklenen = kolonlar.get(tablo);
    if (!beklenen) continue; // 1. test zaten alarm veriyor
    const satir = await db[tablo].create({ data: { id: `x-${tablo}` } });
    for (const kolon of ['createdAt', 'updatedAt']) {
      const varMi = satir[kolon] !== undefined;
      if (varMi !== beklenen.has(kolon)) {
        sapma.push(`${tablo}.${kolon}: sahte=${varMi} şema=${beklenen.has(kolon)}`);
      }
    }
  }
  assert.deepEqual(sapma, [], `zaman damgası sahte ile şema arasında ayrışıyor:\n${sapma.join('\n')}`);
});

test('⚠️ ŞEMADA OLMAYAN kolona `orderBy` verilirse sahte istemci FIRLATIYOR', async () => {
  /* Gerçek Prisma burada PrismaClientValidationError fırlatıyor. Sahte istemci
     eskiden `undefined < undefined` karşılaştırıp `__seq` yedeğine düşüyor ve
     sıralama "tesadüfen doğru" görünüyordu; yani ürünü düşüren yazım hiçbir iz
     bırakmıyordu. */
  const db = createFakePrisma();
  await assert.rejects(
    () => db.deploymentVerification.findFirst({ orderBy: { createdAt: 'desc' } }),
    /kolonu YOK/,
    'olmayan kolona orderBy sessizce geçiyor',
  );
  await assert.doesNotReject(
    () => db.deploymentVerification.findFirst({ orderBy: { checkedAt: 'desc' } }),
    'şemadaki kolon reddedilmemeli',
  );
  // Dizi biçiminde İKİNCİ anahtar da denetleniyor.
  await assert.rejects(
    () => db.blogYazisi.findMany({ orderBy: [{ yayinTarihi: 'desc' }, { olmayanKolon: 'desc' }] }),
    /kolonu YOK/,
    'ikinci orderBy anahtarındaki yazım hatası da üretimde 500 demek',
  );
});

/* ═══════ 4) `NOT` ve JSON null sentineli ═══════ */

test('⚠️⚠️ `NOT` GERÇEKTEN tersine çeviriyor (sessizce AND olmuyor)', async () => {
  const db = createFakePrisma();
  db.__seed('contentDeployment', [
    { id: 'd1', tenantId: 't', revisionId: 'r', targetId: 'g', state: 'LIVE' },
    { id: 'd2', tenantId: 't', revisionId: 'r', targetId: 'g', state: 'PENDING' },
  ]);

  const canliOlmayan = await db.contentDeployment.findMany({ where: { NOT: { state: 'LIVE' } } });
  assert.deepEqual(canliOlmayan.map((r) => r.id), ['d2'],
    '`NOT` AND gibi yorumlanıyor: ifadenin ANLAMI tersine dönüyor ve test sessizce yanlış ölçüyor');

  const hicbiri = await db.contentDeployment.findMany({
    where: { NOT: [{ state: 'LIVE' }, { state: 'PENDING' }] },
  });
  assert.deepEqual(hicbiri, [], '`NOT: [a, b]` = "hiçbiri" (Prisma semantiği)');

  const ikisi = await db.contentDeployment.findMany({
    where: { OR: [{ state: 'LIVE' }, { state: 'PENDING' }] },
  });
  assert.equal(ikisi.length, 2, '`OR` uygulanmıyor');

  const tekil = await db.contentDeployment.findMany({
    where: { AND: [{ tenantId: 't' }, { state: 'LIVE' }] },
  });
  assert.deepEqual(tekil.map((r) => r.id), ['d1'], '`AND` uygulanmıyor');
});

test('⚠️⚠️ `Prisma.DbNull` OKUMA yolunda da NULL sayılıyor', async () => {
  /* `Json?` kolonuna düz `null` filtresi gerçek Prisma'da geçersiz; doğru yazım
     `{ not: Prisma.DbNull }`. Sahte istemci sentineli tanımasaydı DOĞRU yazılmış
     kodu yanlış ölçerdi (NULL satırlar "null değil" sayılırdı). */
  const { Prisma } = await import('@prisma/client');
  const db = createFakePrisma();
  db.__seed('contentDeployment', [
    { id: 'b1', tenantId: 't', revisionId: 'r', targetId: 'g', impactBaseline: { score: 1 } },
    { id: 'b2', tenantId: 't', revisionId: 'r', targetId: 'g', impactBaseline: null },
  ]);

  const baselineliler = await db.contentDeployment.findMany({
    where: { impactBaseline: { not: Prisma.DbNull } },
  });
  assert.deepEqual(baselineliler.map((r) => r.id), ['b1'], 'sentinel NULL olarak çözülmüyor');

  const baselinesizler = await db.contentDeployment.findMany({
    where: { impactBaseline: Prisma.DbNull },
  });
  assert.deepEqual(baselinesizler.map((r) => r.id), ['b2'], 'sentinel eşitlikte de çözülmeli');
});

test('⚠️⚠️ `Json?` kolonuna DÜZ null filtresi sahte istemcide de REDDEDİLİYOR', async () => {
  /* ⚠️⚠️ Bu sınıf 2026-08-28'e kadar YALNIZ statik taramayla yakalanabiliyordu
     (`test/prisma-json-null.test.js` kendi başlığında "davranışsal bir test bu
     sınıfı ASLA yakalayamaz" diyordu) çünkü düzenek düz `null`u sorunsuz kabul
     ediyordu. Gerçek Prisma `JsonNullableFilter`da düz `null` KABUL ETMİYOR;
     düzenek artık aynı sözleşmeyi uyguluyor, yani sınıf davranışsal olarak da
     yakalanıyor. Statik nöbetçi yine duruyor: hiç koşmayan bir kod yolundaki
     hatalı sorguyu yalnız o görür. */
  const db = createFakePrisma();

  await assert.rejects(
    () => db.contentDeployment.findMany({ where: { impactBaseline: null } }),
    /Json\?/, 'düz null filtresi kabul ediliyor',
  );
  await assert.rejects(
    () => db.contentDeployment.findMany({ where: { NOT: { impactBaseline: null } } }),
    /Json\?/, '`NOT` bloğunun içi denetlenmiyor: gerçek kusur TAM bu biçimdeydi',
  );
  await assert.rejects(
    () => db.contentDeployment.count({ where: { impactBaseline: { not: null } } }),
    /Json\?/, 'operatör biçimi denetlenmiyor',
  );

  /* ⚠️ AŞIRI DÜZELTME YOK: skaler nullable kolonda düz `null` MEŞRU
     (`StringNullableFilter` düz null'u açıkça kabul ediyor). */
  await assert.doesNotReject(
    () => db.contentDeployment.findMany({ where: { rollbackOfId: null } }),
    'skaler nullable kolonda düz null yanlışlıkla reddediliyor',
  );
});
