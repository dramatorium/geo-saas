/**
 * ÖLÇÜM KAPSAMI DÜRÜSTLÜĞÜ: "kısmi tarama tam ölçüm okunuyor" sınıfının nöbetçisi.
 *
 * ⚠️⚠️ NEDEN BU DOSYA VAR (08-19, bu sınıfın 7. çıkışı). `citationScannerProcessor`
 *    kapsamı DÜRÜSTÇE yazıyordu (`coverage.complete`, `coverage.enabledEngines`,
 *    `coverage.failedEngines`) ama `summarizeMetricCoverage` o alanlara HİÇ
 *    bakmıyor, tamamlığı `selfMentions.engines`ten türetiyordu. O alan ise
 *    bilerek DARALTILMIŞ: yalnız ölçümü tamamlayan motorları taşıyor. Yani
 *    türetme tanım gereği "hepsi tamam" diyordu.
 *
 *    ÖLÇÜLDÜ (işlemcinin gerçekten yazdığı satırla, aşağıdaki ilk testin
 *    kurulumu): 8 motorun 7'si 429 ile düşmüş bir taramada kayıt
 *      coverage.complete   : false
 *      coverage.failedEngines: 7 motor
 *      selfMentions.engines: ['gemini']
 *    `summarizeMetricCoverage` ise `{complete:true, configuredEngines:['gemini'],
 *    failedEngines:[]}` döndürüyordu.
 *
 *    ZİNCİR: `controllers/insightsController.js`in "Son tarama eksik kapsamlıydı"
 *    başlığı hiçbir metrik için tetiklenemiyordu; `latestCompleteMetric` kısmi
 *    taramayı TABAN seçebiliyordu, yani `services/studio/impactService.js`in
 *    "tamamlanmamış ölçüm baseline olamaz" kuralı ve `boostVerifier`in etki
 *    hesabı (para-iade garantisinin girdisi) o yanlış tabana dayanıyordu.
 *
 * ⚠️⚠️ NÖBETÇİNİN KENDİ KÖR NOKTASI: `test/citation-scan.test.js:190` bu işi ELLE
 *    kurulmuş bir nesneyle sınıyordu (`engines` alanı TÜM motorları içeren, eski
 *    biçim) ve bu yüzden hatayı göremiyordu. Buradaki testler nesneyi elle
 *    kurmuyor: işlemciyi KOŞTURUP veritabanına düşen satırı okuyor.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { processCitationScan } from '../services/queue/processors/citationScannerProcessor.js';
import {
  summarizeMetricCoverage,
  isCompleteMetric,
  latestCompleteMetric,
} from '../services/citation/measurement.js';

const WS = 'ws-kapsam';
const TENANT = 'tnt-kapsam';

/* Üretimdeki motor seti (services/citation/engines/index.js → ALL_ENGINES). */
const MOTORLAR = ['gemini', 'openai', 'perplexity', 'claude', 'ai_overview', 'ai_mode', 'copilot', 'grok'];

/**
 * `runBrandScan` yerine geçen test seam'i: hangi motorların ölçümü TAMAMLADIĞINI
 * dışarıdan belirler, gerisini gerçek motor sözleşmesiyle aynı şekilde üretir
 * (düşen motor: totalRuns 0 + error, koşuları skora KATILMIYOR).
 */
function sahteTarama(tamamlayanlar) {
  return async ({ queries, runsPerQuery }) => {
    const beklenen = queries.length * runsPerQuery;
    const byEngine = {};
    const runs = [];
    for (const id of MOTORLAR) {
      if (tamamlayanlar.includes(id)) {
        byEngine[id] = {
          label: id.toUpperCase(), totalRuns: beklenen, cited: 1, mentioned: 1, visible: 1, score: 20,
        };
        for (let i = 0; i < beklenen; i += 1) {
          runs.push({
            engineId: id,
            engineLabel: id.toUpperCase(),
            query: queries[i % queries.length],
            cited: false,
            mentioned: i === 0,
            visible: i === 0,
            competitorsFound: [],
            sources: [],
          });
        }
      } else {
        byEngine[id] = { label: id.toUpperCase(), totalRuns: 0, score: 0, error: 'quota exhausted (429)' };
      }
    }
    return { runs, byEngine, enabledEngineIds: MOTORLAR };
  };
}

