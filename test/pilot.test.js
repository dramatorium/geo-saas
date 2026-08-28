/**
 * Pilot / Growth layer (#10).
 *   - buildPilotReport : before/after, first-7-day goals, success metrics, top-3 directive (pure).
 *   - renderPilotReportEmail : Turkish HTML/text rendering (pure).
 *   - assemblePilotReport / sendPilotWeeklyEmail : fake-Prisma wrapper (mailer log fallback).
 */

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { buildPilotReport, buildSeoSummary } from '../services/growth/pilotReport.js';
import { renderPilotReportEmail, assemblePilotReport, sendPilotWeeklyEmail } from '../services/growth/pilotEmail.js';

function runs(query, mentioned, n = 2) {
  return Array.from({ length: n }, () => ({ query, mentioned }));
}

const baselineMetric = {
  score: 10,
  scannedAt: new Date('2026-06-01T00:00:00Z'),
  selfMentions: { runs: [...runs('q1', false), ...runs('q2', true)] },
};
const currentMetric = {
  score: 40,
  scannedAt: new Date('2026-06-04T00:00:00Z'),
  selfMentions: { runs: [...runs('q1', true), ...runs('q2', true)] },
};

const coaching = {
  actions: [
    { title: 'Aksiyon 1', how: 'nasıl 1', why: 'neden 1', targetQueries: ['q1'], effort: 'medium' },
    { title: 'Aksiyon 2', how: 'nasıl 2', why: 'neden 2', targetQueries: [], effort: 'low' },
    { title: 'Aksiyon 3', how: 'nasıl 3', why: 'neden 3', targetQueries: [], effort: 'medium' },
    { title: 'Aksiyon 4', how: 'nasıl 4', why: 'neden 4', targetQueries: [], effort: 'high' },
  ],
};

const tenant = {
  name: 'Karanfil Çiçekçilik',
  businessType: 'Florist',
  createdAt: new Date('2026-06-01T00:00:00Z'),
  assets: [{ assetType: 'JSON_LD' }, { assetType: 'LLMS_TXT' }],
};

beforeEach(() => prisma.__reset());

// ───────────── buildPilotReport ─────────────

test('before/after computes baseline, current, and lift', () => {
  const r = buildPilotReport({ tenant, metricsAsc: [baselineMetric, currentMetric], coaching, avgCompetitorScore: 30, clientGap: 10 });
  assert.equal(r.beforeAfter.baseline.score, 10);
  assert.equal(r.beforeAfter.current.score, 40);
  assert.equal(r.beforeAfter.deltaScore, 30);
  assert.equal(r.successMetrics.visibility.lift, 30);
  assert.equal(r.successMetrics.competitorGap.current, 10);
});

test('before/after: motor seti değişince commonEngines ortak-motorda kıyaslar (sahte düşüş ≠ gerçek)', () => {
  const be = (byScore) => Object.fromEntries(
    Object.entries(byScore).map(([id, score]) => [id, { score, label: id, totalRuns: 9 }]),
  );
  const base = {
    score: 32, scannedAt: new Date('2026-06-12T00:00:00Z'),
    selfMentions: { runs: [...runs('q1', true)], byEngine: be({ gemini: 20, openai: 47, perplexity: 40, ai_overview: 20 }) },
  };
  const now = {
    score: 20, scannedAt: new Date('2026-06-17T00:00:00Z'),
    selfMentions: { runs: [...runs('q1', true)], byEngine: be({ grok: 0, claude: 0, gemini: 20, perplexity: 40, ai_overview: 40 }) },
  };
  const r = buildPilotReport({ tenant, metricsAsc: [base, now], coaching });
  assert.equal(r.beforeAfter.deltaScore, -12); // havuz: yanıltıcı düşüş korunur (şeffaflık)
  const ce = r.beforeAfter.commonEngines;
  assert.equal(ce.engineSetChanged, true);
  assert.equal(ce.comparable, true);
  assert.ok(ce.deltaScore > 0, 'ortak motorlarda gerçek yön ARTIŞ olmalı (havuz % yanılttı)');
  assert.deepEqual(ce.dropped.map((d) => d.id), ['openai']); // kota nedeniyle düştü
});

