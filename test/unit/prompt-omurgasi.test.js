/**
 * Prompt omurgası (aşama A): kimlik + ölçüm projeksiyonu.
 *
 * ⚠️⚠️ BURADAKİ TESTLERİN ÇOĞU DAVRANIŞSAL DEĞİŞMEZ. Bu katman ölçümün ALTINA
 *    giriyor; sessiz bir hata görünürlük skorunu, uplift penceresini ve fırsat
 *    sıralamasını birden bozar ve hiçbiri hata vermez. O yüzden her değişmez
 *    kendi testine sahip ve hepsi kırılabilir olduğu ölçülerek yazıldı.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createFakePrisma } from '../helpers/fakePrisma.js';
import {
  normalizePromptText,
  promptHash,
  syncTenantPrompts,
  promptHaritasi,
} from '../../services/prompts/promptRegistry.js';
import { promptBazindaTopla, metrigiProjekteEt } from '../../services/prompts/promptProjection.js';
import { tenantiGeriDoldur } from '../../services/maintenance/promptBackfill.js';

const TENANT = 't1';

function kosu(query, uzerine = {}) {
  return {
    engine: 'gemini', query, visible: false, mentioned: false, cited: false, competitors: [], ...uzerine,
  };
}

/* ─────────────── Kimlik ve normalleştirme ─────────────── */

test('NORMALLESTIRME: Turkce buyuk harf tuzagi ayni hash uretiyor', () => {
  /* ⚠️ `toLowerCase()` tek basina yetmez: `İ` (U+0130) `i`ye katlanmaz.
     `toLocaleLowerCase('tr')` ise ASCII `I`yi noktasiz `ı` yapar. Ikisi de ayni
     promptu iki ayri hash'e duserur, olcum gecmisi ikiye bolunurdu. */
  const varyantlar = ['İstanbul asbest sökümü', 'istanbul asbest sökümü', 'ISTANBUL ASBEST SÖKÜMÜ', '  istanbul   asbest sökümü  '];
  const hashler = new Set(varyantlar.map(promptHash));
  assert.equal(hashler.size, 1, 'ayni prompt farkli hash uretti: ' + [...hashler].join(', '));
});

test('NORMALLESTIRME: farkli promptlar farkli hash', () => {
  assert.notEqual(promptHash('asbest sökümü'), promptHash('asbest raporu'));
  assert.equal(normalizePromptText('  Ağır   İş  '), 'ağır iş');
});

/* ─────────────── Kanonik liste eşitleme ─────────────── */

test('ESITLEME: idempotent, ikinci cagri hicbir sey degistirmiyor', async () => {
  const db = createFakePrisma();
  const liste = ['istanbul asbest sökümü', 'asbest raporu'];
  const ilk = await syncTenantPrompts(TENANT, liste, { db });
  assert.equal(ilk.eklenen, 2);

  const ikinci = await syncTenantPrompts(TENANT, liste, { db });
  assert.equal(ikinci.eklenen, 0, 'ikinci cagri satir acti');
  assert.equal(ikinci.arsivlenen, 0);
  assert.equal((await db.trackedPrompt.findMany({ where: { tenantId: TENANT } })).length, 2);
});

test('ESITLEME: liste ici yineleme TEK satir aciyor', async () => {
  const db = createFakePrisma();
  const sonuc = await syncTenantPrompts(TENANT, ['asbest sökümü', 'ASBEST SÖKÜMÜ', 'asbest  sökümü'], { db });
  assert.equal(sonuc.eklenen, 1);
});

test('ESITLEME: listeden cikan prompt SILINMIYOR, arsivleniyor', async () => {
  /* ⚠️ Silmek o promptun tum olcum gecmisini (cascade) ve uplift kayitlarini
     gotururdu. Kullanici sorgu setini duzenledi diye gecmis kaybolamaz. */
  const db = createFakePrisma();
  await syncTenantPrompts(TENANT, ['a sorgusu', 'b sorgusu'], { db });
  const sonuc = await syncTenantPrompts(TENANT, ['a sorgusu'], { db });

  assert.equal(sonuc.arsivlenen, 1);
  const hepsi = await db.trackedPrompt.findMany({ where: { tenantId: TENANT } });
  assert.equal(hepsi.length, 2, 'satir silinmis');
  assert.equal(hepsi.find((p) => p.text === 'b sorgusu').trackingState, 'ARCHIVED');
});

