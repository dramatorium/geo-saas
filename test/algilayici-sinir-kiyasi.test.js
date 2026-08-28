/**
 * ALGILAYICI SÜRÜM SINIRINI AŞAN KIYAS.
 *
 * ⚠️⚠️ NEDEN VAR (2026-08-28 gerileme bulgusu). Aynı gün `ALGILAYICI_SURUMU`
 *    `detect-v1`den `detect-v2`ye çıktı: marka algılamadaki sahte pozitif
 *    düzeltildi ("Özel Yaşam Hastanesi" markası için "özel hastaneler arasında
 *    Acıbadem..." cümlesi artık anılma sayılmıyor).
 *
 *    DÜZELTMENİN YÖNÜ ŞİŞMEYİ DURDURMAKTI; SINIRIN YÖNÜ SAHTE DÜŞÜŞ ÜRETMEK.
 *    Zincir ölçülerek çıkarıldı:
 *      · `run.baselineQueries` v1 ile yazıldı, takip taraması v2 ile koştu,
 *      · çok kelimeli ve kısa adıyla anılan bir markada `mentioned` false'a döndü,
 *      · `perQueryVisibility` tam o alanı okuyor, oran düştü,
 *      · verdict 'worse' oldu ve ürün müşteriye "görünürlük düştü, bu boost'u
 *        geri almayı değerlendir" yazdı. SİTE HİÇ DEĞİŞMEMİŞKEN.
 *    Aynı sınır haftalık e-postadaki lift'i ve giriş gerektirmeyen public
 *    raporu da negatife çeviriyordu.
 *
 * ⚠️⚠️ SÜRÜM DAMGASI TEK BAŞINA YETMİYOR. Damga vardı ve `kiyaslanabilirMi`
 *    onu zaten karşılaştırıyordu; ölçüldü ki ÜRETİMDE TEK ÇAĞIRANI vardı:
 *    `services/observability/teshis.js`, yani yalnız operatör teşhis ekranı.
 *    Müşteriye giden üç kıyasın (boost verdict, pilot raporu, panel zaman
 *    çizelgesi) hiçbiri sürümü görmüyordu. Bu dosya o üç yolu birden kolluyor.
 *    ⚠️ "Bir alan kaydediliyor" ile "bir alan OKUNUYOR" ayrı şeyler; bu depoda
 *       aynı sınıf üç kez çıktı (`kiyaslanabilirMi`, `detectQuerySetDrift`,
 *       `comparableScoreSeries`).
 *
 * ⚠️ KÜNYESİZ KAYIT `detect-v1` SAYILIYOR, "bilinmiyor" değil. İlk yazımda
 *    fail-closed yaptım (künye yoksa kıyaslanamaz) ve süit sekiz testte kırmızı
 *    verdi; sebep doğruydu: künyesi olmayan İKİ ölçüm birbirine göre aynı
 *    algılayıcıyla ölçülmüştür (ikisi de 08-21 damga öncesi, yani v1). Zararlı
 *    olan KARIŞIK çift ve kural onu doğru yakalıyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { algilayiciAyni } from '../services/citation/protokol.js';
import { buildPilotReport } from '../services/growth/pilotReport.js';

const kunye = (algilayici) => ({
  surum: 1,
  skorYontemi: 'gorunurluk-orani-v1',
  algilayici,
  runsPerQuery: 3,
  sorguSeti: { parmakIzi: 'ayni', adet: 2 },
  motorlar: { gemini: { model: 'g' } },
});

/** İki taramalık en küçük gerçekçi seri. */
function metrikler({ tabanAlg, guncelAlg, tabanSkor = 20, guncelSkor = 40 }) {
  /* ⚠️ Sorgu seti `selfMentions.runs`tan okunuyor (`metricQuerySet`), `perQuery`den
     DEĞİL. İlk yazımda `perQuery` verdim ve set boş çıktı; test kendi fixture'ını
     yanlış kurmuştu. Üretimin okuduğu alanı ver, benzerini değil. */
  const ortak = {
    selfMentions: {
      byEngine: { gemini: { mentioned: true } },
      runs: [
        { query: 'a', mentioned: true },
        { query: 'b', mentioned: false },
      ],
    },
    engineCoverage: { complete: true },
  };
  return [
    { ...ortak, score: tabanSkor, scannedAt: '2026-08-01T00:00:00.000Z', protokol: tabanAlg ? kunye(tabanAlg) : null },
    { ...ortak, score: guncelSkor, scannedAt: '2026-08-20T00:00:00.000Z', protokol: guncelAlg ? kunye(guncelAlg) : null },
  ];
}

