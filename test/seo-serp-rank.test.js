/**
 * SERP rank takibi (tam SEO paketi — Faz 3). Saf parser + enjekte-fetch'li
 * tracking (env donmuş + SERPAPI_KEY boş → apiKey enjekte edilir) + depolama.
 */

import { after, test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import {
  rankDomain,
  parseOrganicRank,
  buildRankSnapshot,
  trackTenantSerpRank,
  getSerpRankHistory,
} from '../services/seo/serpRank.js';
import { connection, cacheConnection } from '../services/queue/connection.js';

const TENANT = 'tenant_serp_1';

beforeEach(() => prisma.__reset());

after(() => {
  connection.disconnect();
  cacheConnection.disconnect();
});

test('rankDomain: host normalize (www + protokolsüz)', () => {
  assert.equal(rankDomain('https://www.karanfilcicek.com/iletisim'), 'karanfilcicek.com');
  assert.equal(rankDomain('karanfilcicek.com'), 'karanfilcicek.com');
  assert.equal(rankDomain('bozuk'), 'bozuk'); // URL kurulabilir → host=bozuk; tamamen geçersizde ''
  assert.equal(rankDomain(''), '');
});

test('parseOrganicRank: domaini bulur (tam + suffix), pozisyon döndürür', () => {
  const organic = [
    { position: 1, link: 'https://rakip.com/', title: 'Rakip' },
    { position: 2, link: 'https://www.karanfilcicek.com/cicek', title: 'Karanfil' },
    { position: 3, link: 'https://baska.com/', title: 'Başka' },
  ];
  const hit = parseOrganicRank(organic, 'karanfilcicek.com');
  assert.equal(hit.position, 2);
  assert.equal(hit.url, 'https://www.karanfilcicek.com/cicek');
});

test('parseOrganicRank: domain yoksa null; boş/geçersiz güvenli', () => {
  assert.equal(parseOrganicRank([{ position: 1, link: 'https://x.com/' }], 'karanfilcicek.com'), null);
  assert.equal(parseOrganicRank(null, 'a.com'), null);
  assert.equal(parseOrganicRank([{ position: 1, link: 'https://a.com' }], ''), null);
});

test('buildRankSnapshot: per-sorgu rank + ortalama; hata atlanır (graceful)', async () => {
  const domain = 'karanfilcicek.com';
  const fake = async ({ q }) => {
    if (q === 'q1') return { organic_results: [{ position: 4, link: 'https://karanfilcicek.com/' }] };
    if (q === 'q2') return { organic_results: [{ position: 8, link: 'https://karanfilcicek.com/x' }] };
    if (q === 'q3') return { organic_results: [{ position: 1, link: 'https://rakip.com/' }] }; // sıralanmıyor
    throw new Error('SerpApi 429');
  };
  const snap = await buildRankSnapshot(['q1', 'q2', 'q3', 'q4'], domain, { apiKey: 'test', requestFn: fake });
  assert.equal(snap.totalQueries, 4);
  assert.equal(snap.rankedCount, 2); // q1 + q2
  assert.equal(snap.avgPosition, 6); // (4+8)/2
  assert.equal(snap.results.find((r) => r.query === 'q3').position, null); // domain yok
  assert.equal(snap.results.find((r) => r.query === 'q4').error, true); // fetch hatası atlandı
});

test('trackTenantSerpRank: SERPAPI anahtarı yoksa sessiz atlanır (sahte skor yok)', async () => {
  prisma.__seed('tenant', [{ id: TENANT, url: 'https://karanfilcicek.com', trackedQueries: ['q1'] }]);
  const res = await trackTenantSerpRank(TENANT); // apiKey varsayılan env.SERPAPI_KEY = '' (test)
  assert.equal(res.skipped, true);
  assert.equal(res.reason, 'no_serpapi_key');
  assert.equal(prisma.serpRankCheck.rows.length, 0);
});

test('trackTenantSerpRank: anahtar enjekte edilince ölçer ve SerpRankCheck satırı yazar', async () => {
  prisma.__seed('tenant', [{ id: TENANT, url: 'https://karanfilcicek.com', trackedQueries: ['en iyi rize çiçekçi', 'rize çiçek siparişi'] }]);
  const fake = async ({ q }) => ({
    organic_results: q.includes('en iyi')
      ? [{ position: 5, link: 'https://karanfilcicek.com/' }]
      : [{ position: 1, link: 'https://rakip.com/' }],
  });
  const res = await trackTenantSerpRank(TENANT, { apiKey: 'test', requestFn: fake });
  assert.equal(res.skipped, false);
  assert.equal(res.rankedCount, 1);
  assert.equal(res.avgPosition, 5);
  assert.equal(res.totalQueries, 2);

  const rows = prisma.serpRankCheck.rows;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].tenantId, TENANT);
  assert.equal(rows[0].rankedCount, 1);

  const history = await getSerpRankHistory(TENANT, { limit: 8 });
  assert.equal(history.length, 1);
});

test('trackTenantSerpRank: tenant yoksa / tracked sorgu yoksa atlanır', async () => {
  const noTenant = await trackTenantSerpRank('yok', { apiKey: 'test' });
  assert.equal(noTenant.reason, 'no_tenant');

  prisma.__seed('tenant', [{ id: TENANT, url: 'https://x.com', trackedQueries: [] }]);
  const noQueries = await trackTenantSerpRank(TENANT, { apiKey: 'test' });
  assert.equal(noQueries.reason, 'no_queries');
});