test('DEGISMEZ 14: arsivden geri gelen promptun KOKENI degismiyor', async () => {
  /* Kullanici bir OBSERVED promptu listeden cikarip geri eklerse SYNTHETIC'e
     donmemeli; provenance kaybolmamali. */
  const db = createFakePrisma();
  await syncTenantPrompts(TENANT, ['gozlemlenen sorgu'], { db, provenance: 'OBSERVED', sourceDetail: 'gsc' });
  await syncTenantPrompts(TENANT, [], { db });                       // arsivle
  await syncTenantPrompts(TENANT, ['gozlemlenen sorgu'], { db });    // varsayilan SYNTHETIC ile geri ekle

  const satir = (await db.trackedPrompt.findMany({ where: { tenantId: TENANT } }))[0];
  assert.equal(satir.trackingState, 'TRACKED');
  assert.equal(satir.provenance, 'OBSERVED', 'koken SYNTHETIC e dondu, provenance kayboldu');
  assert.equal(satir.sourceDetail, 'gsc');
});

test('ESITLEME: bos/bosluk metinler satir acmiyor', async () => {
  const db = createFakePrisma();
  const sonuc = await syncTenantPrompts(TENANT, ['', '   ', null, undefined, 'gercek sorgu'], { db });
  assert.equal(sonuc.eklenen, 1);
});

/* ─────────────── Prompt bazında toplama ─────────────── */

test('DEGISMEZ 3: TAMAMLANMAYAN motorun kosulari paydaya GIRMIYOR', async () => {
  /* ⚠️⚠️ Kismi tarama kurali. Yarim kalan motorun kosularini paydaya katsaydik
     gorunurluk yapay olarak duser ve uplift o taramadan sonra sahte bir
     "dusus" gosterirdi. */
  const runs = [
    kosu('a', { engine: 'gemini', visible: true }),
    kosu('a', { engine: 'gemini' }),
    kosu('a', { engine: 'openai', visible: true }),   // openai TAMAMLAMADI
  ];
  const toplam = promptBazindaTopla(runs, ['gemini']);
  const kayit = toplam.get(promptHash('a'));

  assert.equal(kayit.totalRuns, 2, 'tamamlanmayan motorun kosusu paydaya girdi');
  assert.equal(kayit.visibleRuns, 1);
  assert.deepEqual(kayit.engineIds instanceof Set ? [...kayit.engineIds] : kayit.engineIds, ['gemini']);
});

test('TOPLAMA: tamamlanan motor listesi YOKSA filtre uygulanmiyor (geri doldurma yolu)', () => {
  /* Eski metriklerde `completedEngineIds` bilgisi yok; filtre uygulanirsa
     gecmis komple sifirlanirdi. */
  const runs = [kosu('a', { engine: 'gemini' }), kosu('a', { engine: 'openai' })];
  assert.equal(promptBazindaTopla(runs, null).get(promptHash('a')).totalRuns, 2);
  assert.equal(promptBazindaTopla(runs, []).get(promptHash('a')).totalRuns, 2);
});

test('TOPLAMA: mentioned/cited/visible ve rakip sayimi', () => {
  const runs = [
    kosu('a', { mentioned: true, competitors: ['Rakip A', 'Rakip B'] }),
    kosu('a', { cited: true, competitors: ['Rakip A'] }),
    kosu('a', {}),
  ];
  const k = promptBazindaTopla(runs).get(promptHash('a'));
  assert.equal(k.totalRuns, 3);
  assert.equal(k.visibleRuns, 2, 'mentioned veya cited -> visible sayilmali');
  assert.equal(k.mentionedRuns, 1);
  assert.equal(k.citedRuns, 1);
  assert.deepEqual(k.competitorHits, { 'Rakip A': 2, 'Rakip B': 1 });
});

test('TOPLAMA: ayni prompt farkli yazimla TEK kayitta birlesiyor', () => {
  const runs = [kosu('Asbest Sökümü', { visible: true }), kosu('asbest sökümü')];
  const toplam = promptBazindaTopla(runs);
  assert.equal(toplam.size, 1);
  assert.equal(toplam.get(promptHash('asbest sökümü')).totalRuns, 2);
});

/* ─────────────── Projeksiyon ─────────────── */

