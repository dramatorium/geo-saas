/**
 * HAFTALIK ÖZET VE ZAMAN ÇİZGİSİ: ÖLÇÜLMEMİŞİ ÖLÇÜLMÜŞ GİBİ SUNMA.
 *
 * `GET /api/v1/insights/:tenantId` yanıtındaki `timeline.weeklySummary` müşteriye
 * doğrudan cümle olarak gidiyor. 08-28 denetiminde ÇALIŞTIRILARAK ölçülen üç kusur:
 *
 *   1. Önceki hafta HİÇ ÖLÇÜLMEMİŞ bir sorgu "en güçlü yükseliş" sayılıyordu.
 *      `buildQueryChanges` yeni sorgunun "delta"sını güncel skorunun KENDİSİ
 *      yapıyor (`previousScore === null ? currentScore : …`), yani ilk taramasında
 *      %100 çıkan bir sorgu "+100 puan" diye kutlanıyordu.
 *   2. Rakip satırının "yalnız iki haftanın da ölçümü varsa" koruması, tam da
 *      yazıldığı durumda geçmiyordu: süzgeç `typeof === 'number'` ve rakibi
 *      olmayan kiracıda sunucu ortalamayı 0 (SAYI) üretiyordu -> "%0 -> %0".
 *   3. Haftalık skor farkı ham `metric.score` üzerinden kuruluyordu; ölçüm
 *      kapsamı (motor seti) ya da sorgu seti değişince fark elma-armut oluyordu.
 *      Bu depoda ölçülmüş bir olayın (2026-06-17: skor %38'den %20'ye "düştü",
 *      sebep kotası biten motorun setten çıkmasıydı) aynısı.
 *
 * ⚠️ İDDİALAR DAVRANIŞSAL: gerçek `getInsights` sahte Prisma ile çalıştırılıyor,
 *    üretilen yanıt denetleniyor (metin eşleştirme değil, üretilen veri).
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { getInsights } from '../controllers/insightsController.js';
import { mockReq, mockRes } from './helpers/http.js';

const T = 'tenant-haftalik';

/** n koşuluk tek sorgu; `vis` kadarı görünür. */
function runs(query, vis, total = 2) {
  return Array.from({ length: total }, (_, i) => ({ query, visible: i < vis }));
}

/** Motor kırılımı: kapsam kıyası buradan okunuyor. */
function be(byScore) {
  return Object.fromEntries(
    Object.entries(byScore).map(([id, score]) => [id, { score, label: id, totalRuns: 2 }]),
  );
}

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('tenant', [{
    id: T, name: 'Ölçüm Test', url: 'https://olcum.test', businessType: 'Florist',
    createdAt: new Date('2026-06-01T00:00:00Z'),
  }]);
});

async function insights() {
  const res = mockRes();
  await getInsights(mockReq({ params: { tenantId: T } }), res);
  return res.body;
}

/* ═════════════ 1. YENİ SORGU "YÜKSELİŞ" DEĞİL ═════════════ */

test('⚠️⚠️ ilk kez ölçülen sorgu "en güçlü yükseliş" olarak yazılmıyor', async () => {
  prisma.__seed('citationMetric', [
    {
      id: 'm1', tenantId: T, score: 0, scannedAt: new Date('2026-06-01T10:00:00Z'), competitorMentions: {},
      selfMentions: { runs: [...runs('a sorgusu', 0), ...runs('b sorgusu', 0)], byEngine: be({ gemini: 0 }) },
    },
    {
      id: 'm2', tenantId: T, score: 33, scannedAt: new Date('2026-06-10T10:00:00Z'), competitorMentions: {},
      selfMentions: {
        runs: [...runs('a sorgusu', 0), ...runs('b sorgusu', 0), ...runs('c sorgusu', 2)],
        byEngine: be({ gemini: 33 }),
      },
    },
  ]);

  const body = await insights();
  const bullets = body.timeline.weeklySummary.bullets.join('\n');
  assert.ok(!/En güçlü yükseliş/.test(bullets),
    `HİÇ ÖLÇÜLMEMİŞ sorgu yükseliş sayılıyor. Çıktı:\n${bullets}`);
  assert.match(bullets, /İlk kez ölçülen 1 sorgu/,
    'Yeni sorgu tamamen yutuldu; "ilk ölçüm" olarak anılmalı.');
  const yeni = body.timeline.queryChanges.find((q) => q.query === 'c sorgusu');
  assert.equal(yeni.direction, 'new', 'senaryo değişmiş: c sorgusu yeni olmalı');
});

