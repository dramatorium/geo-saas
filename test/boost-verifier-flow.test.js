/**
 * Boost doğrulama akışı (fake DB): GENERATED → DEPLOYED → VERIFIED.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { verifyBoostDeployment, measureBoostImpact } from '../services/boost/boostVerifier.js';

const Q = 'en iyi rize çiçekçi';
const ORG_JSONLD = `<script type="application/ld+json">{"@type":"Organization","name":"Rize Çiçek","url":"https://rizecicek.com"}</script>`;

function runs(query, visibleCount, total) {
  return Array.from({ length: total }, (_, i) => ({ query, visible: i < visibleCount, mentioned: false, cited: false }));
}

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('tenant', [{ id: 't1', name: 'Rize Çiçek', url: 'https://rizecicek.com', workspaceId: 'w1' }]);
});

test('verifyBoostDeployment: JSON-LD + llms.txt canlıda → DEPLOYED + baseline yakalanır', async () => {
  prisma.__seed('citationMetric', [{
    id: 'm0', tenantId: 't1', score: 33, scannedAt: new Date(),
    competitorMentions: {}, selfMentions: { runs: runs(Q, 1, 3) }, // baseline %33
  }]);
  prisma.__seed('boostRun', [{
    id: 'b1', tenantId: 't1', status: 'GENERATED', source: 'ASSET_GENERATION',
    targetQueries: [Q], focusTopics: [], beforeAssets: [],
    afterAssets: [{ assetType: 'JSON_LD', content: ORG_JSONLD }, { assetType: 'LLMS_TXT', content: '# Rize Çiçek' }],
  }]);

  const out = await verifyBoostDeployment('b1', {
    fetchSite: async () => ({ html: `<html>${ORG_JSONLD}</html>`, llmsBody: '# Rize Çiçek', llmsStatus: 200 }),
  });
  assert.equal(out.status, 'DEPLOYED');

  const run = await prisma.boostRun.findUnique({ where: { id: 'b1' } });
  assert.equal(run.status, 'DEPLOYED');
  assert.ok(run.deployedAt);
  assert.equal(run.deployment.jsonLd.found, true);
  assert.equal(run.deployment.llmsTxt.found, true);
  assert.equal(run.baselineQueries[Q].rate, 1 / 3);
});

test('verifyBoostDeployment: canlıda JSON-LD yok → FAILED + sebep', async () => {
  prisma.__seed('boostRun', [{
    id: 'b2', tenantId: 't1', status: 'GENERATED', source: 'ASSET_GENERATION',
    targetQueries: [Q], focusTopics: [], beforeAssets: [],
    afterAssets: [{ assetType: 'JSON_LD', content: ORG_JSONLD }, { assetType: 'LLMS_TXT', content: '# Rize Çiçek' }],
  }]);
  const out = await verifyBoostDeployment('b2', {
    fetchSite: async () => ({ html: '<html><body>injector kurulu degil</body></html>', llmsBody: '', llmsStatus: 404 }),
  });
  assert.equal(out.status, 'FAILED');
  const run = await prisma.boostRun.findUnique({ where: { id: 'b2' } });
  assert.match(run.verifyNote, /Injector canlıda görünmüyor/); // JSON-LD + llms ikisi de yok
});

test('verifyBoostDeployment: SEO eklentisi JSON-LD\'yi bastırsa da /llms.txt güncelse DEPLOYED (compat)', async () => {
  prisma.__seed('boostRun', [{
    id: 'b-compat', tenantId: 't1', status: 'GENERATED', source: 'ASSET_GENERATION',
    targetQueries: [Q], focusTopics: [], beforeAssets: [],
    afterAssets: [{ assetType: 'JSON_LD', content: ORG_JSONLD }, { assetType: 'LLMS_TXT', content: '# Rize Çiçek' }],
  }]);
  // Rank Math senaryosu: canlıda tenant'a referans veren JSON-LD VAR ama bizim ham
  // bloğumuzla birebir eşleşmiyor (eklenti bastırıp birleştirmiş). /llms.txt güncel.
  const compatJsonLd = '<script type="application/ld+json">{"@type":"LocalBusiness","name":"Rize Çiçek","url":"https://rizecicek.com","address":"Rize"}</script>';
  const out = await verifyBoostDeployment('b-compat', {
    fetchSite: async () => ({ html: `<html>${compatJsonLd}</html>`, llmsBody: '# Rize Çiçek', llmsStatus: 200 }),
  });
  assert.equal(out.status, 'DEPLOYED');
  assert.equal(out.deployment.jsonLd.found, true);
  assert.equal(out.deployment.jsonLd.contentMatch, false); // tam eşleşme yok
  assert.equal(out.deployment.llmsTxt.contentMatch, true);
  const run = await prisma.boostRun.findUnique({ where: { id: 'b-compat' } });
  assert.equal(run.status, 'DEPLOYED');
  assert.ok(run.deployedAt);
  assert.match(run.verifyNote, /birleşik/); // compat notu
});

test('verifyBoostDeployment: eski JSON-LD ve llms.txt yeni Boostu DEPLOYED yapmaz', async () => {
  prisma.__seed('boostRun', [{
    id: 'b-stale', tenantId: 't1', status: 'GENERATED', source: 'ASSET_GENERATION',
    targetQueries: [Q], focusTopics: [], beforeAssets: [],
    afterAssets: [{ assetType: 'JSON_LD', content: ORG_JSONLD }, { assetType: 'LLMS_TXT', content: '# Yeni Rize Çiçek' }],
  }]);
  const staleJsonLd = '<script type="application/ld+json">{"@type":"Organization","name":"Rize Çiçek","url":"https://rizecicek.com","description":"eski"}</script>';
  const out = await verifyBoostDeployment('b-stale', {
    fetchSite: async () => ({ html: `<html>${staleJsonLd}</html>`, llmsBody: '# Eski Rize Çiçek', llmsStatus: 200 }),
  });

  assert.equal(out.status, 'FAILED');
  assert.equal(out.deployment.jsonLd.found, true);
  assert.equal(out.deployment.jsonLd.contentMatch, false);
  assert.equal(out.deployment.llmsTxt.found, true);
  assert.equal(out.deployment.llmsTxt.contentMatch, false);
  const run = await prisma.boostRun.findUnique({ where: { id: 'b-stale' } });
  assert.match(run.verifyNote, /güncel içerikle eşleşmiyor/);
});

test('measureBoostImpact: 7g sonrası görünürlük arttı → VERIFIED', async () => {
  const deployedAt = new Date(Date.now() - 8 * 86_400_000); // 8 gün önce
  prisma.__seed('boostRun', [{
    id: 'b3', tenantId: 't1', status: 'DEPLOYED', source: 'ASSET_GENERATION',
    targetQueries: [Q], focusTopics: [], beforeAssets: [], afterAssets: [],
    deployedAt, baselineQueries: { [Q]: { query: Q, visible: 1, total: 3, rate: 1 / 3 } },
  }]);
  // deploy'dan ≥7g SONRA alınan haftalık metrik: %100 görünürlük
  prisma.__seed('citationMetric', [{
    id: 'm1', tenantId: 't1', score: 100, scannedAt: new Date(),
    competitorMentions: {}, selfMentions: { runs: runs(Q, 3, 3) },
  }]);

  const out = await measureBoostImpact('b3');
  assert.equal(out.status, 'VERIFIED');
  const run = await prisma.boostRun.findUnique({ where: { id: 'b3' } });
  assert.equal(run.status, 'VERIFIED');
  assert.ok(run.verifiedAt);
  assert.equal(run.impact.verdict, 'improved');
  assert.ok(run.impact.measuredAt);
  assert.equal(run.impact.queries[0].before, 0.33);
  assert.equal(run.impact.queries[0].after, 1);
});

test('measureBoostImpact: henüz 7 gün geçmedi → too_early (durum değişmez)', async () => {
  prisma.__seed('boostRun', [{
    id: 'b4', tenantId: 't1', status: 'DEPLOYED', targetQueries: [Q],
    beforeAssets: [], afterAssets: [], deployedAt: new Date(Date.now() - 2 * 86_400_000),
  }]);
  const out = await measureBoostImpact('b4');
  assert.equal(out.reason, 'too_early');
  assert.equal((await prisma.boostRun.findUnique({ where: { id: 'b4' } })).status, 'DEPLOYED');
});
