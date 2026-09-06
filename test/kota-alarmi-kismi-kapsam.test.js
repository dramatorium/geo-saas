/**
 * KOTA ALARMI: "1/8 motor ölçüm yapamadı" anomalisi ÜRETİMDE yazılıyor mu.
 *
 * ⚠️⚠️ NEDEN VAR (2026-08-28 bulgusu). Anomali yazımı `isLastAttempt` kapısının
 *    arkasındaydı. Kısmi kapsam yolunda iş İLK DENEMEDE başarıyla bitiyor, yani
 *    `attemptsMade = 0` ve `maxAttempts = 5` (services/queue/index.js →
 *    DEFAULT_JOB_OPTIONS); `0 >= 4` hiç doğru olmuyor. Sonuç: CRITICAL kota
 *    alarmı ÜRETİMDE HİÇ YAZILMIYORDU.
 *
 * ⚠️⚠️ NÖBETÇİ KENDİ KAPISINI AÇIYORDU. Mevcut testler işlemciyi ÇIPLAK
 *    `{ data: {...} }` ile çağırıyor; `job.opts` olmadığı için `maxAttempts` 1'e
 *    düşüyor ve kapı tesadüfen açılıyordu. Yani düzeltme olmadan da yeşil
 *    kalırlardı. Bu dosyadaki işler ÜRETİMDEKİ iş nesnesini taklit ediyor:
 *    `opts: { attempts: 5 }` + `attemptsMade`.
 *
 * ⚠️ 2026-06-17 olayının sınıfı: OpenAI kotası bitti, skor sahte olarak %38'den
 *    %20'ye düştü ve sebebini gösterecek tek operatör sinyali bu alarmdı.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import {
  buildScanFailureAnomaly,
  processCitationScan,
} from '../services/queue/processors/citationScannerProcessor.js';

const WS = 'ws-alarm';
const TENANT = 'tnt-alarm';

/* Üretimdeki motor seti (services/citation/engines/index.js → ALL_ENGINES). */
const MOTORLAR = ['gemini', 'openai', 'perplexity', 'claude', 'ai_overview', 'ai_mode', 'copilot', 'grok'];

/**
 * ÜRETİMDEKİ iş nesnesinin taklidi.
 * ⚠️ `opts.attempts` OLMADAN bu dosyadaki hiçbir iddia geçerli değil: kapı
 *    `maxAttempts = 1` ile kendiliğinden açılır ve test yanlış şeyi ölçer.
 */
function is(data, { attemptsMade = 0, attempts = 5 } = {}) {
  return { data, attemptsMade, opts: { attempts } };
}

/* ⚠️ Etiket üretimi TEK YERDE. Alarm metni artık düşen motorun `label`ını
   taşıyor (2026-09-06), yani sahte taramanın yazdığı etiket ile beklenen
   metnin türetildiği etiket AYNI olmak zorunda. Ayrı ayrı yazılsalardı dedupe
   testi ürün doğruyken kırmızı olurdu; nitekim bir kez öyle oldu. */
const etiket = (id) => id.toUpperCase();

/** `runBrandScan` yerine geçen seam: hangi motorların TAMAMLADIĞINI belirler. */
function sahteTarama(tamamlayanlar, hataMetni = 'quota exhausted (429)') {
  return async ({ queries, runsPerQuery }) => {
    const beklenen = queries.length * runsPerQuery;
    const byEngine = {};
    const runs = [];
    for (const id of MOTORLAR) {
      if (tamamlayanlar.includes(id)) {
        byEngine[id] = {
          label: etiket(id), totalRuns: beklenen, cited: 1, mentioned: 1, visible: 1, score: 20,
        };
        for (let i = 0; i < beklenen; i += 1) {
          runs.push({
            engineId: id,
            engineLabel: etiket(id),
            query: queries[i % queries.length],
            cited: false,
            mentioned: i === 0,
            visible: i === 0,
            competitorsFound: [],
            sources: [],
          });
        }
      } else {
        byEngine[id] = { label: etiket(id), totalRuns: 0, score: 0, error: hataMetni };
      }
    }
    return { runs, byEngine, enabledEngineIds: MOTORLAR };
  };
}