test('⚠️⚠️ KIYASLANABİLİR haftada bile yeni sorgu "yükseliş" olmuyor (kapı sorgu bazında)', async () => {
  /* ⚠️⚠️ SENARYONUN ŞEKLİ KASITLI, SADELEŞTİRME NÖBETÇİYİ SESSİZCE SİLAHSIZLANDIRIR.
     `buildQueryChanges` SON İKİ METRİĞİ kıyaslıyor; haftalık kıyaslanabilirlik
     kapısı ise HAFTAYA İNDİRGENMİŞ son iki metriği. Aynı hafta içinde iki tarama
     varsa bu ikisi FARKLI çiftler olur:
       hafta1 : m_eski  (a, b, c)
       hafta2 : m_orta  (a, b)      <- yalnız `buildQueryChanges` görüyor
       hafta2 : m_yeni  (a, b, c)   <- haftanın temsilcisi
     Haftalık kapı "sorgu seti değişmedi" diyor (m_eski ile m_yeni aynı), ama
     sorgu bazında "c" ilk kez ölçülmüş görünüyor. Basit senaryoda kapı zaten
     kapandığı için mutasyon (rising süzgecine 'new' geri eklemek) YAKALANMIYORDU;
     mutasyonla ölçüldü. */
  prisma.__seed('citationMetric', [
    {
      id: 'm-eski', tenantId: T, score: 0, scannedAt: new Date('2026-06-01T10:00:00Z'), competitorMentions: {},
      selfMentions: { runs: [...runs('a sorgusu', 0), ...runs('b sorgusu', 0), ...runs('c sorgusu', 0)], byEngine: be({ gemini: 0 }) },
    },
    {
      id: 'm-orta', tenantId: T, score: 0, scannedAt: new Date('2026-06-08T09:00:00Z'), competitorMentions: {},
      selfMentions: { runs: [...runs('a sorgusu', 0), ...runs('b sorgusu', 0)], byEngine: be({ gemini: 0 }) },
    },
    {
      id: 'm-yeni', tenantId: T, score: 33, scannedAt: new Date('2026-06-10T09:00:00Z'), competitorMentions: {},
      selfMentions: { runs: [...runs('a sorgusu', 0), ...runs('b sorgusu', 0), ...runs('c sorgusu', 2)], byEngine: be({ gemini: 33 }) },
    },
  ]);

  const body = await insights();
  assert.equal(body.timeline.weeklySummary.scoreComparable, true,
    'senaryo bozuldu: haftalık kapı zaten kapalıysa bu test sorgu-bazlı kapıyı ölçmez');
  const yeni = body.timeline.queryChanges.find((q) => q.query === 'c sorgusu');
  assert.equal(yeni.direction, 'new', 'senaryo bozuldu: c sorgusu "new" olmalı');
  const bullets = body.timeline.weeklySummary.bullets.join('\n');
  assert.ok(!/En güçlü yükseliş/.test(bullets),
    `Kıyaslanabilir haftada ölçülmemiş sorgu "+100 puan yükseliş" diye yazılıyor. Çıktı:\n${bullets}`);
  assert.match(bullets, /İlk kez ölçülen 1 sorgu/);
});