test('query wins: a query that crossed from minority to majority is counted', () => {
  const r = buildPilotReport({ tenant, metricsAsc: [baselineMetric, currentMetric], coaching });
  assert.equal(r.successMetrics.queryWins.count, 1);
  assert.equal(r.successMetrics.queryWins.queries[0].query, 'q1');
});

test('⚠️⚠️ tabanda HİÇ ÖLÇÜLMEMİŞ sorgu "kazanılan sorgu" sayılmıyor', () => {
  /* ⚠️⚠️ ÖLÇÜLDÜ (uçtan uca): `before.get(query) ?? 0` yüzünden taban taramasında
     HİÇ SORULMAMIŞ bir sorgu, tabanı 0 varsayılarak kazanım sayılıyordu. İki
     sorgu HİÇ DEĞİŞMEZKEN (0/2) üçüncüsü sonradan eklenince rapor
     "AI görünürlük %0 -> %40, +40 puan, Kazanılan sorgu 1" diyordu.
     ⚠️ Bu sayı giriş gerektirmeyen public rapora (`/r/:token`) ve haftalık
        e-postaya "AI sizi öneriyor" başlığıyla gidiyor.
     ⚠️ Kardeş modül `boostVerifier.computeQueryImpact` aynı durumu zaten
        reddediyordu; aynı üründe iki kural vardı. */
  const taban = {
    score: 0, scannedAt: new Date('2026-06-01T00:00:00Z'),
    selfMentions: { runs: [...runs('q1', false), ...runs('q2', false)] },
  };
  const guncel = {
    score: 40, scannedAt: new Date('2026-06-08T00:00:00Z'),
    selfMentions: { runs: [...runs('q1', false), ...runs('q2', false), ...runs('q3', true)] },
  };
  const r = buildPilotReport({ tenant, metricsAsc: [taban, guncel], coaching });
  assert.equal(r.successMetrics.queryWins.count, 0, 'ölçülmemiş taban kazanım sayılıyor');
  assert.equal(r.successMetrics.newlyTracked.count, 1, 'yeni sorgu tamamen yutuldu');
  assert.equal(r.successMetrics.newlyTracked.queries[0].query, 'q3');
  assert.equal(r.successMetrics.newlyTracked.queries[0].baselineRate, null);
});

test('⚠️⚠️ sorgu seti değişince taban → güncel farkı KIYASLANAMAZ (lift null)', () => {
  const taban = {
    score: 0, scannedAt: new Date('2026-06-01T00:00:00Z'),
    selfMentions: { runs: [...runs('q1', false), ...runs('q2', false)] },
  };
  const guncel = {
    score: 40, scannedAt: new Date('2026-06-08T00:00:00Z'),
    selfMentions: { runs: [...runs('q1', false), ...runs('q2', false), ...runs('q3', true)] },
  };
  const r = buildPilotReport({ tenant, metricsAsc: [taban, guncel], coaching });
  assert.equal(r.successMetrics.visibility.lift, null, '"+40 puan" farkı hâlâ kuruluyor');
  assert.equal(r.successMetrics.visibility.comparable, false);
  assert.equal(r.successMetrics.visibility.incomparableReason, 'query_set_changed');
  assert.equal(r.beforeAfter.deltaScore, null);
  assert.equal(r.beforeAfter.querySet.changed, true);
  // Hedef metni "ikinci tarama bekleniyor" DEMEMELİ: ikinci tarama var.
  const hedef = r.firstWeekGoals.find((g) => g.key === 'visibility_up');
  assert.match(hedef.detail, /kıyaslanamaz/);
  assert.ok(!/İkinci tarama bekleniyor/.test(hedef.detail));

  // E-postada da fark yerine sebep yazıyor.
  const email = renderPilotReportEmail(r, { appUrl: 'https://x', tenantId: 't' });
  assert.match(email.html, /kıyaslanamaz: sorgu seti değişti/);
  assert.ok(!/\+40 puan/.test(email.html), 'E-posta hâlâ kıyaslanamaz farkı basıyor.');
  assert.match(email.text, /İlk ölçüm \(taban yok, kazanım sayılmadı\): 1 sorgu/);
});

