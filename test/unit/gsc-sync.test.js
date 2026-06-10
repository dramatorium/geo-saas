/**
 * GSC senkron — ajan-güvenlik garantisi: GSC yapılandırılmamışken FIRLATMAZ ve
 * prisma'ya dokunmadan not_configured döner (haftalık heartbeat'i bozmamak için).
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../../services/db/prisma.js';
import { syncTenantGscIndex, gscConfigured } from '../../services/gsc/sync.js';

beforeEach(() => prisma.__reset());

test('gscConfigured testte false (OAuth/enc env yok)', () => {
  assert.equal(gscConfigured(), false);
});

test('syncTenantGscIndex yapılandırılmamışken fırlatmaz → not_configured', async () => {
  const r = await syncTenantGscIndex('herhangi-tenant');
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'not_configured');
});

test('syncTenantGscIndex sitemap sayfalarını, sorguları ve rotaları lastResult içine yazar', async () => {
  prisma.__seed('tenant', [{
    id: 't1',
    name: 'Test',
    url: 'https://example.com',
    trackedQueries: ['rize çiçekçi'],
  }]);
  prisma.__seed('gscConnection', [{
    id: 'g1',
    tenantId: 't1',
    propertyUrl: 'sc-domain:example.com',
    refreshTokenEnc: 'encrypted',
    status: 'CONNECTED',
  }]);
  let request;
  const result = await syncTenantGscIndex('t1', {
    configured: () => true,
    decrypt: () => 'refresh-token',
    discoverFn: async () => ({
      sitemapUrls: ['https://example.com/sitemap.xml'],
      pageUrls: ['https://example.com/hizmetler', 'https://example.com/iletisim'],
    }),
    fetchSummary: async (input) => {
      request = input;
      return {
        checked: input.urls.length,
        indexed: input.urls.length - 1,
        problems: [{ url: input.urls.at(-1), verdict: 'FAIL' }],
        searchPerformance: {
          totals: { impressions: 100, clicks: 2, ctr: 0.02, position: 5 },
          targetRoutes: [{ query: 'rize çiçekçi', targetPage: 'https://example.com/hizmetler' }],
        },
      };
    },
  });

  assert.equal(result.ok, true);
  assert.equal(request.refreshToken, 'refresh-token');
  assert.deepEqual(request.targetQueries, ['rize çiçekçi']);
  assert.deepEqual(request.urls, ['https://example.com/', 'https://example.com/hizmetler', 'https://example.com/iletisim']);
  const conn = await prisma.gscConnection.findUnique({ where: { tenantId: 't1' } });
  assert.equal(conn.lastResult.sitemap.inspected, 3);
  assert.equal(conn.lastResult.searchPerformance.targetRoutes[0].targetPage, 'https://example.com/hizmetler');
});
