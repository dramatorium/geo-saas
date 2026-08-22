/**
 * SAHTE PRISMA <-> ŞEMA BENZERSİZLİK EŞLEŞMESİ.
 *
 * ⚠️⚠️ NEDEN VAR (2026-08-22 denetim bulgusu). Süitin tamamı `fakePrisma`ya
 *    dayanıyor, yani sahte istemcinin gerçekten AYRILDIĞI her nokta, 2860
 *    testin sessizce yalan söylediği bir nokta. Ölçüldü: şemada dokuz
 *    benzersizlik kısıtı vardı ve sahtede YOKTU:
 *      Tenant.slug, User.username, UsageReservation.jobTrackerId,
 *      Tenant(workspaceId,url), AssetCache(tenantId,assetType),
 *      Competitor(tenantId,url), ActionProgress(tenantId,actionKey),
 *      TrackedPrompt(tenantId,textHash), PromptMeasurement(metricId,promptId)
 *    Üretimde 16 yer P2002 yakalıyor ama testlerde P2002 yalnız TEK dosyada
 *    geçiyordu. Yani `authController.js`teki "benzersizlik yarışı" koruması
 *    gibi yollar hiç çalışmıyordu: veritabanının reddedeceği bir yazma sahte
 *    istemcide sorunsuz geçiyordu.
 *
 * ⚠️⚠️ BU TEST BEYAN KARŞILAŞTIRMASI DEĞİL, DAVRANIŞ ÖLÇÜMÜ. Sahte istemcide
 *    `composite: [...]` satırının yazılı olması yetmez; test gerçekten iki kez
 *    yazıp P2002 bekliyor. Beyanı kontrol eden bir test, kısıtın uygulanmasını
 *    bozan bir değişikliği kaçırırdı.
 *
 * ⚠️⚠️ KAPSAM İKİ KATMANLI (2026-08-22 ikinci tur denetimi). Kısıt DAVRANIŞI
 *    yalnız sahte istemcinin tanıdığı modellerde sınanabiliyor, ama "şemada
 *    kısıt var, sahtede model HİÇ YOK" durumu ayrı bir testle sayılıyor.
 *    İlk hâlde o durum SIFIR test üretiyor ve SIFIR alarm veriyordu, yani
 *    nöbetçi kendi tarif ettiği sapmayı yakalamıyordu. Ölçüldü, üç model
 *    eksikti: `blogYazisi.dilim`, `blockedEmailDomain.domain`,
 *    `wordPressInstallation.instanceId` (üçü de üretimde oku-sonra-yaz yarışı
 *    yapıyor ve doğruluğu tamamen DB kısıtına dayanıyor).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createFakePrisma } from './helpers/fakePrisma.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Bilerek modellenmeyen kısıtlar. Anahtar `model.alan` ya da
 * `model.(a,b)`; değer GEREKÇE (zorunlu, boş bırakılamaz).
 *
 * ⚠️ Buraya bir şey eklemek "test yazmaktan kaçındım" demek değil, "bu kısıtın
 *    süitte modellenmesi YANLIŞ olurdu" demek. Gerekçe yazamıyorsan kısıtı ekle.
 */
const ISTISNALAR = Object.freeze({
  // (şimdilik boş: dokuz boşluğun dokuzu da kapatıldı)
});

/* ═══════ Şema ayrıştırma ═══════ */

function semaKisitlari() {
  const sema = readFileSync(path.join(KOK, 'prisma/schema.prisma'), 'utf8');
  const cikti = new Map();
  for (const blok of sema.split(/\nmodel\s+/).slice(1)) {
    const ad = blok.match(/^(\w+)/)[1];
    const son = blok.indexOf('\n}');
    const govde = son === -1 ? blok : blok.slice(0, son);
    /* ⚠️ `@unique` alan seviyesinde; `@@unique` model seviyesinde. Desen
       `@@unique`i alan satırında ARAMAMALI, o yüzden satır başı alan adı
       zorunlu tutuluyor. */
    const tekil = [...govde.matchAll(/^\s{2,}(\w+)\s+\S+[^\n]*@unique/gm)]
      .map((m) => m[1])
      .filter((f) => f !== 'id');
    const bilesik = [...govde.matchAll(/@@unique\(\s*(?:fields:\s*)?\[([^\]]+)\]/g)]
      .map((m) => m[1].split(',').map((s) => s.trim()).filter(Boolean));
    const anahtar = ad[0].toLowerCase() + ad.slice(1);
    cikti.set(anahtar, { ad, tekil: [...new Set(tekil)], bilesik });
  }
  return cikti;
}