async function hazirla(db, sorgular = ['a sorgusu']) {
  await syncTenantPrompts(TENANT, sorgular, { db });
  return promptHaritasi(TENANT, { db });
}

test('PROJEKSIYON: satirlar prompt bazinda yaziliyor', async () => {
  const db = createFakePrisma();
  await hazirla(db, ['a sorgusu', 'b sorgusu']);
  const metric = {
    id: 'm1', tenantId: TENANT, scannedAt: new Date('2026-08-10T00:00:00Z'),
    selfMentions: { runs: [kosu('a sorgusu', { visible: true }), kosu('b sorgusu')] },
  };

  const sonuc = await metrigiProjekteEt(metric, { db });
  assert.equal(sonuc.yazilan, 2);
  assert.equal(sonuc.atlanan, 0);

  const satirlar = await db.promptMeasurement.findMany({ where: { tenantId: TENANT } });
  assert.equal(satirlar.length, 2);
  assert.ok(satirlar.every((s) => s.scannedAt instanceof Date), 'scannedAt kopyalanmadi');
});

test('DEGISMEZ 12: AYNI metrik iki kez projekte edilince satir COGALMIYOR', async () => {
  /* ⚠️ DLQ'dan yeniden oynatma ya da geri doldurmanin ayni metrigi tekrar
     islemesi aggregate'i bozmamali. Bunu saglayan sey `@@unique([metricId,
     promptId])` uzerinden upsert. */
  const db = createFakePrisma();
  await hazirla(db);
  const metric = {
    id: 'm1', tenantId: TENANT, scannedAt: new Date(),
    selfMentions: { runs: [kosu('a sorgusu', { visible: true })] },
  };

  await metrigiProjekteEt(metric, { db });
  await metrigiProjekteEt(metric, { db });

  const satirlar = await db.promptMeasurement.findMany({ where: { tenantId: TENANT } });
  assert.equal(satirlar.length, 1, 'ikinci ingest satir cogaltti');
  assert.equal(satirlar[0].visibleRuns, 1, 'degerler toplanarak bozuldu');
});

test('PROJEKSIYON: yeniden isleme GUNCEL degeri yaziyor (uzerine yazma)', async () => {
  const db = createFakePrisma();
  await hazirla(db);
  const temel = { id: 'm1', tenantId: TENANT, scannedAt: new Date() };

  await metrigiProjekteEt({ ...temel, selfMentions: { runs: [kosu('a sorgusu')] } }, { db });
  await metrigiProjekteEt({
    ...temel,
    selfMentions: { runs: [kosu('a sorgusu', { visible: true }), kosu('a sorgusu', { visible: true })] },
  }, { db });

  const satir = (await db.promptMeasurement.findMany({ where: { tenantId: TENANT } }))[0];
  assert.equal(satir.totalRuns, 2);
  assert.equal(satir.visibleRuns, 2);
});

test('PROJEKSIYON: eslesmeyen sorgu ATLANIYOR, hata FIRLATMIYOR', async () => {
  /* ⚠️⚠️ Tarama hatti kanonik diziden kosuyor; bir sorgu henuz TrackedPrompt
     olarak kaydedilmemis olabilir (geri doldurma sirasi gelmemis, ya da
     kategori sorgusu gibi listede olmayan bir sorgu olculmus). Bu yol OLCUMU
     BOZMAMALI: projeksiyon ikincil bir okuma kolayligi. */
  const db = createFakePrisma();
  await hazirla(db, ['bilinen sorgu']);
  const sonuc = await metrigiProjekteEt({
    id: 'm1', tenantId: TENANT, scannedAt: new Date(),
    selfMentions: { runs: [kosu('bilinen sorgu'), kosu('hic kayitli olmayan sorgu')] },
  }, { db });

  assert.equal(sonuc.yazilan, 1);
  assert.equal(sonuc.atlanan, 1);
});

test('PROJEKSIYON: ARSIVLENMIS prompt icin de yaziliyor', async () => {
  /* Gecmis bir taramada olculmus ama artik izlenmeyen promptun projeksiyonu
     yazilabilmeli, yoksa geri doldurma o satirlari sessizce atlar ve uplift
     penceresi eksik kalir. */
  const db = createFakePrisma();
  await syncTenantPrompts(TENANT, ['eski sorgu'], { db });
  await syncTenantPrompts(TENANT, [], { db }); // arsivle

  const sonuc = await metrigiProjekteEt({
    id: 'm1', tenantId: TENANT, scannedAt: new Date(),
    selfMentions: { runs: [kosu('eski sorgu', { visible: true })] },
  }, { db });
  assert.equal(sonuc.yazilan, 1, 'arsivlenmis prompt atlandi, gecmis kayboldu');
});

