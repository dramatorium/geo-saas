/**
 * MCP tenant araçları: kimlik kapısı + ölçüm künyesinin yanıttan düşmemesi.
 *
 * İki şey korunuyor:
 *   1) `okami_*` araçları kimliksiz veri SIZDIRMAZ ve anahtar BAŞKA tenant'ınsa
 *      çalışmaz (kapı `verifyEdgeApiKey`).
 *   2) Skor künyesiz dönmez: motor seti/model sürümü değiştiğinde iki skorun
 *      kıyaslanamaz olduğunu ajan da görebilmeli.
 */

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { hashEdgeApiKey } from '../services/edgeApiKeys.js';
import { handleRpc, pahaliIstekMi, mcpMeta } from '../services/mcp/server.js';

const ANAHTAR = 'geo_edge_test_anahtari';

beforeEach(() => prisma.__reset());

function tohum() {
  prisma.__seed('edgeApiKey', [{
    id: 'k1', tenantId: 't1', keyHash: hashEdgeApiKey(ANAHTAR), label: 'test', revokedAt: null,
  }]);
  prisma.__seed('citationMetric', [{
    id: 'm1',
    tenantId: 't1',
    score: 42,
    protokolSurumu: 1,
    protokol: { motorlar: [{ id: 'openai', model: 'gpt-x' }], runsPerQuery: 3 },
    scannedAt: new Date('2026-10-10'),
    selfMentions: {
      byEngine: { openai: { score: 50, totalRuns: 3, label: 'ChatGPT' }, gemini: { score: 34, totalRuns: 3, label: 'Gemini' } },
      // ⚠️ Kaynak alanının adı `uri` (bkz. `services/citation/sourceGap.js` → normalizeSource).
      runs: [{ query: 'a', sources: [{ uri: 'https://ornek.com/x', title: 'Örnek' }] }, { query: 'b', sources: [] }],
    },
    competitorMentions: {},
  }]);
}

const cagir = (name, args, auth) => handleRpc(
  { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } },
  { auth },
);

test('araç listesi tenant araçlarını içeriyor', () => {
  const adlar = mcpMeta.TOOLS.map((t) => t.name);
  for (const ad of ['geo_audit', 'okami_visibility', 'okami_engines', 'okami_citations', 'okami_findings']) {
    assert.ok(adlar.includes(ad), `${ad} listede yok`);
  }
});

test('⚠️ KİMLİKSİZ çağrı veri sızdırmaz', async () => {
  tohum();
  const r = await cagir('okami_visibility', { tenantId: 't1' }, {});
  assert.equal(r.result.isError, true);
  assert.match(r.result.content[0].text, /Kimlik gerekli/);
  assert.equal(r.result.structuredContent, undefined, 'hata yanıtı veri taşımamalı');
});

test('⚠️ BAŞKA TENANT’IN anahtarıyla çağrı reddedilir', async () => {
  tohum();
  const r = await cagir('okami_visibility', { tenantId: 't2' }, { rawKey: ANAHTAR });
  assert.equal(r.result.isError, true);
  assert.match(r.result.content[0].text, /bu tenant için geçerli değil/i);
});

test('⚠️ İPTAL EDİLMİŞ anahtar reddedilir', async () => {
  prisma.__seed('edgeApiKey', [{
    id: 'k2', tenantId: 't1', keyHash: hashEdgeApiKey(ANAHTAR), label: 'iptal', revokedAt: new Date('2026-10-01'),
  }]);
  const r = await cagir('okami_visibility', { tenantId: 't1' }, { rawKey: ANAHTAR });
  assert.equal(r.result.isError, true);
  assert.match(r.result.content[0].text, /iptal/i);
});

test('tenantId eksikse açıkça söylenir', async () => {
  tohum();
  const r = await cagir('okami_visibility', {}, { rawKey: ANAHTAR });
  assert.equal(r.result.isError, true);
  assert.match(r.result.content[0].text, /tenantId/);
});

test('geçerli anahtarla skor VE ölçüm künyesi döner', async () => {
  tohum();
  const r = await cagir('okami_visibility', { tenantId: 't1' }, { rawKey: ANAHTAR });
  assert.equal(r.result.isError, false);
  const d = r.result.structuredContent;
  assert.equal(d.score, 42);
  assert.equal(d.olculenMotorSayisi, 2);
  assert.equal(d.olcum.kunyeVar, true, 'künye yanıttan düşmemeli');
  assert.ok(d.olcum.protokol, 'protokol gövdesi dönmeli');
});

test('⚠️ KÜNYESİZ eski ölçüm sessizce geçmez, uyarı taşır', async () => {
  prisma.__seed('edgeApiKey', [{ id: 'k1', tenantId: 't1', keyHash: hashEdgeApiKey(ANAHTAR), label: 't', revokedAt: null }]);
  prisma.__seed('citationMetric', [{
    id: 'm0', tenantId: 't1', score: 30, protokolSurumu: 0, protokol: null,
    scannedAt: new Date('2026-05-01'), selfMentions: { byEngine: {}, runs: [] }, competitorMentions: {},
  }]);
  const r = await cagir('okami_visibility', { tenantId: 't1' }, { rawKey: ANAHTAR });
  assert.equal(r.result.structuredContent.olcum.kunyeVar, false);
  assert.match(r.result.content[0].text, /künyesiz/i);
});

test('okami_engines: yalnız gerçekten koşan motorlar, skor sıralı', async () => {
  tohum();
  const r = await cagir('okami_engines', { tenantId: 't1' }, { rawKey: ANAHTAR });
  const motorlar = r.result.structuredContent.motorlar;
  assert.equal(motorlar.length, 2);
  assert.equal(motorlar[0].label, 'ChatGPT');
  assert.ok(motorlar[0].score >= motorlar[1].score);
});

test('okami_citations: kaynak alan adları ve kaynak gösterilen koşu sayısı', async () => {
  tohum();
  const r = await cagir('okami_citations', { tenantId: 't1' }, { rawKey: ANAHTAR });
  const d = r.result.structuredContent;
  assert.equal(d.toplamKosu, 2);
  assert.equal(d.kaynakGosterilenKosu, 1);
  assert.deepEqual(d.kaynaklar, [{ domain: 'ornek.com', adet: 1 }]);
});

test('ölçüm yoksa uydurma sayı değil, dürüst boşluk döner', async () => {
  prisma.__seed('edgeApiKey', [{ id: 'k1', tenantId: 't1', keyHash: hashEdgeApiKey(ANAHTAR), label: 't', revokedAt: null }]);
  const r = await cagir('okami_visibility', { tenantId: 't1' }, { rawKey: ANAHTAR });
  assert.equal(r.result.structuredContent.score, null);
  assert.equal(r.result.structuredContent.olculdu, false);
});

test('⚠️ MALİYET KAPISI: tenant araçları tarama saymıyor, geo_audit sayıyor', () => {
  const istek = (name) => ({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name } });
  assert.equal(pahaliIstekMi(istek('geo_audit')), true);
  assert.equal(pahaliIstekMi(istek('okami_visibility')), false);
  assert.equal(pahaliIstekMi(istek('okami_findings')), false);
});