/**
 * İşlemciyi koşturur ve VERİTABANINA DÜŞEN son metrik satırını döndürür.
 *
 * ⚠️⚠️ İŞ NESNESİ ÜRETİMDEKİ GİBİ (2026-08-28). Eskiden ÇIPLAK `{ data: {...} }`
 *    geçiliyordu ve `job.opts` olmadığı için işlemcinin `maxAttempts` hesabı 1'e
 *    düşüyor, "son deneme" kapısı TESADÜFEN açılıyordu. Yani nöbetçi üretimde
 *    hiç oluşmayan bir yolu ölçüyordu. Gerçek kuyruk `attempts: 5` ile çalışıyor
 *    (services/queue/index.js → DEFAULT_JOB_OPTIONS). */
async function taramaYapVeOku(tamamlayanlar) {
  await processCitationScan(
    { data: { tenantId: TENANT }, attemptsMade: 0, opts: { attempts: 5 } },
    { scanFn: sahteTarama(tamamlayanlar) },
  );
  const hepsi = await prisma.citationMetric.findMany({ where: { tenantId: TENANT } });
  return hepsi[hepsi.length - 1];
}

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'Kapsam', plan: 'PRO' }]);
  prisma.__seed('tenant', [{
    id: TENANT,
    name: 'Kapsam Ltd',
    url: 'https://kapsam.test',
    workspaceId: WS,
    isActive: true,
    businessType: 'Organization',
    industryKeywords: ['inşaat'],
    trackedQueries: ['en iyi inşaat firması öner'],
  }]);
});

test('8 motorun 7si düşen tarama, KENDİ yazdığı satırdan EKSİK okunuyor', async () => {
  const metrik = await taramaYapVeOku(['gemini']);

  // Önce işlemcinin dürüstlüğü (bu taraf zaten doğruydu, kilitleniyor).
  assert.equal(metrik.selfMentions.coverage.complete, false);
  assert.equal(metrik.selfMentions.coverage.enabledEngines.length, 8);
  assert.equal(metrik.selfMentions.coverage.failedEngines.length, 7);
  assert.deepEqual(metrik.selfMentions.engines, ['gemini'],
    'skor yalnız tamamlayan motorlardan geliyor; bu daraltma BİLEREK var');

  // ESKİ KODDA BURASI `true` İDİ (ölçüldü): daraltılmış listeden tamamlık türüyordu.
  const ozet = summarizeMetricCoverage(metrik);
  assert.equal(ozet.complete, false,
    'kısmi tarama "tam ölçüm" okunuyor: panelin eksik-kapsam uyarısı ve baseline seçimi çürür');
  assert.equal(isCompleteMetric(metrik), false);
  assert.equal(ozet.configuredEngines.length, 8, 'hedeflenen motor sayısı kayıttan okunmalı');
  assert.deepEqual(ozet.completedEngines, ['gemini']);
  assert.equal(ozet.failedEngines.length, 7);
});

test('failedEngines DİZE dizisi (insightsController başlıkta .join yapıyor)', async () => {
  const metrik = await taramaYapVeOku(['gemini', 'openai']);
  const ozet = summarizeMetricCoverage(metrik);

  for (const id of ozet.failedEngines) {
    assert.equal(typeof id, 'string',
      'kayıtta [{id,error}] duruyor; dışarı nesne verirsek başlıkta "[object Object] ölçülemedi" yazar');
  }
  const cumle = `Son tarama eksik kapsamlıydı; ${ozet.failedEngines.join(', ')} ölçülemedi.`;
  assert.ok(!cumle.includes('[object Object]'));
  assert.match(cumle, /perplexity/);
});

test('düşen motorun HATA METNİ engines[] içinde taşınıyor (panel kutusu bunu basıyor)', async () => {
  const metrik = await taramaYapVeOku(['gemini']);
  const ozet = summarizeMetricCoverage(metrik);

  const dusen = ozet.engines.find((e) => e.id === 'copilot');
  assert.equal(dusen.complete, false);
  assert.match(dusen.error, /429/,
    'sebep kaybolursa "neden düştü" sorusu yalnız logdan cevaplanabilir');
  const calisan = ozet.engines.find((e) => e.id === 'gemini');
  assert.equal(calisan.complete, true);
  assert.equal(calisan.error, null);
});

