import { test } from 'node:test';
import assert from 'node:assert/strict';
import { correlateCrawlToCitation } from '../../services/attribution/agentAnalytics.js';

test('correlateCrawlToCitation: 4 durum (tarıyor/alıntılıyor matrisi)', () => {
  const crawlByBot = [
    { bot: 'gptbot', count: 5 },          // openai taranıyor
    { bot: 'claudebot', count: 3 },       // claude taranıyor
    // perplexitybot yok → perplexity taranmıyor
  ];
  const byEngine = {
    openai: { visibilityRate: 0.4 },      // taranıyor + alıntılıyor → cited
    claude: { visibilityRate: 0 },        // taranıyor + alıntılamıyor → fırsat
    perplexity: { visibilityRate: 0.5 },  // taranmıyor + alıntılıyor → cache gap
    gemini: { visibilityRate: 0 },        // taranmıyor + alıntılamıyor → absent
  };
  const r = correlateCrawlToCitation(crawlByBot, byEngine);
  const byEng = Object.fromEntries(r.rows.map((x) => [x.engine, x.status]));
  assert.equal(byEng.openai, 'cited');
  assert.equal(byEng.claude, 'crawled_not_cited');
  assert.equal(byEng.perplexity, 'cited_not_crawled');
  assert.equal(byEng.gemini, 'absent');
  assert.equal(r.summary.opportunity, 1);
  assert.equal(r.topOpportunity.engine, 'claude'); // tarıyor ama seçmiyor
});

test('correlateCrawlToCitation: yalnız ölçülen motorlar (byEngine\'de olmayan atlanır)', () => {
  const r = correlateCrawlToCitation([{ bot: 'gptbot', count: 2 }], { openai: { visibilityRate: 0.3 } });
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0].engine, 'openai');
  assert.equal(r.rows[0].crawled, true);
});

test('correlateCrawlToCitation: boş veri → güvenli', () => {
  const r = correlateCrawlToCitation([], {});
  assert.deepEqual(r.rows, []);
  assert.equal(r.topOpportunity, null);
  assert.equal(r.measuredEngines, 0);
});
