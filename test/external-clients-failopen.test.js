/**
 * Dış servis istemcileri ARIZA AÇIK-DEVRE (fail-open) olmalı.
 *
 * NEDEN BU TEST VAR: Tur 6'da (2026-08-01) Cloudflare worker'ında tam bu sınıftan
 * bir hata bulundu — kodun KENDİ yorumu "orijinali ASLA bozma" diyordu ama fırlatan
 * yollar açıktı ve API ulaşılamaz olsa müşterinin sitesi çökecekti. Niyet doğruydu,
 * kapsama eksikti ve HİÇBİR TEST bunu tutmuyordu.
 *
 * `pythonBridge` ve `renderClient` da aynı sözü veriyor ("ASLA fırlatmaz" / "FIRLATMAZ")
 * ve bugün gerçekten tutuyorlar — ama kapsamları SIFIRDI. Bu dosya sözü kilitler:
 * semantic/render servisi çökerse tarama hattı çalışmaya DEVAM etmeli, yalnız
 * skorlar null'a düşmeli.
 *
 * KAPSAM DIŞI (dürüstlük notu): `renderUrl`'in "servis AÇIK ama çağrı patlıyor"
 * dalı buradan sınanamıyor — `config/env.js` `Object.freeze` ile dondurulmuş,
 * yani testte `RENDER_SERVICE_URL` set edilemiyor. Kod yolu try/catch'li ve
 * `htmlWithRenderFallback` enjeksiyon hook'larıyla ayrıca kapsanıyor.
 */

import { test, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import axios from 'axios';
import prisma from '../services/db/prisma.js';
import {
  analyzeText,
  compareGap,
  computeAndSaveSemantics,
  refreshTenantSemantics,
} from '../services/analytics/pythonBridge.js';
import {
  isRenderEnabled,
  renderUrl,
  htmlWithRenderFallback,
} from '../services/render/renderClient.js';

const JS_SHELL = '<html><body><div id="root"></div><script src="/app.js"></script></body></html>';
const REAL_PAGE = `<html><body><article>${'Gerçek içerik cümlesi. '.repeat(60)}</article><script src="/a.js"></script></body></html>`;

beforeEach(() => prisma.__reset());
afterEach(() => mock.restoreAll());

/* ── pythonBridge ────────────────────────────────────────────────────────── */

test('compareGap: semantic servis ULAŞILAMAZ → fırlatmaz, fallback skorlar döner', async () => {
  mock.method(axios, 'post', async () => { throw new Error('connect ECONNREFUSED'); });

  const out = await compareGap('müşteri metni', ['rakip metni']);

  assert.deepEqual(out, {
    semanticSimilarityScore: null,
    sentimentScore: null,
    extractedEntities: null,
  });
});

test('compareGap: servis SAÇMA veri dönerse sayısal olmayanlar null\'a düşer', async () => {
  mock.method(axios, 'post', async () => ({
    data: { semantic_similarity_score: 'çok', sentiment_score: null, extracted_entities: undefined },
  }));

  const out = await compareGap('a', ['b']);

  assert.equal(out.semanticSimilarityScore, null, 'string skor sayı sayılmamalı');
  assert.equal(out.sentimentScore, null);
  assert.equal(out.extractedEntities, null);
});

test('compareGap: mutlu yol — snake_case yanıt camelCase\'e doğru eşlenir', async () => {
  mock.method(axios, 'post', async () => ({
    data: { semantic_similarity_score: 0.73, sentiment_score: -0.2, extracted_entities: [{ text: 'Okami', label: 'ORG' }] },
  }));

  const out = await compareGap('a', ['b']);

  assert.equal(out.semanticSimilarityScore, 0.73);
  assert.equal(out.sentimentScore, -0.2);
  assert.deepEqual(out.extractedEntities, [{ text: 'Okami', label: 'ORG' }]);
});

test('analyzeText: servis kapalıysa fırlatmaz, null döner', async () => {
  mock.method(axios, 'post', async () => { throw new Error('socket hang up'); });
  assert.equal(await analyzeText('<p>metin</p>'), null);
});

test('computeAndSaveSemantics: DB yazımı patlasa bile fırlatmaz ve skorları döndürür', async () => {
  mock.method(axios, 'post', async () => ({ data: { semantic_similarity_score: 0.5, sentiment_score: 0.1 } }));

  // Var olmayan tenant → fakePrisma update P2025 fırlatır; fonksiyon yutmalı.
  const out = await computeAndSaveSemantics('yok-boyle-tenant', 'metin', []);

  assert.equal(out.semanticSimilarityScore, 0.5, 'DB hatası skorları kaybetmemeli');
  assert.equal(out.sentimentScore, 0.1);
});

test('refreshTenantSemantics: tenant yoksa null (fırlatmaz)', async () => {
  assert.equal(await refreshTenantSemantics('yok'), null);
});

test('refreshTenantSemantics: sayfa çekilemezse null (ağa çıkmadan, fırlatmaz)', async () => {
  await prisma.tenant.create({ data: { id: 't_sem', name: 'T', url: 'https://ornek.test', workspaceId: 'w' } });
  // safeGet → axios.get; fırlatınca extractCleanText patlar, üst katman yutmalı.
  mock.method(axios, 'get', async () => { throw new Error('ENOTFOUND') });

  assert.equal(await refreshTenantSemantics('t_sem'), null);
});

/* ── renderClient ────────────────────────────────────────────────────────── */

test('render servisi KAPALI (env boş): renderUrl null, statik HTML aynen döner', async () => {
  assert.equal(isRenderEnabled(), false, 'test ortamında RENDER_SERVICE_URL boş olmalı');
  assert.equal(await renderUrl('https://ornek.test'), null);
  assert.equal(await htmlWithRenderFallback('https://ornek.test', JS_SHELL), JS_SHELL);
});

test('render AÇIK ama sayfa JS-shell DEĞİL → render hiç çağrılmaz', async () => {
  let called = 0;
  const out = await htmlWithRenderFallback('https://ornek.test', REAL_PAGE, {
    enabled: true,
    renderFn: async () => { called += 1; return '<html>render</html>'; },
  });

  assert.equal(out, REAL_PAGE, 'içerikli sayfa pahalı render\'a yollanmamalı');
  assert.equal(called, 0);
});

test('render AÇIK, JS-shell, ama render BAŞARISIZ → statik HTML\'e düşer', async () => {
  const out = await htmlWithRenderFallback('https://ornek.test', JS_SHELL, {
    enabled: true,
    renderFn: async () => null, // renderUrl hata durumunda null döndürür
  });

  assert.equal(out, JS_SHELL, 'render başarısızsa statik HTML korunmalı');
});

test('render AÇIK, JS-shell, render BAŞARILI → render edilmiş HTML kullanılır', async () => {
  const rendered = '<html><body>JS sonrası gerçek içerik</body></html>';
  const out = await htmlWithRenderFallback('https://ornek.test', JS_SHELL, {
    enabled: true,
    renderFn: async () => rendered,
  });

  assert.equal(out, rendered, 'fail-open aşırı geniş olmamalı — başarılı render kullanılmalı');
});