/* Beklenen açıklama ÜRETİM FONKSİYONUNDAN türetiliyor: metin elle yazılsaydı
   ürün metnini değiştiren biri testi sessizce anlamsızlaştırırdı. */
const KOTA_ACIKLAMASI = buildScanFailureAnomaly(
  MOTORLAR, ['openai'], { openai: { label: etiket('openai'), error: 'quota exhausted (429)' } },
).description;

const motorAlarmlari = async () => (await prisma.anomalyLog.findMany({ where: { tenantId: TENANT } }))
  .filter((a) => /AI tarama:/.test(a.description || ''));

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'Alarm', plan: 'PRO' }]);
  prisma.__seed('tenant', [{
    id: TENANT,
    name: 'Alarm Ltd',
    url: 'https://alarm.test',
    workspaceId: WS,
    isActive: true,
    businessType: 'Organization',
    industryKeywords: ['inşaat'],
    trackedQueries: ['en iyi inşaat firması öner'],
  }]);
});

/* ═══════ 1) Kısmi kapsam: İLK denemede alarm yazılıyor ═══════ */

test('⚠️⚠️ 1/8 motor düştü: iş BAŞARIYLA biterken alarm YAZILIYOR (attemptsMade=0)', async () => {
  const tamamlayanlar = MOTORLAR.filter((id) => id !== 'openai');
  const sonuc = await processCitationScan(
    is({ tenantId: TENANT }),
    { scanFn: sahteTarama(tamamlayanlar) },
  );

  assert.ok(sonuc.score >= 0, 'iş fırlatmamalı: kısmi kapsam ölçüm başarısızlığı DEĞİL');
  const alarmlar = await motorAlarmlari();
  assert.equal(alarmlar.length, 1,
    'ESKİ KODDA HİÇ YAZILMIYORDU: `isLastAttempt` ilk denemede (0 >= 4) hiç doğru olmuyor');
  assert.equal(alarmlar[0].severity, 'CRITICAL', 'kota deseni CRITICAL olmalı');
  assert.match(alarmlar[0].description, /1\/8 motor ölçüm yapamadı/);
  assert.match(alarmlar[0].description, /kota\/oran sınırı/,
    'kota şüphesi metne yazılmazsa operatör "skor neden düştü" sorusunu cevaplayamaz');
});

test('kota deseni YOKSA uyarı seviyesi WARNING (aşırı alarm yok)', async () => {
  const tamamlayanlar = MOTORLAR.filter((id) => id !== 'grok');
  await processCitationScan(
    is({ tenantId: TENANT }),
    { scanFn: sahteTarama(tamamlayanlar, 'socket hang up') },
  );
  const alarmlar = await motorAlarmlari();
  assert.equal(alarmlar.length, 1);
  assert.equal(alarmlar[0].severity, 'WARNING');
});

test('TAM kapsamda alarm YOK (karşı ölçüm)', async () => {
  await processCitationScan(is({ tenantId: TENANT }), { scanFn: sahteTarama(MOTORLAR) });
  assert.equal((await motorAlarmlari()).length, 0, 'sorunsuz taramada alarm üretilmemeli');
});

/* ═══════ 2) Dedupe `description` süzüyor ═══════ */

test('⚠️⚠️ İLGİSİZ açık anomali kota alarmını SUSTURMUYOR', async () => {
  /* ESKİ KOD "son 6 saatte çözülmemiş HERHANGİ bir anomali var mı" diye
     bakıyordu: müşterinin açık duran bir görünürlük düşüşü alarmı, motor
     arızası alarmını da yutuyordu. Kardeş sorgu (görünürlük alarmı, aynı
     dosyanın sonunda) `description`ı zaten süzüyordu; asimetri buradaydı. */
  await prisma.anomalyLog.create({
    data: {
      tenantId: TENANT,
      severity: 'WARNING',
      description: 'AI görünürlüğü düştü: %60 -> %40',
      resolved: false,
    },
  });

  await processCitationScan(
    is({ tenantId: TENANT }),
    { scanFn: sahteTarama(MOTORLAR.filter((id) => id !== 'openai')) },
  );

  assert.equal((await motorAlarmlari()).length, 1,
    'ilgisiz bir alarm kota alarmını susturdu: dedupe `description` süzmüyor');
});

