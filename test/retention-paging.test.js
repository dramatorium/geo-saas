/**
 * Saklama temizliğinin SAYFALI tarama + PARÇALI silme yolları.
 *
 * NEDEN: `pruneCitationMetricsKeepLatest` eskiden `where` filtresi OLMADAN tek bir
 * `findMany` yapıyordu → tüm tenant'ların BÜTÜN CitationMetric tablosu belleğe
 * geliyordu. Bu tablo her taramada büyür; temizlik işi zaten o yüzden var, yani
 * en çok ihtiyaç duyulduğu anda en çok bellek harcıyordu. Silme de tek
 * `id: { in: [...] }` idi → PostgreSQL'in 65535 bağlanabilir parametre tavanını
 * aşınca sorgu KOMPLE HATA VERİRDİ (yalnız yavaşlık değil, doğruluk sınırı).
 *
 * Mevcut retention testleri onlarca satırla çalışıyor; sayfa boyutu 1000 olduğu
 * için yeni kod yolları ORADA HİÇ ÇALIŞMIYOR. Bu dosya sayfa sınırını bilerek aşar.
 */

import { beforeEach, test, mock } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { runRetention } from '../services/maintenance/retention.js';

const PAGE = 1000;          // retention.js SCAN_PAGE_SIZE
const CHUNK = 1000;         // retention.js DELETE_CHUNK_SIZE
const now = Date.UTC(2026, 7, 1);

beforeEach(() => prisma.__reset());

/** scannedAt kesin azalan → global desc sıralama deterministik. */
async function seedMetrics(tenantId, count, startOffset = 0) {
  for (let i = 0; i < count; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await prisma.citationMetric.create({
      data: { tenantId, score: i, scannedAt: new Date(now - (startOffset + i) * 1000) },
    });
  }
}

test('sayfa sınırının TAM katında durur ve doğru sayıda siler (sonsuz döngü yok)', async () => {
  await seedMetrics('t_exact', 2 * PAGE); // tam 2000 → son sayfa tam dolu
  const out = await runRetention({ now, metricKeep: 3 });

  assert.deepEqual(out.errors, []);
  assert.equal(out.citationMetricDeleted, 2 * PAGE - 3);
  assert.equal(await prisma.citationMetric.count(), 3, 'yalnız en yeni 3 satır kalmalı');
});

test('tenant sayacı SAYFALAR ARASINDA taşınır (araya giren tenant bozmaz)', async () => {
  // İki tenant'ın satırları global desc sıralamada iç içe geçsin diye kaydırmalı tohum.
  await seedMetrics('t_A', 1300, 0);
  await seedMetrics('t_B', 1300, 0.5); // yarım saniye kaydırma → araya girer

  const out = await runRetention({ now, metricKeep: 5 });

  assert.deepEqual(out.errors, []);
  assert.equal(out.citationMetricDeleted, (1300 - 5) * 2);
  assert.equal(await prisma.citationMetric.count(), 10, 'her tenant 5 satır tutmalı');
  const left = await prisma.citationMetric.findMany({});
  const perTenant = left.reduce((acc, r) => { acc[r.tenantId] = (acc[r.tenantId] || 0) + 1; return acc; }, {});
  assert.deepEqual(perTenant, { t_A: 5, t_B: 5 }, 'sayım tenant başına doğru olmalı');
});