test('sorgu seti AYNIyken lift HÂLÂ hesaplanıyor (aşırı düzeltme yok)', () => {
  const r = buildPilotReport({ tenant, metricsAsc: [baselineMetric, currentMetric], coaching });
  assert.equal(r.successMetrics.visibility.lift, 30);
  assert.equal(r.successMetrics.visibility.comparable, true);
  assert.equal(r.successMetrics.newlyTracked.count, 0);
});

test('query losses: a query still below the win threshold is reported', () => {
  const currentWithLoss = {
    score: 30,
    scannedAt: new Date('2026-06-04T00:00:00Z'),
    selfMentions: { runs: [...runs('q1', true), ...runs('q2', false)] }, // q2 hâlâ kayıp
  };
  const r = buildPilotReport({ tenant, metricsAsc: [baselineMetric, currentWithLoss], coaching });
  assert.equal(r.successMetrics.queryLosses.count, 1);
  assert.equal(r.successMetrics.queryLosses.queries[0].query, 'q2');
  assert.equal(r.successMetrics.queryLosses.queries[0].currentRate, 0);
  // q1 eşiği geçti → kayıp listesinde olmamalı
  assert.ok(!r.successMetrics.queryLosses.queries.some((q) => q.query === 'q1'));
});

test('first-7-day goals reflect scans, assets, and completed actions', () => {
  const r = buildPilotReport({
    tenant, metricsAsc: [baselineMetric, currentMetric], coaching, completedActionCount: 3,
  });
  const byKey = Object.fromEntries(r.firstWeekGoals.map((g) => [g.key, g.status]));
  assert.equal(byKey.first_scan, 'done');
  assert.equal(byKey.injector_live, 'done'); // JSON_LD + LLMS_TXT present
  assert.equal(byKey.content_actions, 'done'); // 3/3
  assert.equal(byKey.second_scan, 'done'); // 2 scans
  assert.equal(byKey.visibility_up, 'done'); // lift > 0
  assert.equal(r.goalProgress.done, 5);
});

test('goals degrade correctly with a single scan and no actions', () => {
  const r = buildPilotReport({ tenant: { ...tenant, assets: [] }, metricsAsc: [baselineMetric], coaching, completedActionCount: 0 });
  const byKey = Object.fromEntries(r.firstWeekGoals.map((g) => [g.key, g.status]));
  assert.equal(byKey.first_scan, 'done');
  assert.equal(byKey.injector_live, 'todo');
  assert.equal(byKey.content_actions, 'todo');
  assert.equal(byKey.second_scan, 'todo');
  assert.equal(byKey.visibility_up, 'todo'); // no second scan yet
  assert.equal(r.successMetrics.queryWins.count, 0); // no comparison possible
});

test('directive surfaces exactly the top 3 not-done coaching actions', () => {
  const r = buildPilotReport({ tenant, metricsAsc: [currentMetric], coaching });
  assert.equal(r.directive.actions.length, 3);
  assert.deepEqual(r.directive.actions.map((a) => a.title), ['Aksiyon 1', 'Aksiyon 2', 'Aksiyon 3']);
  assert.match(r.directive.title, /tekrar tara/);
  assert.ok(r.directive.reScan.cta);
});

test('pilot dayNumber is at least 1', () => {
  const r = buildPilotReport({ tenant, metricsAsc: [currentMetric], coaching, now: new Date('2026-06-04T00:00:00Z') });
  assert.ok(r.pilot.dayNumber >= 1);
});

// ───────────── renderPilotReportEmail ─────────────

test('email renders Turkish subject + HTML with the directive and goals', () => {
  const report = buildPilotReport({ tenant, metricsAsc: [baselineMetric, currentMetric], coaching, avgCompetitorScore: 30, clientGap: 10 });
  const email = renderPilotReportEmail(report, { appUrl: 'https://www.okamihub.com', tenantId: 'tp1' });
  assert.match(email.subject, /Pilot Rapor/);
  assert.match(email.subject, /Karanfil/);
  assert.match(email.html, /Şu 3 içeriği ekle/);
  assert.match(email.html, /İlk 7 gün hedefleri/);
  assert.match(email.html, /Aksiyon 1/);
  assert.match(email.html, /www\.okamihub\.com\/tenant\/tp1/);
  assert.ok(email.text.includes('BAŞARI METRİKLERİ'));
});