test('gerçek yükseliş HÂLÂ yazılıyor (aşırı düzeltme yok)', async () => {
  prisma.__seed('citationMetric', [
    {
      id: 'm1', tenantId: T, score: 0, scannedAt: new Date('2026-06-01T10:00:00Z'), competitorMentions: {},
      selfMentions: { runs: [...runs('a sorgusu', 0)], byEngine: be({ gemini: 0 }) },
    },
    {
      id: 'm2', tenantId: T, score: 100, scannedAt: new Date('2026-06-10T10:00:00Z'), competitorMentions: {},
      selfMentions: { runs: [...runs('a sorgusu', 2)], byEngine: be({ gemini: 100 }) },
    },
  ]);

  const bullets = (await insights()).timeline.weeklySummary.bullets.join('\n');
  assert.match(bullets, /En güçlü yükseliş: "a sorgusu"/, 'Ölçülmüş gerçek yükseliş de kayboldu.');
});

/* ═════════════ 2. RAKİBİ OLMAYAN KİRACIDA "%0" YOK ═════════════ */

test('⚠️⚠️ hiç rakip tanımlanmamışken rakip ortalaması 0 DEĞİL null', async () => {
  /* ⚠️ Bu, YENİ KAYDOLAN HER HESABIN varsayılan durumu: Competitor tablosunda
     tek satır yokken yanıt `avgCompetitorScore:0` + `clientGap:66` üretiyordu ve
     aynı yanıtın `headline` alanı "Henüz taranmış rakip yok." diyordu. */
  prisma.__seed('citationMetric', [{
    id: 'm1', tenantId: T, score: 66, scannedAt: new Date('2026-06-10T10:00:00Z'), competitorMentions: {},
    selfMentions: { runs: runs('a sorgusu', 2), byEngine: be({ gemini: 66 }) },
  }]);

  const body = await insights();
  assert.equal(body.avgCompetitorScore, null, 'Boş kümenin ortalaması 0 yazılıyor.');
  assert.equal(body.clientGap, null, 'Ölçülmemiş rakibe karşı fark ilan ediliyor.');
  assert.match(body.headline, /Henüz taranmış rakip yok/);
  const hafta = body.timeline.weeks.at(-1);
  assert.equal(hafta.avgCompetitorScore, null, 'Grafikte %0 rakip çizgisi çiziliyor.');
  assert.equal(hafta.clientGap, null);
});

test('⚠️ ölçülmüş rakip HÂLÂ ortalamaya giriyor (0 skor dahil)', async () => {
  prisma.__seed('competitor', [
    { id: 'c1', tenantId: T, name: 'Rakip A', url: 'https://a.test', status: 'SCANNED', baselineScore: 40 },
    { id: 'c2', tenantId: T, name: 'Rakip B', url: 'https://b.test', status: 'SCANNED', baselineScore: 0 },
  ]);
  prisma.__seed('citationMetric', [{
    id: 'm1', tenantId: T, score: 66, scannedAt: new Date('2026-06-10T10:00:00Z'), competitorMentions: {},
    selfMentions: { runs: runs('a sorgusu', 2), byEngine: be({ gemini: 66 }) },
  }]);

  const body = await insights();
  assert.equal(body.avgCompetitorScore, 20, 'Ölçülmüş rakip ortalaması kayboldu (0 skorlu rakip yutulmuş olabilir).');
  assert.equal(body.clientGap, 46);
});

test('rakip satırı "%0 -> %0" yazmıyor (koruma gerçekten geçiyor)', async () => {
  prisma.__seed('citationMetric', [
    {
      id: 'm1', tenantId: T, score: 10, scannedAt: new Date('2026-06-01T10:00:00Z'), competitorMentions: {},
      selfMentions: { runs: runs('a sorgusu', 0), byEngine: be({ gemini: 10 }) },
    },
    {
      id: 'm2', tenantId: T, score: 40, scannedAt: new Date('2026-06-10T10:00:00Z'), competitorMentions: {},
      selfMentions: { runs: runs('a sorgusu', 1), byEngine: be({ gemini: 40 }) },
    },
  ]);

  const bullets = (await insights()).timeline.weeklySummary.bullets.join('\n');
  assert.ok(!/Rakip ortalaması/.test(bullets),
    `Ölçülmemiş rakip için haftalık cümle kuruluyor. Çıktı:\n${bullets}`);
  assert.ok(!/%0 -> %0/.test(bullets));
});

