import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyOffSiteSource, buildOffSiteStrategy } from '../../services/citation/offSiteSources.js';

test('classifyOffSiteSource: yüksek-değerli kaynak türlerini ayırır', () => {
  assert.equal(classifyOffSiteSource('reddit.com'), 'reddit');
  assert.equal(classifyOffSiteSource('old.reddit.com'), 'reddit');
  assert.equal(classifyOffSiteSource('tr.wikipedia.org'), 'wikipedia');
  assert.equal(classifyOffSiteSource('wikidata.org'), 'wikipedia');
  assert.equal(classifyOffSiteSource('www.youtube.com'), 'youtube');
  assert.equal(classifyOffSiteSource('youtu.be'), 'youtube');
  assert.equal(classifyOffSiteSource('quora.com'), 'qa');
  assert.equal(classifyOffSiteSource('eksisozluk.com'), 'qa');
  assert.equal(classifyOffSiteSource('hurriyet.com.tr'), 'news');
  assert.equal(classifyOffSiteSource('trustpilot.com'), 'review');
  assert.equal(classifyOffSiteSource('instagram.com'), 'social');
  assert.equal(classifyOffSiteSource('rastgele-site.xyz'), 'other');
  // başlık sinyali (domain bilinmiyorsa)
  assert.equal(classifyOffSiteSource('site.xyz', 'Firma Rehberi Listesi'), 'directory');
  assert.equal(classifyOffSiteSource('site.xyz', 'Müşteri yorum ve inceleme'), 'review');
});

const sourceDomains = [
  { domain: 'reddit.com', count: 5, gapCount: 4, queries: ['en iyi çiçekçi'], gapQueries: ['en iyi çiçekçi'], sampleUrl: 'https://reddit.com/r/x', type: 'authority' },
  { domain: 'tr.wikipedia.org', count: 2, gapCount: 2, queries: ['çiçek bakımı'], gapQueries: ['çiçek bakımı'], sampleUrl: 'https://tr.wikipedia.org/wiki/Cicek', type: 'authority' },
  { domain: 'rakip.com', count: 3, gapCount: 3, queries: ['online çiçek'], gapQueries: ['online çiçek'], competitorName: 'Rakip A', type: 'competitor' },
  { domain: 'instagram.com', count: 1, gapCount: 0, queries: ['x'], gapQueries: [], type: 'social' },
  { domain: 'randomblog.xyz', count: 1, gapCount: 1, queries: ['y'], gapQueries: ['y'], type: 'authority' },
];

test('buildOffSiteStrategy: türlere toplar + boşluk önceliğine göre sıralar', () => {
  const r = buildOffSiteStrategy({ sourceDomains, runs: [], tenantDomain: 'lagantyapi.com' });
  // byType: gapCitations desc → reddit(4), competitor(3), wikipedia(2), other(1), social(0)
  assert.equal(r.byType[0].type, 'reddit');
  assert.equal(r.byType[0].gapCitations, 4);
  assert.equal(r.summary.totalExternalCitations, 12); // 5+2+3+1+1
  assert.equal(r.summary.totalGapCitations, 10);      // 4+2+3+0+1
  assert.equal(r.summary.redditCited, true);
  assert.equal(r.summary.wikipediaCited, true);
  assert.equal(r.summary.newsCited, false);
});

test('buildOffSiteStrategy: öneriler yalnız oyun-kitabı türleri + gap>0; öncelik→gap sıralı', () => {
  const r = buildOffSiteStrategy({ sourceDomains, runs: [], tenantDomain: 'lagantyapi.com' });
  const types = r.recommendations.map((x) => x.type);
  assert.deepEqual(types, ['reddit', 'wikipedia']); // competitor/other/social(gap0) elendi; p5+gap4 önce
  assert.equal(r.summary.topGapType, 'reddit');
  const reddit = r.recommendations[0];
  assert.ok(reddit.why && reddit.action);            // somut neden+aksiyon
  assert.ok(reddit.exampleDomains.includes('reddit.com'));
  assert.equal(reddit.competitorPresent, false);     // reddit'te rakip adı yok
});

test('buildOffSiteStrategy: ownCited — marka kendi sayfası kaynak olarak alıntılanmışsa true', () => {
  const runs = [{ query: 'x', visible: true, sources: [{ uri: 'https://lagantyapi.com/hizmet' }] }];
  assert.equal(buildOffSiteStrategy({ sourceDomains, runs, tenantDomain: 'lagantyapi.com' }).ownCited, true);
  assert.equal(buildOffSiteStrategy({ sourceDomains, runs: [], tenantDomain: 'lagantyapi.com' }).ownCited, false);
});

test('buildOffSiteStrategy: boş giriş → güvenli varsayılanlar', () => {
  const r = buildOffSiteStrategy({});
  assert.deepEqual(r.byType, []);
  assert.deepEqual(r.recommendations, []);
  assert.equal(r.ownCited, false);
  assert.equal(r.summary.topGapType, null);
});