test('sayfalı taramalar TOPLAM sıralama geçer (id tie-breaker) — atlama/çift sayma kilidi', async () => {
  // NEDEN: OFFSET sayfalamada `scannedAt desc` gibi EŞİTLİK barındıran bir sıralama
  // yeterli değil — eşit değerli satırların sırası PostgreSQL'de tanımsızdır ve
  // sorgudan sorguya değişebilir. Sayfa sınırına denk gelirse satır ATLANIR ya da
  // İKİ KEZ görünür; iki kez görünen satır tenant sayacını şişirip korunması gereken
  // bir metriği sildirir → VERİ KAYBI. Bu yüzden benzersiz kolon tie-breaker ŞART.
  //
  // ⚠️ fakePrisma `_order`'da yalnız İLK anahtarı kullanır → tie-breaker'ın ETKİSİ
  // testte gözlenemez. O yüzden burada etkisini değil, GEÇİLDİĞİNİ assert ediyoruz.
  await seedMetrics('t_order', 30);
  await prisma.usageEvent.create({
    data: { workspaceId: 'ws', operation: 'MANUAL_SCAN', periodKey: '2025-01', createdAt: new Date(now - 400 * 24 * 3600 * 1000) },
  });

  const seen = { citationMetric: [], usageEvent: [] };
  for (const name of Object.keys(seen)) {
    const model = prisma[name];
    const orig = model.findMany.bind(model);
    mock.method(model, 'findMany', async (args = {}) => { seen[name].push(args.orderBy); return orig(args); });
  }

  try {
    await runRetention({ now, metricKeep: 5, usageEventDays: 90 });
  } finally {
    mock.restoreAll();
  }

  const hasIdTiebreak = (orderBy) => {
    const keys = (Array.isArray(orderBy) ? orderBy : [orderBy])
      .filter(Boolean)
      .flatMap((o) => Object.keys(o));
    return keys.includes('id');
  };

  for (const [name, orders] of Object.entries(seen)) {
    assert.ok(orders.length > 0, `${name} için sayfalı tarama gözlenmedi (test bağlantısı kopmuş olabilir)`);
    for (const orderBy of orders) {
      assert.ok(orderBy, `${name}: sayfalı tarama orderBy'SIZ çağrılmış — sayfalar arası sıra garantisiz`);
      assert.ok(
        hasIdTiebreak(orderBy),
        `${name}: orderBy benzersiz tie-breaker (id) içermeli, aksi hâlde OFFSET sayfalama `
        + `satır atlayabilir/çift sayabilir. Gelen: ${JSON.stringify(orderBy)}`
      );
    }
  }
});

test('tarama HER ZAMAN take ile sınırlı; silme parçalara bölünür', async () => {
  await seedMetrics('t_spy', 2500);

  const findManyCalls = [];
  const deleteBatchSizes = [];
  const model = prisma.citationMetric;
  const origFind = model.findMany.bind(model);
  const origDel = model.deleteMany.bind(model);

  mock.method(model, 'findMany', async (args = {}) => { findManyCalls.push(args); return origFind(args); });
  mock.method(model, 'deleteMany', async (args = {}) => {
    const ids = args?.where?.id?.in;
    if (Array.isArray(ids)) deleteBatchSizes.push(ids.length);
    return origDel(args);
  });

  try {
    await runRetention({ now, metricKeep: 10 });
  } finally {
    mock.restoreAll();
  }

  const scans = findManyCalls.filter((a) => a.orderBy);
  assert.ok(scans.length >= 3, `2500 satır en az 3 sayfa istemeli, istenen: ${scans.length}`);
  assert.ok(
    scans.every((a) => a.take === PAGE),
    'her tarama sorgusu take ile sınırlı olmalı — filtresiz tam tablo taraması geri gelmemeli'
  );
  assert.ok(deleteBatchSizes.length >= 2, `2490 silme parçalanmalı, parça sayısı: ${deleteBatchSizes.length}`);
  assert.ok(
    deleteBatchSizes.every((n) => n <= CHUNK),
    `hiçbir deleteMany ${CHUNK} id'den fazlasını almamalı (Postgres 65535 parametre tavanı): ${deleteBatchSizes}`
  );
  assert.equal(deleteBatchSizes.reduce((a, b) => a + b, 0), 2500 - 10, 'parçaların toplamı silinecek sayıya eşit olmalı');
});

test('usageEvent: kalıcı periodKey\'ler sayfa sınırını aşsa da korunur', async () => {
  const old = new Date(now - 400 * 24 * 60 * 60 * 1000);
  // 1200 silinebilir aylık event + araya serpiştirilmiş 30 kalıcı marker.
  for (let i = 0; i < 1200; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await prisma.usageEvent.create({ data: { workspaceId: 'ws1', operation: 'MANUAL_SCAN', periodKey: '2025-01', createdAt: old } });
    if (i % 40 === 0) {
      // eslint-disable-next-line no-await-in-loop
      await prisma.usageEvent.create({ data: { workspaceId: 'ws1', operation: 'MANUAL_SCAN', periodKey: 'lifetime', createdAt: old } });
    }
  }
  const permanentBefore = 30;

  const out = await runRetention({ now, usageEventDays: 90 });

  assert.deepEqual(out.errors, []);
  assert.equal(out.usageEventDeleted, 1200);
  const left = await prisma.usageEvent.findMany({});
  assert.equal(left.length, permanentBefore, 'lifetime markerleri sayfa sınırından bağımsız korunmalı');
  assert.ok(left.every((r) => r.periodKey === 'lifetime'));
});