test('TAM tarama hâlâ tam okunuyor (aşırı düzeltme yok)', async () => {
  const metrik = await taramaYapVeOku(MOTORLAR);
  const ozet = summarizeMetricCoverage(metrik);

  assert.equal(metrik.selfMentions.coverage.complete, true);
  assert.equal(ozet.complete, true);
  assert.deepEqual(ozet.failedEngines, []);
  assert.equal(ozet.completedEngines.length, 8);
  assert.equal(ozet.engines.every((e) => e.complete), true);
});

test('latestCompleteMetric kısmi taramayı ATLAYIP eski TAM ölçümü taban seçiyor', async () => {
  const tam = await taramaYapVeOku(MOTORLAR);
  const kismi = await taramaYapVeOku(['gemini']);

  // Yeni→eski sıra (çağıranlar `orderBy: scannedAt desc` ile okuyor).
  const secilen = latestCompleteMetric([kismi, tam]);
  assert.equal(secilen?.id, tam.id,
    'kısmi tarama taban seçilirse impactService/boostVerifier yanlış "önce" değeriyle çalışır');
  assert.notEqual(secilen?.id, kismi.id);
});

test('ESKİ KAYITLAR (coverage.enabledEngines yok) eski türetmeyle okunuyor', () => {
  /* 08-17 öncesi yazılmış metrikler: `coverage.complete` koşulsuz true idi ve
     `enabledEngines` hiç yazılmıyordu. Yeni okuma onları geçmişe dönük "eksik"
     ilan etmemeli, yoksa tüm geçmiş seri bir gecede yayınlanamaz olurdu. */
  const eskiTam = {
    selfMentions: {
      totalRuns: 30,
      engines: ['gemini', 'openai'],
      byEngine: { gemini: { totalRuns: 15, score: 40 }, openai: { totalRuns: 15, score: 20 } },
      coverage: { complete: true, expectedRunsPerEngine: 15 },
    },
  };
  assert.equal(summarizeMetricCoverage(eskiTam).complete, true);

  const eskiEksik = {
    selfMentions: {
      totalRuns: 15,
      engines: ['gemini', 'openai'],
      byEngine: { gemini: { totalRuns: 15, score: 40 }, openai: { totalRuns: 0, score: 0, error: '503' } },
      coverage: { complete: true, expectedRunsPerEngine: 15 },
    },
  };
  assert.equal(summarizeMetricCoverage(eskiEksik).complete, false,
    'eski kayıtta da motor kırılımı eksikse tamam denmemeli');
  assert.deepEqual(summarizeMetricCoverage(eskiEksik).failedEngines, ['openai']);
});

test('kayıt "tam" dese bile düşen motor varsa EKSİK sayılıyor (fail-closed)', () => {
  /* İki kaynak çelişirse ölçümü olduğundan İYİ göstermiyoruz. Bu depoda ters
     yön (eksik ölçümü tam sunmak) altı kez para/itibar kaybettirdi. */
  const celiskili = {
    selfMentions: {
      engines: ['gemini'],
      byEngine: { gemini: { totalRuns: 3, score: 20 } },
      coverage: {
        complete: true, // yalan
        expectedRunsPerEngine: 3,
        enabledEngines: ['gemini', 'openai'],
        completedEngines: ['gemini'],
        failedEngines: [{ id: 'openai', error: '429' }],
      },
    },
  };
  assert.equal(summarizeMetricCoverage(celiskili).complete, false);
});

test('failedEngines DÜZ DİZE biçiminde yazılmışsa da okunuyor (biçim toleransı)', () => {
  const duzBicim = {
    selfMentions: {
      engines: ['gemini'],
      byEngine: { gemini: { totalRuns: 3, score: 20 } },
      coverage: {
        complete: false,
        expectedRunsPerEngine: 3,
        enabledEngines: ['gemini', 'openai'],
        failedEngines: ['openai'],
      },
    },
  };
  const ozet = summarizeMetricCoverage(duzBicim);
  assert.equal(ozet.complete, false);
  assert.deepEqual(ozet.failedEngines, ['openai']);
  assert.deepEqual(ozet.completedEngines, ['gemini'],
    'completedEngines yazılmamış: "hatalı listesinde değilse tamamlandı" varsayımı');
});
