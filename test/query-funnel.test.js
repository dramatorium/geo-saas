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
  buildGscFunnelDemand,
  FUNNEL_STAGE_ORDER,
} from '../services/citation/queryFunnel.js';
import { refreshTenantTrackedQueries } from '../services/citation/queryGenerator.js';
import { connection, cacheConnection } from '../services/queue/connection.js';

beforeEach(() => prisma.__reset());

after(() => {
  connection.disconnect();
  cacheConnection.disconnect();
});

test('classifyQueryFunnel: Keşif aşaması (bilgi/çözüm arayışı)', () => {
  assert.equal(classifyQueryFunnel('orkide bakımı nasıl yapılır'), 'discovery');
  assert.equal(classifyQueryFunnel('kombi neden su kaçırır'), 'discovery');
  assert.equal(classifyQueryFunnel('llms.txt nedir'), 'discovery');
});

test('classifyQueryFunnel: Değerlendirme aşaması (sağlayıcı arama/alıcı niyeti)', () => {
  assert.equal(classifyQueryFunnel("Rize'de en iyi çiçekçi hangisi"), 'evaluation');
  assert.equal(classifyQueryFunnel('düğün organizasyonu için çiçekçi öner'), 'evaluation');
  assert.equal(classifyQueryFunnel('istanbul boya badana fiyatları'), 'evaluation');
  // Çıplak kategori araması = sağlayıcı arayışı (varsayılan)
  assert.equal(classifyQueryFunnel('rize çiçek siparişi'), 'evaluation');
});

test('classifyQueryFunnel: sağlayıcı-niyetli kalıp bilgi kalıbını yener ("hangi firma ... sorun")', () => {
  assert.equal(classifyQueryFunnel('tesisat sorunu için hangi firma güvenilir'), 'evaluation');
});

test('classifyQueryFunnel: marka adı/domain geçen sorgu Karar aşamasıdır', () => {
  const opts = { brandName: 'Karanfil Çiçekçilik', domain: 'karanfilcicek.com' };
  assert.equal(classifyQueryFunnel('karanfil çiçekçilik yorumları', opts), 'decision');
  assert.equal(classifyQueryFunnel('karanfilcicek iletişim', opts), 'decision');
  assert.equal(classifyQueryFunnel('en iyi çiçekçi öner', opts), 'evaluation'); // marka geçmiyor
});

test('heuristicFunnelMap boş/geçersizleri atlar ve normalize eder', () => {
  const map = heuristicFunnelMap(['  orkide   nasıl  sulanır ', '', null, 'en iyi çiçekçi']);
  assert.deepEqual(map, {
    'orkide nasıl sulanır': 'discovery',
    'en iyi çiçekçi': 'evaluation',
  });
});

test('parseFunnelLabels yalnız bilinen sorgu + geçerli aşama kabul eder (LLM uydurması elenir)', () => {
  const queries = ['en iyi çiçekçi', 'orkide bakımı nasıl'];
  const answer = `İşte sınıflandırma:
  {"en iyi çiçekçi": "evaluation", "orkide bakımı nasıl": "DISCOVERY", "uydurma sorgu": "decision", "en iyi çiçekçi 2": "yanlış-aşama"}`;
  const labels = parseFunnelLabels(answer, queries);
  assert.deepEqual(labels, {
    'en iyi çiçekçi': 'evaluation',
    'orkide bakımı nasıl': 'discovery', // büyük harf normalize edildi
  });
});

test('parseFunnelLabels eski taksonomiyi (problem/comparison/brand) alias ile kabul eder (geriye-dönük)', () => {
  const queries = ['en iyi çiçekçi', 'orkide bakımı nasıl', 'karanfil yorumları'];
  const answer = '{"en iyi çiçekçi": "comparison", "orkide bakımı nasıl": "problem", "karanfil yorumları": "brand"}';
  assert.deepEqual(parseFunnelLabels(answer, queries), {
    'en iyi çiçekçi': 'evaluation',
    'orkide bakımı nasıl': 'discovery',
    'karanfil yorumları': 'decision',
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
      // evaluation: 3 koşu %100 + 3 koşu %0 → ağırlıklı %50, 1 zayıf
      { query: 'en iyi çiçekçi', visibilityRate: 1, totalRuns: 3 },
      { query: 'çiçek bakımı nasıl', visibilityRate: 0, totalRuns: 3 },
    ],
    // Kalıcı etiket heuristiği EZER: "çiçek bakımı nasıl" normalde discovery,
    // LLM evaluation demiş → evaluation sayılır.
    funnelMap: { 'çiçek bakımı nasıl': 'evaluation' },
  });

  assert.deepEqual(breakdown.stages.map((s) => s.stage), FUNNEL_STAGE_ORDER);
  const byStage = Object.fromEntries(breakdown.stages.map((s) => [s.stage, s]));

  assert.equal(byStage.evaluation.queryCount, 3); // 2 ölçülen + 1 taranmamış (öner)
  assert.equal(byStage.evaluation.measuredCount, 2);
  assert.equal(byStage.evaluation.avgVisibility, 50); // (100*3 + 0*3) / 6
  assert.equal(byStage.evaluation.failingCount, 1);
  assert.equal(byStage.evaluation.tone, 'warning');

  assert.equal(byStage.discovery.queryCount, 0); // kalıcı etiket discovery'yi evaluation'a taşıdı
  assert.equal(byStage.discovery.avgVisibility, null);
  assert.equal(typeof byStage.discovery.advice, 'string'); // boş aşama → öneri var

  // Marka-nötr invaryant: karar (decision) boş + dürüst not
  assert.equal(byStage.decision.queryCount, 0);
  assert.match(breakdown.note, /marka-nötr/i);

  assert.equal(breakdown.stageByQuery['çiçek bakımı nasıl'], 'evaluation');
  assert.equal(breakdown.stageByQuery['taranmamış sorgu öner'], 'evaluation');
});

