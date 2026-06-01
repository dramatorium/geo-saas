/**
 * GEO SaaS — Edge Injection Worker (Cloudflare)
 *
 * Müşterinin Cloudflare edge'inde çalışır. Her isteği yakalar, origin'den
 * gerçek HTML'i alır ve GEO şemasını <head>'e HTMLRewriter ile AKIŞ HALİNDE
 * enjekte eder. Asset'leri çekirdek API'mizden (Prisma AssetCache + Redis)
 * güvenli şekilde çeker: tenant-scoped x-edge-key ile. Eski x-edge-secret
 * fallback'i geriye uyumluluk için korunur.
 *
 * Kurulum (wrangler.toml + secret):
 *   ASSETS_API  = https://api.geosaas.io     (vars)
 *   TENANT_ID   = <tenant cuid>              (vars)
 *   EDGE_KEY    = ...                        (secret: wrangler secret put EDGE_KEY)
 *   EDGE_SECRET = ...                        (legacy fallback)
 * Deploy: `wrangler deploy` -> route'u müşterinin alan adına bağla.
 */

const ASSET_TTL_SECONDS = 300;

function edgeAuthHeaders(env) {
  if (env.EDGE_KEY) return { 'x-edge-key': env.EDGE_KEY };
  return { 'x-edge-secret': env.EDGE_SECRET };
}

/** Asset'leri güvenli çekirdek API'den çeker; edge cache'inde tutar. */
async function getAssets(env) {
  const assetUrl = `${env.ASSETS_API}/api/edge/assets/${env.TENANT_ID}`;
  const cacheKey = new Request(assetUrl);
  const cache = caches.default;

  const cached = await cache.match(cacheKey);
  if (cached) {
    return cached.json();
  }

  const res = await fetch(assetUrl, {
    headers: edgeAuthHeaders(env),
  });
  if (!res.ok) return null;

  const body = await res.text();
  const toCache = new Response(body, {
    headers: {
      'content-type': 'application/json',
      'Cache-Control': `max-age=${ASSET_TTL_SECONDS}`,
    },
  });
  await cache.put(cacheKey, toCache.clone());
  return JSON.parse(body);
}

/** Semantik llms.txt'i (Markdown) çekirdek API'den çeker; edge cache'inde tutar. */
async function getLlmsTxt(env) {
  const llmsUrl = `${env.ASSETS_API}/api/v1/edge/llms-txt/${env.TENANT_ID}`;
  const cacheKey = new Request(llmsUrl);
  const cache = caches.default;

  const cached = await cache.match(cacheKey);
  if (cached) return cached.text();

  const res = await fetch(llmsUrl, { headers: edgeAuthHeaders(env) });
  if (!res.ok) return null;

  const body = await res.text();
  const toCache = new Response(body, {
    headers: { 'content-type': 'text/markdown; charset=utf-8', 'Cache-Control': `max-age=${ASSET_TTL_SECONDS}` },
  });
  await cache.put(cacheKey, toCache.clone());
  return body;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // ── ROUTER (fetch handler'ının EN ÜSTÜ) ─────────────────────────────
    // Path A (AI YOLU): /llms.txt veya /.well-known/llms.txt -> semantik
    //   markdown doğrudan döndürülür; orijinal site İŞLENMEZ.
    if (url.pathname === '/llms.txt' || url.pathname === '/.well-known/llms.txt') {
      const markdown = await getLlmsTxt(env);
      if (markdown == null) {
        return new Response('llms.txt not configured', { status: 502 });
      }
      return new Response(markdown, {
        headers: { 'content-type': 'text/markdown; charset=utf-8' },
      });
    }

    // Path B (İNSAN YOLU — MEVCUT HTMLRewriter MANTIĞI, DEĞİŞMEDİ):
    // diğer her şey origin'den çekilir ve JSON-LD <head>'e enjekte edilir.
    const originResponse = await fetch(request);
    const contentType = originResponse.headers.get('content-type') || '';
    if (!contentType.includes('text/html')) {
      return originResponse;
    }

    const assets = await getAssets(env);
    if (!assets || !assets.scriptBlock) {
      return originResponse; // asset yoksa orijinali ASLA bozma
    }

    // 3) HTMLRewriter ile <head>'e akış halinde enjekte et.
    return new HTMLRewriter()
      .on('head', {
        element(head) {
          head.append(assets.scriptBlock, { html: true });
          head.append(
            '<link rel="alternate" type="text/markdown" href="/llms.txt" title="llms.txt">',
            { html: true }
          );
        },
      })
      .transform(originResponse);
  },
};
