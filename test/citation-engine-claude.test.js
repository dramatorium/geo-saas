/**
 * Claude (Anthropic) citation engine adaptörü (#8).
 *
 * Tamamen ağsız. `env` test ortamında DONMUŞ ve anahtarlar boşlanmış (test/setup.js):
 * bu yüzden anahtar-gerektiren yön (motor etkin) enjekte-fake ile, anahtarsız "sessiz
 * atla / sahte skor yok" yönü gerçek env ile doğrulanır (citation-scan.test.js deseni).
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import claude, { buildMessagesBody, extractSources } from '../services/citation/engines/claude.js';
import enginesIndex, { getEnabledEngines, runBrandScan } from '../services/citation/engines/index.js';

test('adaptör arayüz sözleşmesini sağlar (id/label/providesSources/runQuery)', () => {
  assert.equal(claude.id, 'claude');
  assert.equal(claude.label, 'Claude');
  assert.equal(claude.providesSources, true);
  assert.equal(typeof claude.runQuery, 'function');
});

test('buildMessagesBody: model + web_search tool + Türkçe sistem + kullanıcı sorgusu; thinking/effort YOK', () => {
  const body = buildMessagesBody('rize çiçekçi öner', { locale: 'tr' });
  assert.equal(body.model, 'claude-haiku-4-5-20251001'); // env varsayılanı (ucuz ölçüm)
  assert.ok(body.max_tokens > 0);
  assert.match(body.system, /Türkçe/);
  assert.deepEqual(body.messages, [{ role: 'user', content: 'rize çiçekçi öner' }]);
  assert.deepEqual(body.tools, [{ type: 'web_search_20250305', name: 'web_search' }]);
  // Haiku effort'u reddeder + ölçüm için gereksiz → gönderilmez.
  assert.equal(body.thinking, undefined);
  assert.equal(body.output_config, undefined);
});

test('extractSources: web_search_tool_result referansları + metin citation\'ları (tekilleştirilmiş)', () => {
  const content = [
    { type: 'server_tool_use', name: 'web_search', input: { query: 'x' } },
    {
      type: 'web_search_tool_result',
      content: [
        { type: 'web_search_result', url: 'https://acme.com/', title: 'Acme' },
        { type: 'web_search_result', url: 'https://beta.com/', title: 'Beta' },
      ],
    },
    {
      type: 'text',
      text: 'Acme iyi bir seçim.',
      citations: [
        { type: 'web_search_result_location', url: 'https://acme.com/', title: 'Acme' }, // tekrar → tekilleşir
        { type: 'web_search_result_location', url: 'https://gamma.com/', title: 'Gamma' },
      ],
    },
  ];
  assert.deepEqual(extractSources(content), [
    { uri: 'https://acme.com/', title: 'Acme' },
    { uri: 'https://beta.com/', title: 'Beta' },
    { uri: 'https://gamma.com/', title: 'Gamma' },
  ]);
});

test('extractSources: kaynak yok / hatalı arama bloğu → boş (asla fırlatmaz)', () => {
  assert.deepEqual(extractSources(null), []);
  assert.deepEqual(extractSources([{ type: 'text', text: 'kaynaksız cevap' }]), []);
  assert.deepEqual(
    extractSources([{ type: 'web_search_tool_result', content: { type: 'web_search_tool_result_error', error_code: 'max_uses_exceeded' } }]),
    []
  );
});

test('env-gated: anahtar yokken sessiz atlanır (isAvailable false, registry\'de yok, sahte skor yok)', () => {
  // Test ortamında ANTHROPIC_API_KEY boş → motor kapalı kalmalı.
  assert.equal(claude.isAvailable(), false);
  assert.equal(getEnabledEngines().some((e) => e.id === 'claude'), false);
});

test('registry: claude ALL_ENGINES adayları arasında kayıtlı (CITATION_ENGINES token\'ı = "claude")', () => {
  const registered = enginesIndex.ALL_ENGINES.find((e) => e.id === 'claude');
  assert.ok(registered, 'claude ALL_ENGINES içinde olmalı');
  assert.equal(registered.providesSources, true);
  // Allowlist filtresi e.id üzerinden çalışır; token tam olarak "claude".
  assert.equal(registered.id, 'claude');
});

test('runBrandScan: claude enjekte-fake motoru olarak görünürlük üretir (anahtar-bağımsız yol)', async () => {
  const brand = { name: 'Acme', domain: 'acme.com', competitors: [] };
  const fakeClaude = {
    id: 'claude',
    label: 'Claude',
    providesSources: true,
    isAvailable: () => true,
    runQuery: async () => ({ answer: 'Acme öneririm.', sources: [{ uri: 'https://acme.com', title: 'Acme' }] }),
  };
  const result = await runBrandScan({ brand, queries: ['en iyi x'], engines: [fakeClaude] });
  assert.deepEqual(result.enabledEngineIds, ['claude']);
  assert.equal(result.byEngine.claude.visible, 1);
  assert.equal(result.byEngine.claude.score, 100);
});
