/**
 * Cloudflare Injection Worker — ARIZA AÇIK-DEVRE (fail-open) davranışı.
 *
 * Bu Worker müşterinin edge'inde HER isteği karşılar. Fırlatan bir istisna
 * Cloudflare'in **1101 Worker hata sayfasına** dönüşür — yani bizim API'miz
 * ulaşılamaz olduğunda MÜŞTERİNİN SİTESİ KOMPLE ÇÖKER.
 *
 * Bulunduğu hâl (2026-08-01, otomatik vardiya): `getAssets` yalnız `!res.ok`
 * durumunu ele alıyordu; FIRLATAN yollar açıktı — API'ye hiç ulaşılamaması
 * (DNS/bağlantı hatası), `cache.match`/`cache.put`, ve bozuk gövdede
 * `JSON.parse`. Worker'ın kendi yorumu "asset yoksa orijinali ASLA bozma"
 * diyordu ama bu söz yalnız HTTP-hata yolunda tutuluyordu.
 *
 * Mevcut `edge-injector-beacons.test.js` worker'ı METİN olarak eşleştiriyor;
 * bu dosya onu GERÇEKTEN ÇAĞIRIR (worker'ın hiç import'u yok → global'ler
 * taklit edilerek çalıştırılabiliyor).
 */

import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../workers/geo-inject-worker.js';

const ORIGIN_HTML = '<html><head></head><body>orijinal sayfa</body></html>';
const ENV = { ASSETS_API: 'https://api.example.test', TENANT_ID: 'tnt_1', EDGE_KEY: 'k' };
const CTX = { waitUntil: () => {} };

let realFetch;
let rewriterCalls;

function htmlRequest(url = 'https://musteri.test/sayfa') {
  return new Request(url, { headers: { accept: 'text/html' } });
}

/** İstek yolunu sınıflandırıp yanıt üreten fetch taklidi. */
function installFetch({ assets }) {
  globalThis.fetch = async (input) => {
    const url = typeof input === 'string' ? input : input.url;
    if (url.includes('/api/edge/assets/') || url.includes('/edge/llms-txt/')) return assets();
    if (url.includes('/edge/crawl/') || url.includes('/edge/visit/')) return new Response('{}');
    return new Response(ORIGIN_HTML, { headers: { 'content-type': 'text/html; charset=utf-8' } });
  };
}

beforeEach(() => {
  realFetch = globalThis.fetch;
  rewriterCalls = 0;
  globalThis.caches = {
    default: { match: async () => undefined, put: async () => {} },
  };
  globalThis.HTMLRewriter = class {
    on() { return this; }
    transform(res) { rewriterCalls += 1; return new Response('ENJEKTE EDİLDİ', res); }
  };
});

afterEach(() => {
  globalThis.fetch = realFetch;
  delete globalThis.caches;
  delete globalThis.HTMLRewriter;
});

test('asset API ULAŞILAMAZ (fetch fırlatıyor) → ziyaretçi orijinal sayfayı görür', async () => {
  installFetch({ assets: () => { throw new TypeError('fetch failed'); } });

  const res = await worker.fetch(htmlRequest(), ENV, CTX);

  assert.equal(res.status, 200);
  assert.equal(await res.text(), ORIGIN_HTML, 'origin gövdesi bozulmadan dönmeli');
  assert.equal(rewriterCalls, 0, 'asset yokken enjeksiyon denenmemeli');
});

test('asset API BOZUK JSON döndürüyor → ziyaretçi orijinal sayfayı görür', async () => {
  installFetch({ assets: async () => new Response('<html>proxy hata sayfası</html>', { status: 200 }) });

  const res = await worker.fetch(htmlRequest(), ENV, CTX);

  assert.equal(res.status, 200);
  assert.equal(await res.text(), ORIGIN_HTML);
});

test('cache katmanı fırlatıyor → ziyaretçi orijinal sayfayı görür', async () => {
  globalThis.caches = {
    default: { match: async () => { throw new Error('cache patladı'); }, put: async () => {} },
  };
  installFetch({ assets: async () => new Response(JSON.stringify({ scriptBlock: '<script></script>' })) });

  const res = await worker.fetch(htmlRequest(), ENV, CTX);

  assert.equal(res.status, 200);
  assert.equal(await res.text(), ORIGIN_HTML);
});

test('asset API 500 dönüyor → ziyaretçi orijinal sayfayı görür (eskiden de böyleydi)', async () => {
  installFetch({ assets: async () => new Response('bozuk', { status: 500 }) });

  const res = await worker.fetch(htmlRequest(), ENV, CTX);

  assert.equal(await res.text(), ORIGIN_HTML);
});

test('MUTLU YOL: asset geçerliyse enjeksiyon gerçekten çalışır (fail-open aşırı geniş değil)', async () => {
  installFetch({
    assets: async () => new Response(JSON.stringify({ scriptBlock: '<script type="application/ld+json">{}</script>' })),
  });

  const res = await worker.fetch(htmlRequest(), ENV, CTX);

  assert.equal(rewriterCalls, 1, 'geçerli asset varken HTMLRewriter çalışmalı');
  assert.equal(await res.text(), 'ENJEKTE EDİLDİ');
});

test('HTML olmayan yanıt origin\'den olduğu gibi geçer (asset hiç istenmez)', async () => {
  let assetHits = 0;
  globalThis.fetch = async (input) => {
    const url = typeof input === 'string' ? input : input.url;
    if (url.includes('/api/edge/assets/')) { assetHits += 1; return new Response('{}'); }
    return new Response('body{}', { headers: { 'content-type': 'text/css' } });
  };

  const res = await worker.fetch(htmlRequest('https://musteri.test/stil.css'), ENV, CTX);

  assert.equal(await res.text(), 'body{}');
  assert.equal(assetHits, 0, 'HTML olmayan yanıtta asset çağrısı yapılmamalı');
  assert.equal(rewriterCalls, 0);
});

test('llms.txt yolu: API ulaşılamazsa 1101 değil, kontrollü 502', async () => {
  installFetch({ assets: () => { throw new TypeError('fetch failed'); } });

  const res = await worker.fetch(htmlRequest('https://musteri.test/llms.txt'), ENV, CTX);

  assert.equal(res.status, 502);
  assert.match(await res.text(), /not configured/i);
});
