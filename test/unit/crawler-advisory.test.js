import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCrawlerAdvisory } from '../../services/attribution/crawlerAdvisory.js';

test('buildCrawlerAdvisory: eğitim botlarını ayıklar + 3 seçenek', () => {
  const byBot = [
    { bot: 'gptbot', label: 'GPTBot', operator: 'OpenAI', category: 'training', count: 12 },
    { bot: 'ccbot', label: 'CCBot', operator: 'Common Crawl', category: 'training', count: 4 },
    { bot: 'chatgpt-user', label: 'ChatGPT-User', operator: 'OpenAI', category: 'user', count: 6 }, // user → sayılmaz
    { bot: 'perplexitybot', label: 'PerplexityBot', operator: 'Perplexity', category: 'search', count: 3 }, // search → sayılmaz
  ];
  const a = buildCrawlerAdvisory(byBot);
  assert.equal(a.hasTraining, true);
  assert.equal(a.trainingBots.length, 2);
  assert.equal(a.trainingBots[0].bot, 'gptbot');  // en çok çekim önce
  assert.equal(a.totalTrainingHits, 16);          // 12+4
  assert.ok(a.operators.includes('OpenAI'));
  assert.equal(a.options.length, 3);
  assert.ok(a.options.some((o) => o.key === 'monetize')); // Pay Per Crawl seçeneği
});

test('buildCrawlerAdvisory: eğitim botu yoksa hasTraining false', () => {
  const a = buildCrawlerAdvisory([{ bot: 'chatgpt-user', category: 'user', count: 5 }]);
  assert.equal(a.hasTraining, false);
  assert.deepEqual(a.trainingBots, []);
  assert.equal(a.totalTrainingHits, 0);
});

test('buildCrawlerAdvisory: boş/geçersiz giriş → güvenli', () => {
  assert.equal(buildCrawlerAdvisory([]).hasTraining, false);
  assert.equal(buildCrawlerAdvisory(null).hasTraining, false);
});
