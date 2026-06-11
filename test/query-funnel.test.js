/**
 * Sorgu hunisi sınıflaması (#4) — heuristik sınıflandırma + LLM etiket ayıklama
 * + aşama kırılımı + queryGenerator kalıcı etiket backfill'i.
 *
 * services/citation/queryFunnel.js (saf) + queryGenerator.refreshTenantTrackedQueries.
 * Marka-nötr invaryant korunur: tracked sorgularda brand aşaması normalde boş,
 * panel notu bunu dürüstçe açıklar.
 */

import { after, test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import {
  classifyQueryFunnel,
  heuristicFunnelMap,
  parseFunnelLabels,
  buildFunnelBreakdown,
  FUNNEL_STAGE_ORDER,
} from '../services/citation/queryFunnel.js';
import { refreshTenantTrackedQueries } from '../services/citation/queryGenerator.js';
import { connection, cacheConnection } from '../services/queue/connection.js';

beforeEach(() => prisma.__reset());

after(() => {
  connection.disconnect();
  cacheConnection.disconnect();
});

test('classifyQueryFunnel: problem aşaması (bilgi/çözüm arayışı)', () => {
  assert.equal(classifyQueryFunnel('orkide bakımı nasıl yapılır'), 'problem');
  assert.equal(classifyQueryFunnel('kombi neden su kaçırır'), 'problem');
  assert.equal(classifyQueryFunnel('llms.txt nedir'), 'problem');
});

test('classifyQueryFunnel: comparison aşaması (sağlayıcı arama/alıcı niyeti)', () => {
  assert.equal(classifyQueryFunnel("Rize'de en iyi çiçekçi hangisi"), 'comparison');
  assert.equal(classifyQueryFunnel('düğün organizasyonu için çiçekçi öner'), 'comparison');
  assert.equal(classifyQueryFunnel('istanbul boya badana fiyatları'), 'comparison');
  // Çıplak kategori araması = sağlayıcı arayışı (varsayılan)
  assert.equal(classifyQueryFunnel('rize çiçek siparişi'), 'comparison');
});

test('classifyQueryFunnel: sağlayıcı-niyetli kalıp bilgi kalıbını yener ("hangi firma ... sorun")', () => {
  assert.equal(classifyQueryFunnel('tesisat sorunu için hangi firma güvenilir'), 'comparison');
});

test('classifyQueryFunnel: marka adı/domain geçen sorgu brand aşamasıdır', () => {
  const opts = { brandName: 'Karanfil Çiçekçilik', domain: 'karanfilcicek.com' };
  assert.equal(classifyQueryFunnel('karanfil çiçekçilik yorumları', opts), 'brand');
  assert.equal(classifyQueryFunnel('karanfilcicek iletişim', opts), 'brand');
  assert.equal(classifyQueryFunnel('en iyi çiçekçi öner', opts), 'comparison'); // marka geçmiyor
});

test('heuristicFunnelMap boş/geçersizleri atlar ve normalize eder', () => {
  const map = heuristicFunnelMap(['  orkide   nasıl  sulanır ', '', null, 'en iyi çiçekçi']);
  assert.deepEqual(map, {
    'orkide nasıl sulanır': 'problem',
    'en iyi çiçekçi': 'comparison',
  });
});

test('parseFunnelLabels yalnız bilinen sorgu + geçerli aşama kabul eder (LLM uydurması elenir)', () => {
  const queries = ['en iyi çiçekçi', 'orkide bakımı nasıl'];
  const answer = `İşte sınıflandırma:
  {"en iyi çiçekçi": "comparison", "orkide bakımı nasıl": "PROBLEM", "uydurma sorgu": "brand", "en iyi çiçekçi 2": "yanlış-aşama"}`;
  const labels = parseFunnelLabels(answer, queries);
  assert.deepEqual(labels, {
    'en iyi çiçekçi': 'comparison',
    'orkide bakımı nasıl': 'problem', // büyük harf normalize edildi
  });
});

test('parseFunnelLabels bozuk JSON/boş cevapta boş döner ("boş > yanlış")', () => {
  assert.deepEqual(parseFunnelLabels('JSON yok', ['a sorgusu nasıl']), {});
  assert.deepEqual(parseFunnelLabels('{bozuk json', ['a sorgusu nasıl']), {});
  assert.deepEqual(parseFunnelLabels('[1,2]', ['a sorgusu nasıl']), {});
});

test('buildFunnelBreakdown: ağırlıklı aşama görünürlüğü + zayıf sayısı + kalıcı etiket önceliği', () => {
  const breakdown = buildFunnelBreakdown({
    trackedQueries: ['en iyi çiçekçi', 'çiçek bakımı nasıl', 'taranmamış sorgu öner'],
    queryStats: [
      // comparison: 3 koşu %100 + 3 koşu %0 → ağırlıklı %50, 1 zayıf
      { query: 'en iyi çiçekçi', visibilityRate: 1, totalRuns: 3 },
      { query: 'çiçek bakımı nasıl', visibilityRate: 0, totalRuns: 3 },
    ],
    // Kalıcı etiket heuristiği EZER: "çiçek bakımı nasıl" normalde problem,
    // LLM comparison demiş → comparison sayılır.
    funnelMap: { 'çiçek bakımı nasıl': 'comparison' },
  });

  assert.deepEqual(breakdown.stages.map((s) => s.stage), FUNNEL_STAGE_ORDER);
  const byStage = Object.fromEntries(breakdown.stages.map((s) => [s.stage, s]));

  assert.equal(byStage.comparison.queryCount, 3); // 2 ölçülen + 1 taranmamış (öner)
  assert.equal(byStage.comparison.measuredCount, 2);
  assert.equal(byStage.comparison.avgVisibility, 50); // (100*3 + 0*3) / 6
  assert.equal(byStage.comparison.failingCount, 1);
  assert.equal(byStage.comparison.tone, 'warning');

  assert.equal(byStage.problem.queryCount, 0); // kalıcı etiket problem'i comparison'a taşıdı
  assert.equal(byStage.problem.avgVisibility, null);
  assert.equal(typeof byStage.problem.advice, 'string'); // boş aşama → öneri var

  // Marka-nötr invaryant: brand boş + dürüst not
  assert.equal(byStage.brand.queryCount, 0);
  assert.match(breakdown.note, /marka-nötr/i);

  assert.equal(breakdown.stageByQuery['çiçek bakımı nasıl'], 'comparison');
  assert.equal(breakdown.stageByQuery['taranmamış sorgu öner'], 'comparison');
});

test('buildFunnelBreakdown: taranmamış sorgu score=null ile listelenir, ölçüme karışmaz', () => {
  const breakdown = buildFunnelBreakdown({
    trackedQueries: ['kombi arızası nasıl anlaşılır'],
    queryStats: [],
  });
  const problem = breakdown.stages.find((s) => s.stage === 'problem');
  assert.equal(problem.queryCount, 1);
  assert.equal(problem.measuredCount, 0);
  assert.equal(problem.avgVisibility, null);
  assert.equal(problem.tone, 'info');
  assert.equal(problem.queries[0].score, null);
});

test('refreshTenantTrackedQueries: mevcut sorgulu eski tenant\'a heuristik huni backfill\'i yazar', async () => {
  const tenant = await prisma.tenant.create({
    data: {
      name: 'Karanfil Çiçekçilik',
      url: 'https://karanfilcicek.com',
      businessType: 'florist',
      trackedQueries: ['en iyi rize çiçekçi', 'orkide bakımı nasıl yapılır'],
      queryFunnelMap: null,
      workspaceId: 'ws1',
    },
  });

  const queries = await refreshTenantTrackedQueries(tenant.id);
  assert.deepEqual(queries, ['en iyi rize çiçekçi', 'orkide bakımı nasıl yapılır']);

  const updated = await prisma.tenant.findUnique({ where: { id: tenant.id } });
  assert.deepEqual(updated.queryFunnelMap, {
    'en iyi rize çiçekçi': 'comparison',
    'orkide bakımı nasıl yapılır': 'problem',
  });
});

test('refreshTenantTrackedQueries: huni etiketi zaten varsa tenant\'a yazmaz (stabil)', async () => {
  const existingMap = { 'en iyi rize çiçekçi': 'comparison' };
  const tenant = await prisma.tenant.create({
    data: {
      name: 'Karanfil Çiçekçilik',
      url: 'https://karanfilcicek.com',
      businessType: 'florist',
      trackedQueries: ['en iyi rize çiçekçi'],
      queryFunnelMap: existingMap,
      workspaceId: 'ws1',
    },
  });

  await refreshTenantTrackedQueries(tenant.id);
  const updated = await prisma.tenant.findUnique({ where: { id: tenant.id } });
  assert.deepEqual(updated.queryFunnelMap, existingMap);
});
