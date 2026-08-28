import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCaseStudyData, renderCaseStudyHtml, createCaseStudyShare, renderLiftBadgeSvg } from '../../services/growth/caseStudy.js';

const tenant = { id: 't1', name: 'Acme Çiçek', businessType: 'çiçekçi', city: 'İstanbul' };
const verifiedRun = {
  status: 'VERIFIED',
  deployedAt: new Date('2026-06-01T00:00:00Z'),
  verifiedAt: new Date('2026-06-08T00:00:00Z'),
  targetQueries: ['en iyi çiçekçi', 'online çiçek'],
  impact: {
    verdict: 'improved',
    queries: [
      { query: 'a', before: 0.2, after: 0.6, delta: 0.4, measured: true },
      { query: 'b', before: 0.0, after: 0.4, delta: 0.4, measured: true },
    ],
    aggregate: { before: { visible: 2, total: 24 }, after: { visible: 18, total: 24 }, significant: true },
  },
};

test('buildCaseStudyData: VERIFIED boost → vaka verisi (önce/sonra + headline)', () => {
  const d = buildCaseStudyData(tenant, verifiedRun);
  assert.equal(d.kind, 'case-study');
  assert.equal(d.brand, 'Acme Çiçek');
  assert.equal(d.beforePct, 10);   // (0.2+0)/2
  assert.equal(d.afterPct, 50);    // (0.6+0.4)/2
  assert.equal(d.deltaPct, 40);
  assert.equal(d.days, 7);
  assert.equal(d.significant, true);
  assert.match(d.headline, /Acme Çiçek/);
  assert.match(d.headline, /%10 → %50/);
  assert.ok(d.queries.includes('en iyi çiçekçi'));
});

test('buildCaseStudyData: VERIFIED değilse null (uydurma vaka yok)', () => {
  assert.equal(buildCaseStudyData(tenant, { ...verifiedRun, status: 'DEPLOYED' }), null);
  assert.equal(buildCaseStudyData(tenant, { status: 'VERIFIED', impact: null }), null);
});

test('⚠️⚠️ NEGATİF delta vaka üretmiyor (başlık "VERIFIED + improved" diyordu, kod demiyordu)', () => {
  /* ⚠️⚠️ ÖLÇÜLDÜ: dosya başlığı "yalnız VERIFIED + improved" diyor ama kodda
     `improved` kontrolü yoktu; `summarizeBoostResult` yalnız status'e bakıyor.
     `renderCaseStudyHtml` işareti SABİT `+` bastığı için negatif delta public
     sayfada "+-14 puan" çıkıyordu. */
  const gerileyen = {
    ...verifiedRun,
    impact: {
      ...verifiedRun.impact,
      queries: [
        { query: 'a', before: 0.6, after: 0.4, delta: -0.2, measured: true },
        { query: 'b', before: 0.5, after: 0.4, delta: -0.1, measured: true },
      ],
    },
  };
  assert.equal(buildCaseStudyData(tenant, gerileyen), null, 'gerileyen boost vaka çalışmasına dönüyor');
});

test('⚠️ ölçüm kapsamı değişmiş/ölçülememiş boost vaka üretmiyor', () => {
  const kapsamDegisti = { ...verifiedRun, impact: { ...verifiedRun.impact, engineCoverage: { comparable: true, engineSetChanged: true } } };
  assert.equal(buildCaseStudyData(tenant, kapsamDegisti), null);
  const kapsamBilinmiyor = { ...verifiedRun, impact: { ...verifiedRun.impact, coverageUnknown: true } };
  assert.equal(buildCaseStudyData(tenant, kapsamBilinmiyor), null);
});

test('⚠️ render işareti TÜRETİLİYOR: donmuş negatif snapshot "+-14" basmıyor', () => {
  /* `buildCaseStudyData` artık negatif deltayı engelliyor ama `SharedReport`
     120 gün canlı: düzeltmeden önce donmuş snapshot'lar hâlâ render ediliyor. */
  const html = renderCaseStudyHtml({
    brand: 'Acme', headline: 'Acme', beforePct: 40, afterPct: 26, deltaPct: -14, measuredQueries: 2,
  }, {});
  assert.ok(!/\+-14/.test(html), 'Sabit "+" işareti hâlâ şablonda.');
  assert.match(html, /-14 puan/);
});

test('renderCaseStudyHtml: marka + önce/sonra + anlamlılık içerir', () => {
  const html = renderCaseStudyHtml(buildCaseStudyData(tenant, verifiedRun), { appUrl: 'https://www.okamihub.com' });
  assert.match(html, /Acme Çiçek/);
  assert.match(html, /%10/);
  assert.match(html, /%50/);
  assert.match(html, /anlamlı/);            // significant=true
  assert.match(html, /vaka çalışması/i);
});

test('renderLiftBadgeSvg: geçerli SVG + önce/sonra + marka içerir', () => {
  const svg = renderLiftBadgeSvg(buildCaseStudyData(tenant, verifiedRun));
  assert.match(svg, /^<svg[\s\S]+<\/svg>$/);
  assert.match(svg, /%10/);
  assert.match(svg, /%50/);
  assert.match(svg, /DOĞRULANDI/);
  assert.match(svg, /image\/svg|xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
});

test('createCaseStudyShare: VERIFIED boost → token; yoksa error (enjekte prisma)', async () => {
  let saved = null;
  const ok = {
    tenant: { findUnique: async () => tenant },
    boostRun: { findFirst: async () => verifiedRun },
    sharedReport: { create: async ({ data }) => { saved = data; return data; } },
  };
  const r = await createCaseStudyShare('t1', { prismaClient: ok });
  assert.ok(r.token);
  assert.equal(saved.data.kind, 'case-study');   // snapshot SharedReport.data'ya yazıldı
  assert.equal(saved.tenantId, 't1');

  const noBoost = {
    tenant: { findUnique: async () => tenant },
    boostRun: { findFirst: async () => null },
    sharedReport: { create: async () => { throw new Error('olmamalı'); } },
  };
  assert.deepEqual(await createCaseStudyShare('t1', { prismaClient: noBoost }), { error: 'no_verified_boost' });
});
