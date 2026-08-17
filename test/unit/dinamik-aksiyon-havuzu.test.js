/**
 * Aksiyon HAVUZU (11 -> 15) ve tamamlanan işin listeden düşmesi.
 *
 * ⚠️⚠️ HAVUZ BÜYÜTMENİN TEK DÜRÜST YOLU: her yeni kodun arkasında ZATEN ÖLÇÜLEN
 *    bir sinyal olmalı. Dördü de öyle; hiçbiri yeni ölçüm uydurmuyor, hepsi
 *    bugüne kadar panele gidip aksiyona dönüşmeyen veriden türüyor. Kapalı
 *    dünya bu yüzden bozulmuyor: model hâlâ yalnız tetiklenmiş kodlardan seçer.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { buildCitationCoaching } from '../../services/insights/coaching.js';
import { attachActionProgress, createActionKey } from '../../controllers/insightsController.js';

/** Ölçümü olan, ama hiçbir yeni sinyali tetiklemeyen taban kiracı. */
function taban(uzerine = {}) {
  return {
    tenant: {
      name: 'Lagant Yapı',
      businessType: 'asbest sökümü',
      url: 'https://lagantyapi.com',
      googleRating: 4.6,
      trackedQueries: ['istanbul asbest sökümü'],
      faqItems: [{ question: 'a', answer: 'b' }],
      sameAsLinks: ['x', 'y'],
      assets: [{ assetType: 'JSON_LD' }, { assetType: 'LLMS_TXT' }],
      ...uzerine.tenant,
    },
    metric: {
      selfMentions: {
        totalRuns: 40,
        runs: [{ query: 'istanbul asbest sökümü', visible: true, mentioned: true, factFlags: [] }],
      },
      ...uzerine.metric,
    },
    clientScore: 70,
    avgCompetitorScore: 50,
    clientGap: 20,
    ...uzerine.kok,
  };
}

function kodlar(girdi) {
  return buildCitationCoaching(girdi).actions.map((a) => a.code);
}

test('HAVUZ: yanlis bilgi sinyali aksiyona donuyor (en sert aksiyon)', () => {
  /* ⚠️ `factuality` her taramada hesaplanip panele gidiyordu ama HICBIR
     aksiyona donmuyordu: AI motorlari isletme hakkinda yanlis bilgi verirken
     kullaniciya "sunu duzelt" denmiyordu. Gorunurluk artirmaktan ONCE gelir. */
  const temiz = kodlar(taban());
  assert.ok(!temiz.includes('yanlis_bilgi_duzelt'), 'sinyal yokken aksiyon cikiyor');

  const isaretli = kodlar(taban({
    metric: {
      selfMentions: {
        totalRuns: 40,
        runs: [{
          query: 'istanbul asbest sökümü',
          visible: true,
          mentioned: true,
          factFlags: [{ type: 'phone', message: 'Telefon numarası hatalı', confidence: 'high' }],
        }],
      },
    },
  }));
  assert.ok(isaretli.includes('yanlis_bilgi_duzelt'), 'yanlis bilgi isaretliyken aksiyon cikmiyor');
});

test('HAVUZ: Google yorum sinyali eksikse aksiyon cikiyor', () => {
  assert.ok(!kodlar(taban()).includes('yorum_sinyali'), 'puan varken aksiyon cikiyor');
  assert.ok(
    kodlar(taban({ tenant: { googleRating: null } })).includes('yorum_sinyali'),
    'puan yokken aksiyon cikmiyor',
  );
});

test('HAVUZ: izlenmeyen alici profili aksiyona donuyor', () => {
  /* Tek sorgu izleyen bir kiracida persona kapsamasi zorunlu olarak eksik. */
  assert.ok(kodlar(taban()).includes('persona_kapsami'));
});