test('buildFunnelBreakdown: eski taksonomili kalıcı etiketi alias ile okur (geriye-dönük)', () => {
  const breakdown = buildFunnelBreakdown({
    trackedQueries: ['orkide bakımı nasıl'],
    queryStats: [{ query: 'orkide bakımı nasıl', visibilityRate: 1, totalRuns: 2 }],
    // Eski #4 taksonomisi: 'problem' → yeni 'discovery' olarak okunmalı (heuristiğe düşmeden).
    funnelMap: { 'orkide bakımı nasıl': 'problem' },
  });
  assert.equal(breakdown.stageByQuery['orkide bakımı nasıl'], 'discovery');
});

test('buildFunnelBreakdown: taranmamış sorgu score=null ile listelenir, ölçüme karışmaz', () => {
  const breakdown = buildFunnelBreakdown({
    trackedQueries: ['kombi arızası nasıl anlaşılır'],
    queryStats: [],
  });
  const discovery = breakdown.stages.find((s) => s.stage === 'discovery');
  assert.equal(discovery.queryCount, 1);
  assert.equal(discovery.measuredCount, 0);
  assert.equal(discovery.avgVisibility, null);
  assert.equal(discovery.tone, 'info');
  assert.equal(discovery.queries[0].score, null);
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
    'en iyi rize çiçekçi': 'evaluation',
    'orkide bakımı nasıl yapılır': 'discovery',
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

// ───────────── GSC gerçek arama talebi → marka talebi (#10) ─────────────

test('buildGscFunnelDemand: marka aramaları Karar (decision)\'a düşer + gerçek tık/gösterim toplanır', () => {
  // Marka adı kategoriyle çakışmamalı: classifyQueryFunnel substring eşler
  // ("rize çiçek" ⊂ "rize çiçekçi" → kategori yanlışlıkla markaya düşerdi).
  const searchPerformance = { queries: [
    { query: 'rize çiçekçi nasıl seçilir', clicks: 2, impressions: 100, position: 8 }, // discovery
    { query: 'en iyi rize çiçekçi', clicks: 5, impressions: 200, position: 4 },        // evaluation
    { query: 'Karanfil Çiçek sipariş', clicks: 30, impressions: 300, position: 1 },    // decision (marka)
    { query: 'karanfilcicek telefon', clicks: 10, impressions: 80, position: 1 },      // decision (domain)
  ] };
  const out = buildGscFunnelDemand(searchPerformance, { brandName: 'Karanfil Çiçek', domain: 'karanfilcicek.com' });

  assert.equal(out.totalQueries, 4);
  assert.equal(out.totalClicks, 47);
  assert.equal(out.totalImpressions, 680);
  const decision = out.stages.find((s) => s.stage === 'decision');
  assert.equal(decision.queryCount, 2); // iki marka/domain araması
  assert.equal(decision.clicks, 40);
  assert.equal(decision.impressions, 380);
  // brandDemand = Karar aşaması (tracked'da boş kalan sinyal, gerçek veriyle dolu)
  assert.ok(out.brandDemand);
  assert.equal(out.brandDemand.queryCount, 2);
  assert.equal(out.brandDemand.clicks, 40);
});

test('buildGscFunnelDemand: veri yoksa null', () => {
  assert.equal(buildGscFunnelDemand(null, {}), null);
  assert.equal(buildGscFunnelDemand({ queries: [] }, {}), null);
});

test('buildFunnelBreakdown: GSC verisiyle gscDemand dolu + not "Search Console"a işaret eder; veri yoksa "boştur"', () => {
  const base = { trackedQueries: ['en iyi rize çiçekçi'], brandName: 'Rize Çiçek', domain: 'rizecicek.com' };

  const withGsc = buildFunnelBreakdown({
    ...base,
    gscSearchPerformance: { queries: [{ query: 'Rize Çiçek sipariş', clicks: 30, impressions: 300, position: 1 }] },
  });
  assert.ok(withGsc.gscDemand);
  assert.ok(withGsc.gscDemand.brandDemand); // marka talebi gerçek veriyle dolu
  assert.match(withGsc.note, /Search Console gerçek aramalar/);

  const withoutGsc = buildFunnelBreakdown(base);
  assert.equal(withoutGsc.gscDemand, null);
  assert.match(withoutGsc.note, /normalde boştur/);
});
