import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import prisma from '../services/db/prisma.js';
import { overview, tenantDashboard } from '../controllers/dashboardController.js';
import { getOnboardingStatus } from '../controllers/tenantController.js';
import { edgeCoachingHandler } from '../controllers/edgeController.js';
import { createEdgeApiKey } from '../services/edgeApiKeys.js';
import { getAdminOverview } from '../controllers/adminController.js';
import { cacheConnection, connection } from '../services/queue/connection.js';
import { mockReq, mockRes } from './helpers/http.js';

const COMPLETE_SELF = {
  runs: [{ query: 'q', visible: true }],
  totalRuns: 1,
  engines: ['test'],
  byEngine: { test: { label: 'Test', totalRuns: 1, score: 40 } },
  coverage: { expectedRunsPerEngine: 1 },
};
const INCOMPLETE_SELF = {
  runs: [],
  totalRuns: 0,
  engines: ['test'],
  byEngine: { test: { label: 'Test', totalRuns: 0, score: 0, error: '429' } },
  coverage: { expectedRunsPerEngine: 1 },
};

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: 'ws1', name: 'Workspace', plan: 'PRO' }]);
  prisma.__seed('tenant', [{
    id: 't1',
    name: 'Test İşletme',
    url: 'https://example.com',
    businessType: 'Organization',
    workspaceId: 'ws1',
    sameAsLinks: [],
    faqItems: [],
  }]);
  prisma.__seed('citationMetric', [
    {
      id: 'valid',
      tenantId: 't1',
      score: 40,
      scannedAt: new Date('2026-06-07T00:00:00Z'),
      selfMentions: COMPLETE_SELF,
      competitorMentions: { Rakip: 1 },
    },
    {
      id: 'partial',
      tenantId: 't1',
      score: 0,
      scannedAt: new Date('2026-06-08T00:00:00Z'),
      selfMentions: INCOMPLETE_SELF,
      competitorMentions: {},
    },
  ]);
});

after(() => {
  connection.disconnect();
  cacheConnection.disconnect();
});

/* ⚠️⚠️ BU TEST 2026-09-19'DA TERSİNE ÇEVRİLDİ (kullanıcı kararı: "ai taraması
   yaptığında 1 ai motoru eksik ölçerse bile sonuçları göster").
   ESKİ KURAL: `currentScore` yalnız TAM kapsamlı ölçümden gelirdi; bir motor
   kotaya takılınca panel bir önceki taramanın skorunda donuyor ve müşteri
   taramasının hiç çalışmadığını sanıyordu.
   YENİ KURAL üç parçalı ve ÜÇÜ BİRDEN korunmalı:
     1. skor + tarih EN SON ölçümden (tam olmasa da),
     2. yanıt o ölçümün kapsamını AÇIKÇA bildirir (`currentCoverage`),
     3. trend ve rakip anılmaları HÂLÂ yalnız tam ölçümlerden.
   Üçüncüsü pazarlık konusu değil: 2026-06-17'de OpenAI kotası bitince skor
   %38'den %20'ye "düştü" ve düşüş sahteydi. Eksik ölçümü seriye sokmak o
   hatayı geri getirir. */
test('tenant dashboard: skor SON ölçümden (eksik kapsamlı olsa da), trend tam ölçümlerden', async () => {
  const res = mockRes();
  await tenantDashboard(mockReq({ params: { id: 't1' }, method: 'GET' }), res);

  assert.equal(res.body.currentScore, 0, 'eksik kapsamlı son tarama gizleniyor');
  assert.equal(
    new Date(res.body.currentScanAt).toISOString(), '2026-06-08T00:00:00.000Z',
    'son tarama tarihi bir önceki taramada donmuş',
  );
  assert.equal(res.body.currentCoverage.complete, false, 'kapsam eksik olduğu bildirilmiyor');
  assert.ok(
    res.body.currentCoverage.failedEngines.length > 0,
    'hangi motorun ölçemediği yazılmıyor; sayı tek başına yetmiyor',
  );

  /* ⚠️ Trend ve rakip anılmaları DEĞİŞMEDİ: ikisi de karşılaştırmalı. */
  assert.deepEqual(res.body.scoreTrend.map((item) => item.score), [40],
    'eksik kapsamlı ölçüm trende sızdı: sahte düşüş üretir');
  assert.deepEqual(res.body.competitorMentions, { Rakip: 1 },
    'rakip anılmaları eksik kapsamlı ölçümden okunuyor');
});

/* ⚠️⚠️ INSIGHTS UCU 09-19'DA ATLANMIŞTI VE 10-05'TE YAKALANDI. Karar o gün
   `dashboardController`a uygulandı ama `insightsController` eski hâlinde
   kaldı: `clientScore` hâlâ `completeMetrics[0]`dan okunuyordu. Sonuç, iki
   ucun İKİ AYRI SAYI söylemesiydi: portföy satırı en son taramayı, Genel
   Bakış halkası ile AI Görünürlük ekranı bir öncekini. Hiç tam tarama
   olmamışsa skor `null` kalıyor ve ekranda rakam yerine boşluk duruyordu.
   Kullanıcı kararını 10-05'te tekrarladı: "ne olursa olsun bir motor eksikse
   skor verilmeli". */