/** Modelin TÜM tekil benzersiz alanları (çakışmayı izole etmek için gerekli). */
function tekilAlanlar(kisit) {
  return kisit.tekil;
}

/**
 * İki satır üretir: B, `paylasilan` alanlarında A ile AYNI, diğer benzersiz
 * alanlarda FARKLI. Böylece tetiklenen kısıt tam olarak sınanan kısıt oluyor.
 */
function satirCifti(kisit, paylasilan) {
  const a = { id: 'A' };
  const b = { id: 'B' };
  for (const alan of tekilAlanlar(kisit)) {
    a[alan] = `A-${alan}`;
    b[alan] = paylasilan.includes(alan) ? `A-${alan}` : `B-${alan}`;
  }
  for (const alan of paylasilan) {
    if (a[alan] === undefined) { a[alan] = `ortak-${alan}`; b[alan] = `ortak-${alan}`; }
  }
  return [a, b];
}

const SEMA = semaKisitlari();
const ORNEK = createFakePrisma();
const SAHTE_MODELLER = new Set(
  Object.keys(ORNEK).filter((k) => !k.startsWith('$') && ORNEK[k] && typeof ORNEK[k].create === 'function')
);

/* ═══════ 1) Her kısıt gerçekten reddediyor mu ═══════ */

for (const [anahtar, kisit] of SEMA) {
  if (!SAHTE_MODELLER.has(anahtar)) continue;

  for (const alan of kisit.tekil) {
    const etiket = `${kisit.ad}.${alan}`;
    if (ISTISNALAR[etiket]) continue;
    test(`⚠️ ${etiket} benzersizliği sahte istemcide UYGULANIYOR`, async () => {
      const db = createFakePrisma();
      const [a, b] = satirCifti(kisit, [alan]);
      await db[anahtar].create({ data: a });
      await assert.rejects(
        () => db[anahtar].create({ data: b }),
        (e) => e.code === 'P2002',
        `${etiket} iki kez yazılabildi: veritabanının REDDEDECEĞİ bir yazma testte geçiyor`
      );
    });

    test(`${etiket} NULL iken çakışma saymıyor (Postgres semantiği)`, async () => {
      /* Postgres'te NULL kendine eşit değil: iki satır da boş bırakılabilir.
         Bunu taklit etmezsek nullable alanlar yanlışlıkla tekilleşirdi. */
      const db = createFakePrisma();
      const [a, b] = satirCifti(kisit, []);
      a[alan] = null; b[alan] = null;
      await db[anahtar].create({ data: a });
      await assert.doesNotReject(() => db[anahtar].create({ data: b }),
        `${etiket} NULL iken çakışma sayıldı: nullable alan yanlışlıkla tekilleşti`);
    });
  }

  for (const alanlar of kisit.bilesik) {
    const etiket = `${kisit.ad}.(${alanlar.join(',')})`;
    if (ISTISNALAR[etiket]) continue;
    /* ⚠️ Bileşenlerden biri TEKİL benzersizse deney izole olmaz: tekil kısıt
       önce patlar ve bileşiği sınadığımızı sanırız. Bugün böyle bir örtüşme
       yok; doğarsa test bunu söyleyip dursun, sessizce yanlış ölçmesin. */
    const ortusme = alanlar.filter((f) => kisit.tekil.includes(f));
    test(`⚠️ ${etiket} bileşik benzersizliği sahte istemcide UYGULANIYOR`, async () => {
      assert.deepEqual(ortusme, [],
        `bileşenlerden biri ayrıca tekil benzersiz (${ortusme}); bu deney izole değil`);
      const db = createFakePrisma();
      const [a, b] = satirCifti(kisit, alanlar);
      await db[anahtar].create({ data: a });
      await assert.rejects(
        () => db[anahtar].create({ data: b }),
        (e) => e.code === 'P2002',
        `${etiket} iki kez yazılabildi: yarış koruması testte hiç çalışmıyor`
      );
    });

    test(`${etiket} bileşeni NULL iken çakışma saymıyor`, async () => {
      const db = createFakePrisma();
      const [a, b] = satirCifti(kisit, alanlar);
      a[alanlar[0]] = null; b[alanlar[0]] = null;
      await db[anahtar].create({ data: a });
      await assert.doesNotReject(() => db[anahtar].create({ data: b }),
        `${etiket} NULL bileşenle çakışma sayıldı: Postgres öyle davranmıyor`);
    });
  }
}

/* ═══════ 2) Sapma nöbetçisi ═══════ */

