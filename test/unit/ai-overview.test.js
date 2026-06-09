/**
 * Google AI Overviews motoru (SerpApi) — parseAiOverview saf parse + kullanılabilirlik.
 * (Canlı SerpApi çağrısı env-gated; testte anahtar yok.)
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import aiOverview, { parseAiOverview } from '../../services/citation/engines/aiOverview.js';

test('parseAiOverview inline text_blocks (paragraf + list + iç içe) metni toplar', () => {
  const data = { ai_overview: {
    text_blocks: [
      { type: 'paragraph', snippet: 'Rize’de iyi çiçekçiler var.' },
      { type: 'list', list: [{ snippet: 'Çiçek A' }, { snippet: 'Çiçek B' }] },
      { type: 'expandable', text_blocks: [{ snippet: 'Detay metni.' }] },
    ],
    references: [
      { title: 'Çiçek A', link: 'https://cicek-a.com/', source: 'cicek-a.com', index: 1 },
      { link: 'https://cicek-b.com/' },
    ],
  } };
  const out = parseAiOverview(data);
  assert.equal(out.hasOverview, true);
  assert.match(out.answer, /Rize’de iyi çiçekçiler/);
  assert.match(out.answer, /Çiçek A Çiçek B/);
  assert.match(out.answer, /Detay metni/);
  assert.equal(out.sources.length, 2);
  assert.equal(out.sources[0].uri, 'https://cicek-a.com/');
  assert.equal(out.sources[0].title, 'Çiçek A');
  assert.equal(out.sources[1].uri, 'https://cicek-b.com/');
});

test('parseAiOverview: ai_overview yoksa görünmez (boş)', () => {
  const out = parseAiOverview({ organic_results: [] });
  assert.equal(out.hasOverview, false);
  assert.equal(out.answer, '');
  assert.deepEqual(out.sources, []);
  assert.equal(out.pageToken, null);
});

test('parseAiOverview: yalnız page_token (metin yok) → genişletme gerekir', () => {
  const out = parseAiOverview({ ai_overview: { page_token: 'TOKEN123' } });
  assert.equal(out.hasOverview, true);
  assert.equal(out.pageToken, 'TOKEN123');
  assert.equal(out.answer, '');
});

test('motor kimliği + testte kullanılabilir değil (SERPAPI_KEY yok)', () => {
  assert.equal(aiOverview.id, 'ai_overview');
  assert.equal(aiOverview.label, 'Google AI Overviews');
  assert.equal(aiOverview.isAvailable(), false);
});

test('runsPerQuery için aynı sorguyu memoize etmez; her çağrı bağımsız istek yapar', async () => {
  let calls = 0;
  const requestFn = async () => {
    calls += 1;
    return { organic_results: [] };
  };
  await aiOverview.runQuery('rize çiçekçi', { requestFn });
  await aiOverview.runQuery('rize çiçekçi', { requestFn });
  assert.equal(calls, 2);
});

test('page_token genişletmesi başarılıysa genişletilmiş sonucu döndürür', async () => {
  const engines = [];
  const requestFn = async (params) => {
    engines.push(params.engine);
    if (params.engine === 'google') return { ai_overview: { page_token: 'T1' } };
    return { ai_overview: {
      text_blocks: [{ snippet: 'Acme görünür.' }],
      references: [{ link: 'https://acme.example' }],
    } };
  };
  const out = await aiOverview.runQuery('acme', { requestFn });
  assert.deepEqual(engines, ['google', 'google_ai_overview']);
  assert.equal(out.answer, 'Acme görünür.');
  assert.equal(out.sources.length, 1);
});

test('page_token genişletme hatasını görünmezlik sonucu olarak yutmaz', async () => {
  const requestFn = async (params) => {
    if (params.engine === 'google') return { ai_overview: { page_token: 'T1' } };
    const err = new Error('bad expansion');
    err.response = { status: 400 };
    throw err;
  };
  await assert.rejects(() => aiOverview.runQuery('acme', { requestFn }), /bad expansion/);
});

test('boş genişletme yanıtını eksik ölçüm sayar', async () => {
  const requestFn = async (params) => (
    params.engine === 'google'
      ? { ai_overview: { page_token: 'T1' } }
      : { organic_results: [] }
  );
  await assert.rejects(() => aiOverview.runQuery('acme', { requestFn }), /yanıtı eksik/);
});