test('⚠️⚠️ algilayiciAyni: SÜRÜM SINIRI yakalanıyor, aynı sürüm serbest', () => {
  assert.equal(algilayiciAyni(kunye('detect-v1'), kunye('detect-v2')).ayni, false);
  assert.equal(algilayiciAyni(kunye('detect-v2'), kunye('detect-v2')).ayni, true);
  assert.match(
    algilayiciAyni(kunye('detect-v1'), kunye('detect-v2')).sebep,
    /detect-v1 -> detect-v2/,
    'sebep hangi sürümden hangisine geçildiğini söylemiyor; operatör ne yapacağını bilemez',
  );
});

test('⚠️⚠️ KÜNYESİZ kayıt v1 sayılıyor: ikisi de künyesizse KIYASLANABİLİR', () => {
  /* Bu iddia bir aşırı düzeltmeyi engelliyor. Fail-closed yazım gerçek
     kıyasları da kapatıyordu ve süit onu sekiz testte yakaladı. */
  assert.equal(algilayiciAyni(null, null).ayni, true, 'iki künyesiz ölçüm sebepsiz kıyaslanamaz sayılıyor');
  assert.equal(algilayiciAyni(undefined, kunye('detect-v1')).ayni, true, 'künyesiz kayıt v1 ile aynı sayılmalı');
});

test('⚠️⚠️ KARIŞIK çift (künyesiz taban + v2 takip) kıyaslanamaz', () => {
  /* Zararlı olan tam bu durum: taban 08-21 öncesi (v1), takip v2. */
  const r = algilayiciAyni(null, kunye('detect-v2'));
  assert.equal(r.ayni, false);
  assert.match(r.sebep, /detect-v1 -> detect-v2/);
});

test('⚠️⚠️ pilot raporu: algılayıcı değişince LIFT hesaplanmıyor', () => {
  const bozuk = buildPilotReport({
    tenant: { id: 't1', name: 'T' },
    metricsAsc: metrikler({ tabanAlg: 'detect-v1', guncelAlg: 'detect-v2' }),
    competitors: [],
    avgCompetitorScore: null,
    clientGap: null,
  });
  assert.equal(bozuk.successMetrics.visibility.lift, null, 'sürüm sınırını aşan fark hesaplanıyor; sahte düşüş/artış üretir');
  assert.equal(bozuk.successMetrics.visibility.comparable, false);
  assert.equal(bozuk.successMetrics.visibility.incomparableReason, 'detector_changed');
  assert.match(
    String(bozuk.successMetrics.visibility.incomparableNote),
    /algılayıcı değişti/,
    'sebep metni taşınmıyor; "kıyaslanamaz" demek tek başına okuyana bir şey söylemiyor',
  );
  assert.equal(bozuk.beforeAfter.algilayici.changed, true);
});

test('⚠️ aşırı düzeltme yok: AYNI algılayıcıda lift HÂLÂ hesaplanıyor', () => {
  const saglam = buildPilotReport({
    tenant: { id: 't1', name: 'T' },
    metricsAsc: metrikler({ tabanAlg: 'detect-v2', guncelAlg: 'detect-v2' }),
    competitors: [],
    avgCompetitorScore: null,
    clientGap: null,
  });
  assert.equal(saglam.successMetrics.visibility.lift, 20, 'aynı algılayıcıda kıyas kapatılmış; düzeltme fazla geniş');
  assert.equal(saglam.successMetrics.visibility.comparable, true);
  assert.equal(saglam.successMetrics.visibility.incomparableReason, null);
});

