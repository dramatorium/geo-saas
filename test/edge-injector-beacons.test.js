/**
 * Injektör beacon paritesi (#10): WP + Cloudflare (kanonik + indirilen şablon) +
 * manuel PHP — üçü de AI crawler izleme + AI ziyaret atfı beacon'larını içermeli.
 * fs-read regression guard'ı: gelecekte biri düşerse yakalanır.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { panelKaynagi } from './helpers/panelKaynak.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const worker = readFileSync(path.join(root, 'workers/geo-inject-worker.js'), 'utf8');
const appjs = panelKaynagi();

test('kanonik CF worker: crawl + visit beacon + ön-filtre + non-blocking', () => {
  // URL `${kind}` ile kurulur; kind argümanları 'crawl'/'visit' literal.
  assert.match(worker, /edge\/\$\{kind\}\//);
  assert.match(worker, /sendBeacon\(env, 'crawl'/);
  assert.match(worker, /sendBeacon\(env, 'visit'/);
  assert.match(worker, /reportAiTraffic/);
  assert.match(worker, /gptbot/);
  assert.match(worker, /chatgpt\.com/);
  assert.match(worker, /ctx\.waitUntil/);
});

test('indirilen CF worker şablonu (app.js): beacon mantığı içerir', () => {
  assert.match(appjs, /AI_BOT_TOKENS/);
  assert.match(appjs, /reportAiTraffic\(request, env, ctx, url\)/);
});

test('manuel PHP şablonu (app.js): server-side beacon (crawl + visit) içerir', () => {
  assert.match(appjs, /geo_saas_beacon/);
  assert.match(appjs, /\/api\/v1\/edge\/crawl\//);
  assert.match(appjs, /\/api\/v1\/edge\/visit\//);
});