test('HAVUZ: uretilen tum kodlar BENZERSIZ', () => {
  /* Ayni kod iki kez uretilirse `ActionProgress` kimligi cakisir ve iki ayri is
     tek satira yazilir. */
  const hepsi = kodlar(taban({ tenant: { googleRating: null } }));
  assert.equal(new Set(hepsi).size, hepsi.length, 'yinelenen aksiyon kodu: ' + hepsi.join(', '));
});

test('HAVUZ: her aksiyonun kodu VAR (kimlik icin sart)', () => {
  const aksiyonlar = buildCitationCoaching(taban({ tenant: { googleRating: null } })).actions;
  const kodsuz = aksiyonlar.filter((a) => !a.code).map((a) => a.title);
  assert.deepEqual(kodsuz, [], 'kodsuz aksiyon ilerleme kimligini metinden turetir');
});

/* ─────────── Tamamlanan işin listeden düşmesi ─────────── */

function kayit(action, tamamlanma) {
  return { id: 'r1', actionKey: createActionKey(action), completedAt: tamamlanma, completedScore: 40 };
}
const tarama = (iso) => ({ score: 50, scannedAt: new Date(iso) });

test('DUSME: tamamlamadan sonra HENUZ tarama yoksa listede kaliyor', () => {
  const a = { code: 'sss_genislet', priority: 'medium', title: 'SSS', how: 'x', targetQueries: [] };
  const sonuc = attachActionProgress(
    { actions: [a] },
    [kayit(a, new Date('2026-08-10T00:00:00Z'))],
    [tarama('2026-08-09T00:00:00Z')],
  );
  assert.equal(sonuc.actions.length, 1);
  assert.equal(sonuc.actions[0].done, true);
});

test('DUSME: BIR tarama sonra hala listede (skor gozlemi gorulebilsin)', () => {
  /* ⚠️ `buildActionScoreObservation` tamamlamadan sonraki ILK taramayi
     kullaniyor. Bir taramada dusurseydik kullanici "yaptigim is skoru oynatti
     mi" gozlemini hic goremeden aksiyon kaybolurdu. */
  const a = { code: 'sss_genislet', priority: 'medium', title: 'SSS', how: 'x', targetQueries: [] };
  const sonuc = attachActionProgress(
    { actions: [a] },
    [kayit(a, new Date('2026-08-10T00:00:00Z'))],
    [tarama('2026-08-11T00:00:00Z')],
  );
  assert.equal(sonuc.actions.length, 1, 'tek taramadan sonra dusmus');
});

test('DUSME: IKI tarama sonra listeden dusuyor ve GECMISE geciyor', () => {
  const a = { code: 'sss_genislet', priority: 'medium', title: 'SSS', how: 'x', targetQueries: [] };
  const sonuc = attachActionProgress(
    { actions: [a] },
    [kayit(a, new Date('2026-08-10T00:00:00Z'))],
    [tarama('2026-08-12T00:00:00Z'), tarama('2026-08-11T00:00:00Z')],
  );
  assert.equal(sonuc.actions.length, 0, 'iki taramadan sonra hala acik listede');
  assert.equal(sonuc.completedActions.length, 1, 'gecmise gecmedi (kayboldu)');
  assert.equal(sonuc.actionSummary.completed, 1, 'ozet sayimi bozuldu');
});

test('DUSME: YAPILMAMIS aksiyon kac tarama gecerse gecsin DUSMUYOR', () => {
  /* Kural yalnizca TAMAMLANMIS ise icin. Acik is olcum tetikledigi surece
     listede kalmali. */
  const a = { code: 'sss_genislet', priority: 'medium', title: 'SSS', how: 'x', targetQueries: [] };
  const sonuc = attachActionProgress(
    { actions: [a] },
    [],
    [tarama('2026-08-12T00:00:00Z'), tarama('2026-08-11T00:00:00Z'), tarama('2026-08-10T00:00:00Z')],
  );
  assert.equal(sonuc.actions.length, 1);
  assert.equal(sonuc.actions[0].done, false);
});