/* ═════════════ 3. KIYASLANABİLİRLİK KAPISI ═════════════ */

test('⚠️⚠️ motor seti değişince haftalık skor farkı KURULMUYOR', async () => {
  /* 2026-06-17 olayının senaryosu: openai kotası bitti, setten düştü; havuz
     yüzdesi kendiliğinden değişti. `isCompleteMetric` bunu göremiyor (motor
     yapılandırmadan çıkınca kapsam iki taramada da "tam" görünür). */
  prisma.__seed('citationMetric', [
    {
      id: 'm1', tenantId: T, score: 38, scannedAt: new Date('2026-06-01T10:00:00Z'), competitorMentions: {},
      selfMentions: { runs: runs('a sorgusu', 1), byEngine: be({ gemini: 20, openai: 56 }) },
    },
    {
      id: 'm2', tenantId: T, score: 20, scannedAt: new Date('2026-06-10T10:00:00Z'), competitorMentions: {},
      selfMentions: { runs: runs('a sorgusu', 1), byEngine: be({ gemini: 20 }) },
    },
  ]);

  const body = await insights();
  const ozet = body.timeline.weeklySummary;
  assert.equal(ozet.scoreDelta, null, 'Motor seti değişmişken "18 puan düştü" farkı kuruluyor.');
  assert.equal(ozet.scoreComparable, false);
  assert.equal(ozet.incomparableReason, 'engine_set_changed');
  assert.equal(body.timeline.scoreComparable, false);
  assert.equal(body.timeline.engineSetChanged, true);
  const bullets = ozet.bullets.join('\n');
  assert.match(bullets, /kıyaslanamaz/);
  assert.match(bullets, /openai/, 'Düşen motorun adı söylenmiyor; operatör sebebi göremez.');
  assert.ok(!/18 puan/.test(bullets), 'Kompozisyon artefaktı hâlâ puan farkı olarak yazılıyor.');
});

test('⚠️⚠️ sorgu seti değişince de haftalık skor farkı KURULMUYOR', async () => {
  prisma.__seed('citationMetric', [
    {
      id: 'm1', tenantId: T, score: 0, scannedAt: new Date('2026-06-01T10:00:00Z'), competitorMentions: {},
      selfMentions: { runs: [...runs('a sorgusu', 0), ...runs('b sorgusu', 0)], byEngine: be({ gemini: 0 }) },
    },
    {
      id: 'm2', tenantId: T, score: 33, scannedAt: new Date('2026-06-10T10:00:00Z'), competitorMentions: {},
      selfMentions: {
        runs: [...runs('a sorgusu', 0), ...runs('b sorgusu', 0), ...runs('c sorgusu', 2)],
        byEngine: be({ gemini: 33 }),
      },
    },
  ]);

  const ozet = (await insights()).timeline.weeklySummary;
  assert.equal(ozet.scoreDelta, null, 'Farklı sorular sorulmuşken skor farkı kuruluyor.');
  assert.equal(ozet.incomparableReason, 'query_set_changed');
});

test('kapsam AYNIyken haftalık fark HÂLÂ kuruluyor (aşırı düzeltme yok)', async () => {
  prisma.__seed('citationMetric', [
    {
      id: 'm1', tenantId: T, score: 20, scannedAt: new Date('2026-06-01T10:00:00Z'), competitorMentions: {},
      selfMentions: { runs: runs('a sorgusu', 0), byEngine: be({ gemini: 20, openai: 20 }) },
    },
    {
      id: 'm2', tenantId: T, score: 50, scannedAt: new Date('2026-06-10T10:00:00Z'), competitorMentions: {},
      selfMentions: { runs: runs('a sorgusu', 1), byEngine: be({ gemini: 50, openai: 50 }) },
    },
  ]);

  const ozet = (await insights()).timeline.weeklySummary;
  assert.equal(ozet.scoreComparable, true);
  assert.equal(ozet.scoreDelta, 30, 'Gerçek ve kıyaslanabilir değişim de bastırılmış.');
  assert.match(ozet.bullets.join('\n'), /30 puan arttı/);
});