test('email (C3): sharedUrl verilince müşteriyle paylaşılabilir link basar; yoksa basmaz', () => {
  const report = buildPilotReport({ tenant, metricsAsc: [baselineMetric, currentMetric], coaching });
  const withLink = renderPilotReportEmail(report, { appUrl: 'https://x', tenantId: 't', sharedUrl: 'https://www.okamihub.com/r/abc123' });
  assert.match(withLink.html, /Müşteriyle paylaşılabilir rapor/);
  assert.match(withLink.html, /r\/abc123/);
  const noLink = renderPilotReportEmail(report, { appUrl: 'https://x', tenantId: 't' });
  assert.equal(/Müşteriyle paylaşılabilir rapor/.test(noLink.html), false);
});

// ───────────── SEO paketi raporda (#11) ─────────────

test('buildSeoSummary: SERP trendi ORTAK SORGULARDA (pozisyon düşünce ▲ iyileşti) + crawl sayıları', () => {
  const seo = buildSeoSummary({
    // history desc: latest=[0], previous=[1]. Ortak sorgular q1+q2: 8→5 ve 6→3 → 3 sıra iyileşme.
    serpRankHistory: [
      {
        avgPosition: 4, rankedCount: 2, totalQueries: 2, checkedAt: new Date('2026-06-08'),
        results: [{ query: 'q1', position: 5 }, { query: 'q2', position: 3 }],
      },
      {
        avgPosition: 7, rankedCount: 2, totalQueries: 2, checkedAt: new Date('2026-06-01'),
        results: [{ query: 'q1', position: 8 }, { query: 'q2', position: 6 }],
      },
    ],
    technicalCrawl: { brokenCount: 2, redirectCount: 1, duplicateCount: 0, results: { pagesCrawled: 12 }, checkedAt: new Date('2026-06-08') },
  });
  assert.equal(seo.available, true);
  assert.equal(seo.serpRank.avgPosition, 4);
  assert.equal(seo.serpRank.trend, 'up');
  assert.equal(seo.serpRank.delta, 3);
  assert.equal(seo.serpRank.comparison.basis, 'common_queries');
  assert.equal(seo.serpRank.comparison.queries, 2);
  assert.equal(seo.technicalCrawl.brokenCount, 2);
  assert.equal(seo.technicalCrawl.pagesCrawled, 12);
});

test('⚠️⚠️ buildSeoSummary: SIRALAMAYI KAYBETMEK "iyileşme" olarak yazılmıyor', () => {
  /* ⚠️⚠️ ÖLÇÜLDÜ: ortalama pozisyon YALNIZ sıralanan sorgular üzerinden
     alınıyordu; bir sorgu ilk sayfadan düşünce paydadan da çıkıyor ve kalanların
     ortalaması kendiliğinden "iyileşiyordu".
       hafta1 [3, 9] -> ort 6.0 (2/2)
       hafta2  9. sıradaki sorgu DÜŞTÜ -> [3] -> ort 3.0 (1/2)
       çıktı:  trend 'up', delta 3 ve public rapor "3 sıra iyileşti".
     Müşteri sıralama KAYBEDERKEN kutlama mesajı alıyordu. */
  const seo = buildSeoSummary({
    serpRankHistory: [
      {
        avgPosition: 3, rankedCount: 1, totalQueries: 2, checkedAt: new Date('2026-06-08'),
        results: [{ query: 'q1', position: 3 }, { query: 'q2', position: null }],
      },
      {
        avgPosition: 6, rankedCount: 2, totalQueries: 2, checkedAt: new Date('2026-06-01'),
        results: [{ query: 'q1', position: 3 }, { query: 'q2', position: 9 }],
      },
    ],
  });
  assert.notEqual(seo.serpRank.trend, 'up', 'sıralama kaybı hâlâ "iyileşme" yazılıyor');
  assert.equal(seo.serpRank.delta, 0, 'ortak sorguda pozisyon değişmedi');
  assert.equal(seo.serpRank.comparison.droppedCount, 1, 'düşen sorgu sayısı gizleniyor');
});