test('AYNI alarm 6 saat içinde TEKRARLANMIYOR (spam yok)', async () => {
  /* ⚠️ HARNESS NOTU (sahte Prisma sınırı): düzenek ŞEMA VARSAYILANLARINI
     uygulamıyor, yani `create` ile yazılan satırda `AnomalyLog.resolved`
     UNDEFINED kalıyor ve `resolved: false` süzgeci onu görmüyor. Üretimde kolon
     `@default(false)`. Bu yüzden "önceki turun satırı" ÜRETİMDEKİ biçimiyle
     seed ediliyor; ölçülen şey yine işlemcinin dedupe sorgusu.
     ⚠️ Sahte istemciye varsayılan EKLEMEDİM: `resolved` varsayılanı anomali
        okuyan bütün kardeş testlerin (trend, portföy, zil, retention)
        davranışını değiştirirdi ve bu tur onların kapsamı değil. */
  prisma.__seed('anomalyLog', [{
    id: 'onceki-tur', tenantId: TENANT, severity: 'CRITICAL',
    description: KOTA_ACIKLAMASI, resolved: false, createdAt: new Date(),
  }]);

  await processCitationScan(
    is({ tenantId: TENANT }),
    { scanFn: sahteTarama(MOTORLAR.filter((id) => id !== 'openai')) },
  );

  assert.equal((await motorAlarmlari()).length, 1,
    'aynı açıklama iki kez yazıldı: günlük nöbet paneli alarm çöplüğüne çevirir');
});

test('ÇÖZÜLMÜŞ eski alarm yeni alarmı engellemiyor', async () => {
  /* Operatör alarmı kapattıysa arıza DEVAM ederken yeniden bildirilmeli. */
  await prisma.anomalyLog.create({
    data: {
      tenantId: TENANT,
      severity: 'CRITICAL',
      description: KOTA_ACIKLAMASI,
      resolved: true,
    },
  });
  await processCitationScan(
    is({ tenantId: TENANT }),
    { scanFn: sahteTarama(MOTORLAR.filter((id) => id !== 'openai')) },
  );
  const acikOlanlar = (await motorAlarmlari()).filter((a) => !a.resolved);
  assert.equal(acikOlanlar.length, 1, 'kapatılmış alarm, süren arızayı görünmez yapıyor');
});

/* ═══════ 3) FIRLATAN dal: kapı orada KALIYOR ═══════ */

test('⚠️ TÜM motorlar düştü + ilk deneme: alarm YAZILMIYOR (yeniden denenecek)', async () => {
  await assert.rejects(
    () => processCitationScan(is({ tenantId: TENANT }), { scanFn: sahteTarama([]) }),
    /hiçbir motor ölçüm tamamlayamadı/,
  );
  assert.equal((await motorAlarmlari()).length, 0,
    'fırlatan dalda her denemede alarm yazmak, tek arızayı beş satıra çevirirdi');
});

test('⚠️⚠️ TÜM motorlar düştü + SON deneme: alarm YAZILIYOR', async () => {
  await assert.rejects(
    () => processCitationScan(
      is({ tenantId: TENANT }, { attemptsMade: 4, attempts: 5 }),
      { scanFn: sahteTarama([]) },
    ),
    /hiçbir motor ölçüm tamamlayamadı/,
  );
  const alarmlar = await motorAlarmlari();
  assert.equal(alarmlar.length, 1, 'iş kalıcı olarak düştü ve operatöre hiçbir şey söylenmedi');
  assert.equal(alarmlar[0].severity, 'CRITICAL');
  assert.match(alarmlar[0].description, /8\/8 motor ölçüm yapamadı/);
});

/* ═══════ 4) Alarm yazımı taramayı BOZMUYOR ═══════ */

