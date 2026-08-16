/**
 * TARAMA SAĞLAYICI BAZINDA PARALEL — ve bu paralellik SINIRLI olmak zorunda.
 *
 * 08-16 kullanıcı isteği. Önce `runBrandScan` üç iç içe döngüyle tamamen
 * sıralıydı: 5 sorgu × 3 tekrar × 8 motor = 120 ardışık sağlayıcı çağrısı.
 * ÜRETİMDE ÖLÇÜLDÜ: `CITATION_SCAN` medyanı 602 sn, en uzunu 2584 sn (138 iş)
 * ve o sırada CPU %0 — süre hesapta değil beklemede geçiyordu.
 *
 * ⚠️⚠️ BU DOSYANIN ASIL İŞİ HIZI DEĞİL, PARALELLİĞİN SINIRINI KOLLAMAK.
 *    `ai_overview`, `ai_mode` ve `copilot` ÜÇÜ DE SerpApi kullanıyor. Sekiz
 *    motoru körlemesine `Promise.all`e vermek tek ve ÜCRETLİ bir sağlayıcıya üç
 *    kat eşzamanlı yük bindirir; belirtisi 429 ve boşa giden para olur, üstelik
 *    testler yeşil kalır. Aşağıdaki "aynı sağlayıcı çakışmıyor" testi tam olarak
 *    bunu yakalıyor.
 *
 * ⚠️ İkinci iş: paralelleştirme ÇIKTIYI değiştirmemeli. `runs` sırası ve
 *    `byEngine` anahtar sırası panelde ve metriklerde kullanılıyor.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runBrandScan } from '../services/citation/engines/index.js';

const MARKA = { name: 'Okami', domain: 'okamihub.com', aliases: [], competitors: [] };

const bekle = (ms) => new Promise((c) => setTimeout(c, ms));

/**
 * Sahte motor: çağrı aralıklarını kaydeder.
 * @param {string} id
 * @param {string|null} provider  null verilirse `provider` alanı HİÇ yazılmaz
 * @param {number} gecikme        her çağrının süresi (ms)
 */
function sahteMotor(id, provider, gecikme, kayit, { patla = false } = {}) {
  const motor = {
    id,
    label: id.toUpperCase(),
    isAvailable: () => true,
    async runQuery(query) {
      const bas = Date.now();
      await bekle(gecikme);
      const son = Date.now();
      kayit.push({ id, provider, bas, son });
      if (patla) throw new Error(`${id} patladı`);
      return { answer: `${query} yanıtı: Okami iyidir.`, sources: [] };
    },
  };
  if (provider !== null) motor.provider = provider;
  return motor;
}

const cakisiyorMu = (a, b) => a.bas < b.son && b.bas < a.son;

test('aynı sağlayıcının motorları ASLA eşzamanlı çağrılmıyor', async () => {
  const kayit = [];
  const engines = [
    sahteMotor('ai_overview', 'serpapi', 40, kayit),
    sahteMotor('ai_mode', 'serpapi', 40, kayit),
    sahteMotor('copilot', 'serpapi', 40, kayit),
  ];
  await runBrandScan({ brand: MARKA, queries: ['soru'], runsPerQuery: 1, engines });

  assert.equal(kayit.length, 3, 'üç motorun da çağrılması bekleniyordu.');
  for (let i = 0; i < kayit.length; i += 1) {
    for (let j = i + 1; j < kayit.length; j += 1) {
      assert.ok(!cakisiyorMu(kayit[i], kayit[j]),
        `${kayit[i].id} ile ${kayit[j].id} eşzamanlı koştu; ikisi de SerpApi kullanıyor.`);
    }
  }
});

test('FARKLI sağlayıcılar gerçekten paralel koşuyor', async () => {
  /* Bu test olmadan "aynı sağlayıcı çakışmasın" kuralı, her şeyi sıraya dizerek
     de sağlanır — yani düzeltme hiçbir şey hızlandırmadan yeşil görünürdü. */
  const kayit = [];
  const engines = [
    sahteMotor('gemini', 'google', 60, kayit),
    sahteMotor('openai', 'openai', 60, kayit),
    sahteMotor('claude', 'anthropic', 60, kayit),
  ];
  const t0 = Date.now();
  await runBrandScan({ brand: MARKA, queries: ['soru'], runsPerQuery: 1, engines });
  const sure = Date.now() - t0;

  assert.ok(sure < 150, `üç farklı sağlayıcı sıralı koşmuş görünüyor (${sure} ms, sıralı ~180 ms).`);
  assert.ok(cakisiyorMu(kayit[0], kayit[1]) || cakisiyorMu(kayit[1], kayit[2]),
    'farklı sağlayıcıların çağrıları hiç çakışmamış: paralellik yok.');
});