test('⚠️ buildSeoSummary: kesişim kurulamıyorsa (eski kayıt + payda farklı) trend "incomparable"', () => {
  /* `results` taşımayan eski `SerpRankCheck` satırlarında ortak sorgu kesişimi
     kurulamıyor; orada tek dürüst kural "payda aynıysa kıyasla, değilse kıyaslama".
     4/8 ile 3/8 farklı payda: eski kod bunu "3 sıra iyileşti" diye yazıyordu. */
  const seo = buildSeoSummary({
    serpRankHistory: [
      { avgPosition: 5, rankedCount: 4, totalQueries: 8, checkedAt: new Date('2026-06-08') },
      { avgPosition: 8, rankedCount: 3, totalQueries: 8, checkedAt: new Date('2026-06-01') },
    ],
  });
  assert.equal(seo.serpRank.trend, 'incomparable');
  assert.equal(seo.serpRank.delta, null);

  // Payda AYNIysa eski kayıtlarda da kıyas kurulmaya devam ediyor (aşırı düzeltme yok).
  const ayniPayda = buildSeoSummary({
    serpRankHistory: [
      { avgPosition: 5, rankedCount: 4, totalQueries: 8, checkedAt: new Date('2026-06-08') },
      { avgPosition: 8, rankedCount: 4, totalQueries: 8, checkedAt: new Date('2026-06-01') },
    ],
  });
  assert.equal(ayniPayda.serpRank.trend, 'up');
  assert.equal(ayniPayda.serpRank.delta, 3);
  assert.equal(ayniPayda.serpRank.comparison.basis, 'same_denominator');
});

test('buildSeoSummary: tek ölçüm → trend "new"; hiç veri → null', () => {
  const one = buildSeoSummary({ serpRankHistory: [{ avgPosition: 6, rankedCount: 2, totalQueries: 5, checkedAt: new Date() }] });
  assert.equal(one.serpRank.trend, 'new');
  assert.equal(one.technicalCrawl, null);
  assert.equal(buildSeoSummary({}), null);
  assert.equal(buildSeoSummary({ serpRankHistory: [], technicalCrawl: null }), null);
});

test('buildPilotReport + e-posta: SEO verisi varsa rapora ve e-postaya girer; yoksa bölüm çıkmaz', () => {
  const withSeo = buildPilotReport({
    tenant, metricsAsc: [baselineMetric, currentMetric], coaching,
    serpRankHistory: [{ avgPosition: 4, rankedCount: 5, totalQueries: 8, checkedAt: new Date() }],
    technicalCrawl: { brokenCount: 3, redirectCount: 0, duplicateCount: 1, results: { pagesCrawled: 10 }, checkedAt: new Date() },
  });
  assert.ok(withSeo.seo?.available);
  const emailWith = renderPilotReportEmail(withSeo, { appUrl: 'https://x', tenantId: 't' });
  assert.match(emailWith.html, /SEO sağlığı/);
  assert.match(emailWith.html, /SERP sıralaması/);
  assert.match(emailWith.html, /kırık link/);
  assert.ok(emailWith.text.includes('SEO SAĞLIĞI'));

  const withoutSeo = buildPilotReport({ tenant, metricsAsc: [baselineMetric, currentMetric], coaching });
  assert.equal(withoutSeo.seo, null);
  const emailWithout = renderPilotReportEmail(withoutSeo, { appUrl: 'https://x', tenantId: 't' });
  assert.equal(/SEO sağlığı/.test(emailWithout.html), false); // bölüm çıkmaz
});

// ───────────── wrapper against fake Prisma ─────────────

test('assemblePilotReport returns null for a missing tenant', async () => {
  assert.equal(await assemblePilotReport('ghost'), null);
});