test('anomali yazımı patlarsa tarama yine tamamlanıyor (best-effort)', async () => {
  const gercekCreate = prisma.anomalyLog.create.bind(prisma.anomalyLog);
  prisma.anomalyLog.create = async () => { throw new Error('anomalyLog: statement timeout'); };
  try {
    const sonuc = await processCitationScan(
      is({ tenantId: TENANT }),
      { scanFn: sahteTarama(MOTORLAR.filter((id) => id !== 'openai')) },
    );
    assert.ok(sonuc.score >= 0, 'alarm yazılamadı diye ölçüm çöpe gitmemeli');
  } finally {
    prisma.anomalyLog.create = gercekCreate;
  }
  const metrikler = await prisma.citationMetric.findMany({ where: { tenantId: TENANT } });
  assert.equal(metrikler.length, 1, 'metrik yazılmamış: best-effort alarm taramayı düşürdü');
});

/* ==========================================================================
   MOTOR ADI ALARMIN İÇİNDE (2026-09-06). Alarm eskiden yalnız SAYI taşıyordu
   ("1/2 motor ölçüm yapamadı") ve adı öğrenmek için her seferinde veritabanına
   inmek gerekiyordu; oysa `byEngine[id].label` çağrı anında hazırdı.
   ========================================================================== */

test('⚠️⚠️ alarm HANGİ motorun düştüğünü söylüyor (sayı tek başına eyleme dönüşmüyor)', () => {
  const a = buildScanFailureAnomaly(
    ['gemini', 'openai'], ['openai'],
    { openai: { label: 'ChatGPT', error: 'You exceeded your current quota' } },
  );
  assert.match(a.description, /ChatGPT/, 'düşen motorun adı alarmda olmalı');
  assert.doesNotMatch(a.description, /Gemini/, 'ölçümü TAMAMLAYAN motor suçlanmamalı');
});

test('⚠️ müşteriye ETİKET gösteriliyor, teknik kimlik değil (görünür jargon yasağı)', () => {
  const a = buildScanFailureAnomaly(
    ['gemini', 'openai'], ['openai'],
    { openai: { label: 'ChatGPT', error: 'quota' } },
  );
  assert.doesNotMatch(a.description, /\bopenai\b/, 'ham motor kimliği müşteriye gösterilmemeli');
});

test('⚠️ etiket yoksa kimliğe düşülüyor: adsız kalmak sayıya geri dönmek demek', () => {
  const a = buildScanFailureAnomaly(['x', 'y'], ['x'], { x: { error: 'boom' } });
  assert.match(a.description, /\(x\)/);
});

test('⚠️ uzun liste kırpılıyor: alarm motor kataloğuna dönmüyor', () => {
  const motorlar = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const dusen = motorlar.slice(0, 7);
  const by = Object.fromEntries(dusen.map((k, i) => [k, { label: `Motor${i + 1}`, error: '429' }]));
  const a = buildScanFailureAnomaly(motorlar, dusen, by);
  assert.match(a.description, /Motor1, Motor2, Motor3 ve 4 motor daha/);
  assert.doesNotMatch(a.description, /Motor5/, 'kırpma çalışmalı');
});

test('⚠️ ad ve sebep TEK parantezde: iki ayrı parantez cümleyi okunmaz yapıyordu', () => {
  const a = buildScanFailureAnomaly(
    ['gemini', 'openai'], ['openai'],
    { openai: { label: 'ChatGPT', error: 'quota' } },
  );
  assert.doesNotMatch(a.description, /\)\s*\(/, 'yan yana iki parantez olmamalı');
  assert.match(a.description, /\(ChatGPT; kota\/oran sınırı olabilir/);
});

test('⚠️ dedupe DARALDI: farklı motor düşünce farklı alarm yazılabilmeli', () => {
  const bir = buildScanFailureAnomaly(['gemini', 'openai'], ['openai'], { openai: { label: 'ChatGPT', error: 'quota' } });
  const iki = buildScanFailureAnomaly(['gemini', 'openai'], ['gemini'], { gemini: { label: 'Gemini', error: 'quota' } });
  assert.notEqual(bir.description, iki.description,
    'aynı metin olsaydı ikinci arıza birincinin gölgesinde 6 saat susardı');
});
