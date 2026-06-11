/**
 * AI motoru referrer sınıflandırıcı (services/attribution/aiReferrers.js) — SAF.
 *
 * Bu, AI-kaynaklı trafik atfının kalbidir: hangi yönlendiren bir AI motorudur.
 * DÜRÜSTLÜK: yalnız host'tan KESİN ayırt edilebilen motorlar sayılır; organik
 * google.com/bing.com (AI Overviews/Copilot host bazında ayrılamaz) sayılmaz.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyAiReferrer,
  normalizeReferrerHost,
  engineLabel,
} from '../services/attribution/aiReferrers.js';

const AI_CASES = [
  ['https://chatgpt.com/', 'chatgpt'],
  ['https://chat.openai.com/c/abc', 'chatgpt'],
  ['https://www.perplexity.ai/search?q=en+iyi+rize+cicekci', 'perplexity'],
  ['perplexity.ai', 'perplexity'],
  ['https://gemini.google.com/app', 'gemini'],
  ['https://claude.ai/chat/xyz', 'claude'],
  ['https://copilot.microsoft.com/', 'copilot'],
  ['https://chat.deepseek.com/', 'deepseek'],
  ['https://chat.mistral.ai/chat', 'mistral'],
  ['https://grok.com/', 'grok'],
  ['https://you.com/search', 'you'],
  ['https://poe.com/', 'poe'],
];

for (const [input, engine] of AI_CASES) {
  test(`classifies ${input} → ${engine}`, () => {
    const result = classifyAiReferrer(input);
    assert.ok(result, `expected a match for ${input}`);
    assert.equal(result.engine, engine);
    assert.ok(result.label, 'label set');
    assert.ok(result.host && !result.host.includes('/'), 'host only, no path/query leak');
  });
}

const NON_AI = [
  'https://www.google.com/search?q=foo', // organik arama — AI Overviews host bazında ayrılamaz
  'https://www.bing.com/search?q=foo', // Bing Copilot host bazında ayrılamaz
  'https://notperplexity.ai/', // benzer ama farklı domain (yanlış pozitif olmamalı)
  'https://perplexity.ai.evil.com/', // suffix değil → alt-domain hilesi reddedilir
  'https://example.com/',
  'android-app://com.google.android.gm',
  '',
  '   ',
  null,
  undefined,
];

for (const input of NON_AI) {
  test(`does not classify ${JSON.stringify(input)} as AI`, () => {
    assert.equal(classifyAiReferrer(input), null);
  });
}

test('a subdomain of a known engine still matches', () => {
  assert.equal(classifyAiReferrer('https://m.you.com/')?.engine, 'you');
});

test('normalizeReferrerHost lowercases, strips port/path and tolerates a bare host', () => {
  assert.equal(normalizeReferrerHost('https://Chat.OpenAI.com:443/c/1'), 'chat.openai.com');
  assert.equal(normalizeReferrerHost('perplexity.ai'), 'perplexity.ai');
  assert.equal(normalizeReferrerHost(''), '');
  assert.equal(normalizeReferrerHost(null), '');
});

test('engineLabel maps known engines and falls back to the id', () => {
  assert.equal(engineLabel('chatgpt'), 'ChatGPT');
  assert.equal(engineLabel('perplexity'), 'Perplexity');
  assert.equal(engineLabel('unknown'), 'unknown');
});