test('⚠️⚠️ insights: skor SON ölçümden (eksik kapsamlı olsa da)', async () => {
  const { getInsights } = await import('../controllers/insightsController.js');
  const res = mockRes();
  await getInsights(mockReq({ params: { id: 't1' }, method: 'GET' }), res);
  assert.equal(res.body.error, false, 'insights ucu hata döndü');
  assert.equal(res.body.clientScore, 0,
    'insights eksik kapsamlı son taramayı gizliyor ve bir önceki skoru veriyor');
  /* Kapsam yine AÇIKÇA bildiriliyor: söylememek ile ölçmemek ayrı şeyler. */
  assert.equal(res.body.measurement.complete, false, 'kapsam bildirilmiyor');
});

test('⚠️ insights: HİÇ tam tarama yokken de skor geliyor (null kalmıyor)', async () => {
  /* En kötü hâl: müşterinin bütün taramalarında bir motor düşmüş. Eski kodda
     `completeMetrics` boş kalıyor ve skor `null` dönüyordu, yani ürün hiç
     ölçüm yapmamış gibi görünüyordu. */
  prisma.__seed('citationMetric', [{
    id: 'yalniz-eksik',
    tenantId: 't1',
    score: 23,
    scannedAt: new Date('2026-06-09T00:00:00Z'),
    selfMentions: INCOMPLETE_SELF,
    competitorMentions: {},
  }]);
  const { getInsights } = await import('../controllers/insightsController.js');
  const res = mockRes();
  await getInsights(mockReq({ params: { id: 't1' }, method: 'GET' }), res);
  assert.equal(res.body.clientScore, 23, 'tam tarama yokken skor null kalıyor');
});

test('⚠️⚠️ KIYAS İDDİASI TAŞIYAN ALANLAR hâlâ TAM ölçümden', () => {
  /* Pazarlık konusu değil: 2026-06-17'de motor eksilince skor "düştü" sanıldı
     ve düşüş sahteydi. Skoru göstermek ile iki ölçümü kıyaslamak ayrı şeyler.
     ⚠️ Bu iddia KAYNAĞA bakıyor: davranış testi mock veriyle bu ayrımı
        gösteremiyor, çünkü ikisi de aynı uçtan dönüyor. */
  const kaynak = readFileSync(new URL('../controllers/insightsController.js', import.meta.url), 'utf8');
  const i = kaynak.indexOf('const coaching = attachActionProgress(');
  assert.notEqual(i, -1, 'aksiyon ilerlemesi çağrısı yok');
  assert.match(kaynak.slice(i, i + 220), /completeMetrics/,
    '"Doğrulandı" rozeti eksik kapsamlı ölçümle hesaplanıyor: artış gerçek olmayabilir');
});

test('portföy satırı da SON ölçümü gösteriyor ve kapsamını bildiriyor', async () => {
  const { getPortfolio } = await import('../controllers/dashboardController.js');
  const res = mockRes();
  await getPortfolio(mockReq({ user: { role: 'ADMIN' }, query: {}, method: 'GET' }), res);
  const satir = (res.body.tenants || []).find((t) => t.id === 't1');
  assert.ok(satir, 'portföyde tenant yok');
  assert.equal(satir.score, 0, 'portföy eksik kapsamlı son taramayı gizliyor');
  assert.equal(satir.coverage.complete, false, 'portföy satırı kapsamı bildirmiyor');
});

test('dashboard overview excludes incomplete metrics from recent scans', async () => {
  const res = mockRes();
  await overview(mockReq({ method: 'GET' }), res);

  assert.deepEqual(res.body.latestMetrics.map((metric) => metric.id), ['valid']);
});

test('onboarding status ignores incomplete metrics when deciding completion', async () => {
  prisma.__seed('jobQueueTracker', [{
    id: 'onboarding',
    tenantId: 't1',
    workspaceId: 'ws1',
    jobType: 'ONBOARDING',
    status: 'COMPLETED',
    createdAt: new Date('2026-06-06T00:00:00Z'),
  }]);

  const res = mockRes();
  await getOnboardingStatus(mockReq({
    params: { trackerId: 'onboarding' },
    user: { role: 'CLIENT', workspaceId: 'ws1' },
    method: 'GET',
  }), res);

  assert.equal(res.body.scan.state, 'completed');
  assert.equal(res.body.latestMetric.score, 40);
});

test('admin overview excludes incomplete metrics from tenant and recent scan views', async () => {
  await prisma.tenant.update({
    where: { id: 't1' },
    data: {
      metrics: [
        {
          id: 'partial',
          score: 0,
          scannedAt: new Date('2026-06-08T00:00:00Z'),
          selfMentions: INCOMPLETE_SELF,
        },
        {
          id: 'valid',
          score: 40,
          scannedAt: new Date('2026-06-07T00:00:00Z'),
          selfMentions: COMPLETE_SELF,
        },
      ],
    },
  });

  const res = mockRes();
  await getAdminOverview(mockReq({ query: { limit: '20' }, method: 'GET' }), res);

  assert.equal(res.body.tenants[0].latestMetric.score, 40);
  assert.deepEqual(res.body.recentScans.map((scan) => scan.id), ['valid']);
});

test('WordPress Copilot coaching ignores a newer incomplete metric', async () => {
  const { rawKey } = await createEdgeApiKey('t1', 'test-copilot');
  const res = mockRes();
  await edgeCoachingHandler(mockReq({
    params: { tenantId: 't1' },
    headers: { 'x-edge-key': rawKey },
    method: 'GET',
  }), res);

  assert.equal(res.body.clientScore, 40);
  assert.equal(new Date(res.body.scannedAt).toISOString(), '2026-06-07T00:00:00.000Z');
  assert.equal(res.body.coaching.diagnosis.scoreTone, 'warning');
});
