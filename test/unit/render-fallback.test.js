/**
 * Headless render Faz 2 — JS-shell tespiti + statik-önce/render-fallback.
 * Render testte KAPALI (RENDER_SERVICE_URL yok); enabled yolu enjekte renderFn ile.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { looksLikeJsShell } from '../../services/render/jsShell.js';
import { isRenderEnabled, htmlWithRenderFallback } from '../../services/render/renderClient.js';

const SPA_SHELL = '<!doctype html><html><head><title>App</title></head><body><div id="root"></div><script src="/static/app.bundle.js"></script></body></html>';
const REAL_PAGE = `<!doctype html><html><body><h1>Rize Çiçekçi</h1><p>${'Taze çiçek ve aynı gün teslimat hizmeti. '.repeat(30)}</p><script src="/a.js"></script></body></html>`;
const NO_SCRIPT = '<html><body><p>Merhaba dünya, bu statik bir sayfa.</p></body></html>';

test('looksLikeJsShell: boş SPA mount + script → true', () => {
  assert.equal(looksLikeJsShell(SPA_SHELL), true);
});

test('looksLikeJsShell: içerikli sayfa (uzun metin) → false', () => {
  assert.equal(looksLikeJsShell(REAL_PAGE), false);
});

test('looksLikeJsShell: script yoksa → false; boş/garip girdi → false', () => {
  assert.equal(looksLikeJsShell(NO_SCRIPT), false);
  assert.equal(looksLikeJsShell(''), false);
  assert.equal(looksLikeJsShell(null), false);
});

test('isRenderEnabled testte false (RENDER_SERVICE_URL yok)', () => {
  assert.equal(isRenderEnabled(), false);
});

test('htmlWithRenderFallback: KAPALIyken shell bile olsa statik döner (sıfır risk)', async () => {
  const out = await htmlWithRenderFallback('https://x.com', SPA_SHELL);
  assert.equal(out, SPA_SHELL);
});

test('htmlWithRenderFallback: açık + shell → render edilen HTML döner', async () => {
  const out = await htmlWithRenderFallback('https://x.com', SPA_SHELL, {
    enabled: true,
    renderFn: async () => '<html><body>RENDER EDİLDİ</body></html>',
  });
  assert.match(out, /RENDER EDİLDİ/);
});

test('htmlWithRenderFallback: açık ama içerikli → statik (render çağrılmaz)', async () => {
  let called = false;
  const out = await htmlWithRenderFallback('https://x.com', REAL_PAGE, {
    enabled: true,
    renderFn: async () => { called = true; return '<x/>'; },
  });
  assert.equal(out, REAL_PAGE);
  assert.equal(called, false);
});

test('htmlWithRenderFallback: açık + shell ama render null → statik fallback', async () => {
  const out = await htmlWithRenderFallback('https://x.com', SPA_SHELL, {
    enabled: true,
    renderFn: async () => null,
  });
  assert.equal(out, SPA_SHELL);
});