test('çıktı sırası `engines` sırasıyla aynı (paralellik sırayı bozmuyor)', async () => {
  /* Şeritler farklı hızlarda bitiyor; birleştirme bitiş sırasına göre yapılırsa
     panelde motor sırası her taramada değişir. */
  const kayit = [];
  const engines = [
    sahteMotor('yavas', 'p1', 80, kayit),
    sahteMotor('hizli', 'p2', 5, kayit),
    sahteMotor('orta', 'p3', 30, kayit),
  ];
  const { runs, byEngine, enabledEngineIds } = await runBrandScan({
    brand: MARKA, queries: ['a', 'b'], runsPerQuery: 1, engines,
  });

  assert.deepEqual(enabledEngineIds, ['yavas', 'hizli', 'orta']);
  assert.deepEqual(Object.keys(byEngine), ['yavas', 'hizli', 'orta'],
    'byEngine anahtar sırası bitiş sırasına kaymış.');
  assert.deepEqual(runs.map((r) => r.engineId),
    ['yavas', 'yavas', 'hizli', 'hizli', 'orta', 'orta'],
    'runs sırası motor sırasını takip etmiyor.');
});

test('bir motor patlarsa diğerleri etkilenmiyor ve kısmi koşuları skora katılmıyor', async () => {
  const kayit = [];
  const engines = [
    sahteMotor('saglam', 'p1', 5, kayit),
    sahteMotor('bozuk', 'p2', 5, kayit, { patla: true }),
  ];
  const { runs, byEngine } = await runBrandScan({
    brand: MARKA, queries: ['a', 'b'], runsPerQuery: 1, engines,
  });

  assert.equal(byEngine.bozuk.error, 'bozuk patladı');
  assert.equal(byEngine.bozuk.totalRuns, 0, 'patlayan motorun kısmi koşuları sayılmış.');
  assert.ok(!runs.some((r) => r.engineId === 'bozuk'), 'patlayan motorun koşuları runs içinde.');
  assert.equal(byEngine.saglam.totalRuns, 2, 'sağlam motor etkilenmiş.');
  assert.equal(runs.filter((r) => r.engineId === 'saglam').length, 2);
});

test('`provider` yazmayan motor tek başına şerit olur (güvenli varsayılan)', async () => {
  /* Etiket unutulursa davranış YAVAŞLAR ama BOZULMAZ; iki etiketsiz motor
     birbirine karışıp aynı sağlayıcıya yığılmamalı. */
  const kayit = [];
  const engines = [
    sahteMotor('etiketsiz1', null, 40, kayit),
    sahteMotor('etiketsiz2', null, 40, kayit),
  ];
  const t0 = Date.now();
  const { byEngine } = await runBrandScan({ brand: MARKA, queries: ['a'], runsPerQuery: 1, engines });
  const sure = Date.now() - t0;

  assert.deepEqual(Object.keys(byEngine), ['etiketsiz1', 'etiketsiz2']);
  assert.ok(sure < 90, `etiketsiz motorlar aynı şeride düşmüş görünüyor (${sure} ms).`);
});

test('tekrar sayısı ve sorgu sırası şerit içinde korunuyor', async () => {
  const kayit = [];
  const engines = [sahteMotor('tek', 'p1', 2, kayit)];
  const { runs } = await runBrandScan({
    brand: MARKA, queries: ['ilk', 'ikinci'], runsPerQuery: 3, engines,
  });
  assert.equal(runs.length, 6, 'sorgu × tekrar sayısı değişmiş.');
  assert.deepEqual(runs.map((r) => r.query), ['ilk', 'ilk', 'ilk', 'ikinci', 'ikinci', 'ikinci']);
});