test('PROJEKSIYON: bos kosu listesi ve eksik metrik sessizce geciyor', async () => {
  const db = createFakePrisma();
  assert.deepEqual(await metrigiProjekteEt(null, { db }), { yazilan: 0, atlanan: 0 });
  assert.deepEqual(await metrigiProjekteEt({ id: 'm', tenantId: TENANT, selfMentions: { runs: [] } }, { db }), { yazilan: 0, atlanan: 0 });
});

test('IZOLASYON: baska tenantin promptuna yazilmiyor', async () => {
  const db = createFakePrisma();
  await syncTenantPrompts('t1', ['ortak sorgu'], { db });
  await syncTenantPrompts('t2', ['ortak sorgu'], { db });

  await metrigiProjekteEt({
    id: 'm1', tenantId: 't1', scannedAt: new Date(),
    selfMentions: { runs: [kosu('ortak sorgu', { visible: true })] },
  }, { db });

  const t1 = await db.promptMeasurement.findMany({ where: { tenantId: 't1' } });
  const t2 = await db.promptMeasurement.findMany({ where: { tenantId: 't2' } });
  assert.equal(t1.length, 1);
  assert.equal(t2.length, 0, 'baska tenantin promptuna yazildi');
});

/* ─────────────── Geri doldurma ─────────────── */

test('GERI DOLDURMA: prompt satirlari + gecmis projeksiyon uretiliyor', async () => {
  const db = createFakePrisma();
  await db.tenant.create({ data: { id: TENANT, isActive: true, trackedQueries: ['a sorgusu', 'b sorgusu'] } });
  await db.citationMetric.create({
    data: {
      id: 'm1', tenantId: TENANT, score: 50, scannedAt: new Date('2026-08-01T00:00:00Z'),
      competitorMentions: {}, selfMentions: { runs: [kosu('a sorgusu', { visible: true })] },
    },
  });

  const sonuc = await tenantiGeriDoldur(TENANT, { db });
  assert.equal(sonuc.promptlar.eklenen, 2);
  assert.equal(sonuc.projeksiyon.yazilan, 1);
});

test('GERI DOLDURMA: IKINCI tur hicbir sey degistirmiyor (idempotent)', async () => {
  const db = createFakePrisma();
  await db.tenant.create({ data: { id: TENANT, isActive: true, trackedQueries: ['a sorgusu'] } });
  await db.citationMetric.create({
    data: {
      id: 'm1', tenantId: TENANT, score: 50, scannedAt: new Date(),
      competitorMentions: {}, selfMentions: { runs: [kosu('a sorgusu', { visible: true })] },
    },
  });

  await tenantiGeriDoldur(TENANT, { db });
  await tenantiGeriDoldur(TENANT, { db });

  assert.equal((await db.trackedPrompt.findMany({ where: { tenantId: TENANT } })).length, 1);
  assert.equal((await db.promptMeasurement.findMany({ where: { tenantId: TENANT } })).length, 1);
});

test('GERI DOLDURMA: gecmis metrikte motor filtresi UYGULANMIYOR', async () => {
  /* ⚠️ Eski metriklerde hangi motorun tamamladigi kayitli degil. Filtre
     uygulasaydik gecmisin tamami sifirlanirdi. */
  const db = createFakePrisma();
  await db.tenant.create({ data: { id: TENANT, isActive: true, trackedQueries: ['a sorgusu'] } });
  await db.citationMetric.create({
    data: {
      id: 'm1', tenantId: TENANT, score: 50, scannedAt: new Date(),
      competitorMentions: {},
      selfMentions: { runs: [kosu('a sorgusu', { engine: 'gemini' }), kosu('a sorgusu', { engine: 'openai' })] },
    },
  });

  await tenantiGeriDoldur(TENANT, { db });

  const satir = (await db.promptMeasurement.findMany({ where: { tenantId: TENANT } }))[0];
  assert.equal(satir.totalRuns, 2, 'gecmis kosular filtreye takildi');
});