test('⚠️⚠️ sorgu seti sayıları AYNI ÇİFTTEN okunuyor', () => {
  /* ⚠️ `currentCount` eskiden `querySetDrift.lastMeasuredCount`tan geliyordu ve
     o değer `completeMetrics` süzgecinden geçmiş BAŞKA bir metriğe ait olabiliyordu:
     rapor iki farklı çiftin sayılarını yan yana yazıyordu.
     ⚠️⚠️ BU TEST İLK YAZIMDA MUTASYONU KAÇIRDI (paper tiger). Fixture'da iki
        kaynak AYNI sayıyı veriyordu, yani ayrışmayı üretebilecek durum hiç
        kurulmamıştı. Ayrışma için EKSİK KAPSAMLI bir metriğin listenin SONUNA
        gelmesi gerekiyor: `buildPilotReport` ham son kaydı `current` seçiyor,
        `detectQuerySetDrift` ise `completeMetrics` süzgecinden geçeni. */
  const seri = metrikler({ tabanAlg: 'detect-v2', guncelAlg: 'detect-v2' });
  /* Eksik kapsamlı, ÜÇ sorgulu en yeni kayıt: `current` bu olacak (3 sorgu),
     `lastMeasuredCount` ise tam kapsamlı olandan gelecek (2 sorgu). */
  /* ⚠️⚠️ EKSİKLİK `engineCoverage.complete` İLE KURULMUYOR. `isCompleteMetric`
     `summarizeMetricCoverage`e bakıyor ve o, kaydın KENDİ `selfMentions.coverage`
     ya da `selfMentions.engines` + `byEngine` kırılımını okuyor; benim uydurduğum
     `engineCoverage` alanı hiç okunmuyordu, yani metrik TAM sayılıyor ve mutasyon
     yine kaçıyordu. Üretimin okuduğu alanı kur: yapılandırılmış motorlardan biri
     hata almış olsun. */
  seri.push({
    score: 45,
    scannedAt: '2026-08-27T00:00:00.000Z',
    protokol: kunye('detect-v2'),
    selfMentions: {
      engines: ['gemini', 'openai'],
      byEngine: {
        gemini: { mentioned: true, totalRuns: 3 },
        openai: { error: 'insufficient_quota', totalRuns: 0 },
      },
      runs: [
        { query: 'a', mentioned: true },
        { query: 'b', mentioned: false },
        { query: 'c', mentioned: true },
      ],
    },
  });

  const r = buildPilotReport({
    tenant: { id: 't1', name: 'T' },
    metricsAsc: seri,
    competitors: [],
    avgCompetitorScore: null,
    clientGap: null,
  });
  const qs = r.beforeAfter.querySet;
  assert.ok(qs, 'querySet bloğu yok');
  assert.equal(qs.baselineCount, 2, 'baselineCount raporun kendi seçtiği tabandan gelmiyor');
  assert.equal(
    qs.currentCount,
    3,
    'currentCount raporun seçtiği GÜNCEL kayıttan değil, başka bir metrikten geliyor; '
    + 'iki sayı aynı çifte ait değil',
  );
});

test('⚠️⚠️ kiracının KENDİ skoru ölçülmemişse rakip farkı da yazılmıyor', async () => {
  /* ⚠️ Rakip ortalaması 08-28'de `null`a çevrildi ama kiracının kendi skoru
     `?? 0` kalmıştı, yani kural YARIM uygulanmıştı. Hiç tam ölçümü olmayan
     kiracıda rapor "AI görünürlük: — → —" derken yanında "Rakip farkı: %-70"
     yazıyordu. Birini bilmeden fark yazmak, bilmediğimizi sıfır saymakla aynı.
     ⚠️⚠️ BU TEST İLK YAZIMDA MUTASYONU KAÇIRDI (paper tiger) ve sebebi öğretici:
        `clientScore ?? 0` satırı `buildPilotReport`ta DEĞİL, onu besleyen
        `assemblePilotReport`ta. Saf fonksiyonu sınamak yalanın KAYNAĞINI
        sınamıyordu. Aynı tuzağa bu turda ikinci kez düşüldü; kural şu: yalanın
        DOĞDUĞU çağrı yerini sına, tükettiği yeri değil. */
  const { assemblePilotReport } = await import('../services/growth/pilotEmail.js');
  const prisma = (await import('../services/db/prisma.js')).default;
  prisma.__reset();
  prisma.__seed('tenant', [{ id: 't-olcumsuz', name: 'T', domain: 'x.co', isActive: true, workspaceId: null }]);
  /* Rakipleri ÖLÇÜLMÜŞ ama kiracının kendi tam taraması YOK: kusurun tam koşulu. */
  prisma.__seed('competitor', [
    { id: 'c1', tenantId: 't-olcumsuz', status: 'SCANNED', baselineScore: 70, domain: 'r1.co' },
  ]);

  /* ⚠️ `assemblePilotReport` `{ tenant, report }` döndürüyor, raporu doğrudan
     değil; ilk yazımda düz nesne varsaydım ve test `TypeError` ile düştü. */
  const { report } = await assemblePilotReport('t-olcumsuz');
  assert.ok(report, 'rapor üretilmedi (test kurulumu bozuk)');
  assert.equal(report.successMetrics.visibility.current, null, 'ölçümü olmayan kiracıya skor yazılıyor');
  assert.equal(
    report.successMetrics.competitorGap.current,
    null,
    'kiracının kendi skoru ölçülmemişken rakip farkı yazılıyor; bilinmeyen sayı sıfır sayılmış',
  );
  assert.equal(report.successMetrics.competitorGap.avgCompetitor, 70, 'rakip ortalaması da düşmüş; kusurun koşulu kurulmamış');
});