test('⚠️⚠️ assemblePilotReport: HİÇ RAKİP YOKKEN ortalama 0 değil null (e-postada "rakip ort. %0" yok)', async () => {
  /* ⚠️⚠️ ÖLÇÜLDÜ (Competitor tablosunda TEK SATIR YOKKEN):
       successMetrics.competitorGap = { current: 66, avgCompetitor: 0 }
       e-posta:      "- Rakip farkı: %66 (rakip ort. %0)"
       public rapor: "Rakip farkı %66 · rakip ort. %0"
     Boş kümenin ortalaması sıfır değil, TANIMSIZDIR. Bu, yeni kaydolan her
     hesabın varsayılan durumu ve sayı müşterinin MÜŞTERİSİNE gidiyor.
     ⚠️ Nöbetçi `assemblePilotReport` üzerinden koşuyor: saf `buildPilotReport`
        çağıranın verdiği sayıyı taşıyor, yalanın kaynağı ORTALAMANIN
        HESAPLANDIĞI yer (`pilotEmail`). Mutasyonla ölçüldü: yalnız saf
        fonksiyonu tutan bir test bu düzeltmeyi geri almayı yakalamıyordu. */
  prisma.__seed('tenant', [{ id: 'tr', name: 'Rakipsiz', workspaceId: 'wsr', businessType: 'Florist', createdAt: new Date('2026-06-01T00:00:00Z') }]);
  prisma.__seed('citationMetric', [{
    id: 'mr', tenantId: 'tr', score: 66, scannedAt: new Date('2026-06-04T00:00:00Z'),
    selfMentions: { runs: runs('q1', true) }, competitorMentions: {},
  }]);

  const { report } = await assemblePilotReport('tr');
  assert.equal(report.successMetrics.competitorGap.avgCompetitor, null, 'rakipsiz kiracıda ortalama 0 yazılıyor');
  assert.equal(report.successMetrics.competitorGap.current, null, 'ölçülmemiş rakibe karşı fark ilan ediliyor');

  const email = renderPilotReportEmail(report, { appUrl: 'https://x', tenantId: 'tr' });
  assert.ok(!/rakip ort\. %0/.test(email.text), `E-posta "rakip ort. %0" diyor:\n${email.text}`);
  assert.ok(!/rakip ort\. %0/.test(email.html));
  assert.match(email.text, /Rakip farkı: — \(rakip ort\. —\)/);
});

test('⚠️ ölçülmüş rakip HÂLÂ ortalamaya giriyor (aşırı düzeltme yok)', async () => {
  prisma.__seed('tenant', [{ id: 'tr2', name: 'Rakipli', workspaceId: 'wsr', businessType: 'Florist', createdAt: new Date('2026-06-01T00:00:00Z') }]);
  prisma.__seed('citationMetric', [{
    id: 'mr2', tenantId: 'tr2', score: 66, scannedAt: new Date('2026-06-04T00:00:00Z'),
    selfMentions: { runs: runs('q1', true) }, competitorMentions: {},
  }]);
  prisma.__seed('competitor', [
    { id: 'cr1', tenantId: 'tr2', name: 'A', url: 'https://a.test', status: 'SCANNED', baselineScore: 40 },
    { id: 'cr2', tenantId: 'tr2', name: 'B', url: 'https://b.test', status: 'SCANNED', baselineScore: 0 },
  ]);

  const { report } = await assemblePilotReport('tr2');
  assert.equal(report.successMetrics.competitorGap.avgCompetitor, 20, 'gerçek rakip ortalaması kayboldu');
  assert.equal(report.successMetrics.competitorGap.current, 46);
});

test('sendPilotWeeklyEmail builds the report and targets workspace users', async () => {
  prisma.__seed('workspace', [{ id: 'wsp', name: 'W', plan: 'FREE' }]);
  prisma.__seed('tenant', [{ id: 'tp', name: 'Karanfil', workspaceId: 'wsp', businessType: 'Florist', createdAt: new Date('2026-06-01T00:00:00Z') }]);
  prisma.__seed('citationMetric', [
    { id: 'm1', tenantId: 'tp', score: 10, scannedAt: new Date('2026-06-01T00:00:00Z'), selfMentions: { runs: runs('q1', false) }, competitorMentions: {} },
    { id: 'm2', tenantId: 'tp', score: 40, scannedAt: new Date('2026-06-04T00:00:00Z'), selfMentions: { runs: runs('q1', true) }, competitorMentions: {} },
  ]);
  prisma.__seed('user', [{ id: 'u1', email: 'owner@pilot.co', workspaceId: 'wsp', password: 'x', role: 'CLIENT' }]);

  const result = await sendPilotWeeklyEmail('tp');
  // No SMTP in tests -> mailer log fallback (delivered:false), but recipients are found
  // and the report is built without throwing.
  assert.equal(result.recipients, 1);
  assert.equal(result.sent, 0);
  assert.equal(result.skipped, undefined);
  assert.equal(result.report.beforeAfter.deltaScore, 30);
});