test('⚠️⚠️ şemadaki HİÇBİR benzersizlik kısıtı sahte istemcide eksik değil', async () => {
  /* Bu test yukarıdaki döngünün özeti değil, SAPMA alarmı: şemaya yeni bir
     `@@unique` eklenip sahte istemci güncellenmezse yukarıdaki döngü o kısıt
     için test bile ÜRETMEZ, yani sessiz kalırdı. Burada açıkça sayılıyor. */
  const eksik = [];
  for (const [anahtar, kisit] of SEMA) {
    if (!SAHTE_MODELLER.has(anahtar)) continue;
    const db = createFakePrisma();
    for (const alan of kisit.tekil) {
      const etiket = `${kisit.ad}.${alan}`;
      if (ISTISNALAR[etiket]) continue;
      const [a, b] = satirCifti(kisit, [alan]);
      await db[anahtar].create({ data: a });
      try { await db[anahtar].create({ data: b }); eksik.push(etiket); } catch { /* beklenen */ }
      db[anahtar].rows.length = 0;
    }
    for (const alanlar of kisit.bilesik) {
      const etiket = `${kisit.ad}.(${alanlar.join(',')})`;
      if (ISTISNALAR[etiket]) continue;
      const [a, b] = satirCifti(kisit, alanlar);
      await db[anahtar].create({ data: a });
      try { await db[anahtar].create({ data: b }); eksik.push(etiket); } catch { /* beklenen */ }
      db[anahtar].rows.length = 0;
    }
  }
  assert.deepEqual(eksik, [],
    `şemada var, sahte istemcide YOK: ${eksik.join(', ')}\n`
    + 'Bu kısıtlara dayanan üretim kodu (P2002 yakalayan yarış korumaları) süitte hiç çalışmıyor.');
});

test('⚠️⚠️ ŞEMADA kısıt taşıyan HİÇBİR model sahte istemcide EKSİK değil', () => {
  /* ⚠️⚠️ SAPMA ALARMININ KÖR NOKTASI (2026-08-22 ikinci tur denetimi).
     Yukarıdaki döngülerin ve sapma alarmının hepsi `SAHTE_MODELLER.has(...)`
     ile süzüyor, yani şemada `@unique` taşıyıp sahtede HİÇ bulunmayan bir model
     SIFIR test üretiyor ve SIFIR alarm veriyordu. "Bundan sonra kapalı" iddiası
     bu kapıyı içermiyordu.
     Ölçüldü, üç model eksikti: `blogYazisi.dilim`, `blockedEmailDomain.domain`,
     `wordPressInstallation.instanceId`. Üçü de üretimde OKU-SONRA-YAZ yarışı
     yapıyor ve doğruluğu tamamen DB kısıtına dayanıyor. */
  const eksikModel = [];
  for (const [anahtar, kisit] of SEMA) {
    if (SAHTE_MODELLER.has(anahtar)) continue;
    if (!kisit.tekil.length && !kisit.bilesik.length) continue;
    if (ISTISNALAR[`model:${kisit.ad}`]) continue;
    eksikModel.push(kisit.ad);
  }
  assert.deepEqual(eksikModel, [],
    `Şemada benzersizlik kısıtı olan ama sahte istemcide HİÇ tanımlı olmayan model:\n  `
    + `${eksikModel.join(', ')}\n`
    + 'Bu modellerin kısıtları süitte hiç sınanmıyor ve sapma alarmı da susuyor. '
    + 'Ya fakePrisma\'ya ekle, ya ISTISNALAR\'a `model:<Ad>` anahtarıyla gerekçe yaz.');
});

test('⚠️ istisna listesinde ÖLÜ kayıt yok', () => {
  /* Kısıt şemadan kalkınca istisnası da kalkmalı; yoksa liste zamanla
     "neden burada olduğunu kimsenin bilmediği" satırlarla dolar. */
  const gecerli = new Set();
  for (const [anahtar, kisit] of SEMA) {
    if (!SAHTE_MODELLER.has(anahtar)) continue;
    for (const alan of kisit.tekil) gecerli.add(`${kisit.ad}.${alan}`);
    for (const alanlar of kisit.bilesik) gecerli.add(`${kisit.ad}.(${alanlar.join(',')})`);
  }
  for (const [anahtar, kisit] of SEMA) {
    if (kisit.tekil.length || kisit.bilesik.length) gecerli.add(`model:${kisit.ad}`);
  }
  const olu = Object.keys(ISTISNALAR).filter((k) => !gecerli.has(k));
  assert.deepEqual(olu, [], `istisna listesinde artık var olmayan kısıtlar: ${olu.join(', ')}`);
  for (const [k, gerekce] of Object.entries(ISTISNALAR)) {
    assert.ok(typeof gerekce === 'string' && gerekce.length > 20,
      `${k} istisnasının gerekçesi yok ya da çok kısa; gerekçesiz istisna yasak`);
  }
});
