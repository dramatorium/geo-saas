/**
 * Okami — Edge Injection Worker (Cloudflare)
 *
 * Müşterinin Cloudflare edge'inde çalışır. Her isteği yakalar, origin'den
 * gerçek HTML'i alır ve GEO şemasını <head>'e HTMLRewriter ile AKIŞ HALİNDE
 * enjekte eder. Asset'leri çekirdek API'mizden (Prisma AssetCache + Redis)
 * güvenli şekilde çeker: yalnız tenant-scoped x-edge-key ile.
 *
 * Kurulum (wrangler.toml + secret):
 *   ASSETS_API  = https://api.geosaas.io     (vars)
 *   TENANT_ID   = <tenant cuid>              (vars)
 *   EDGE_KEY    = ...                        (secret: wrangler secret put EDGE_KEY)
 * Deploy: `wrangler deploy` -> route'u müşterinin alan adına bağla.
 */

const ASSET_TTL_SECONDS = 300;

function edgeAuthHeaders(env) {
  return { 'x-edge-key': env.EDGE_KEY || '' };
}

/**
 * Asset'leri güvenli çekirdek API'den çeker; edge cache'inde tutar.
 *
 * ⚠️ ASLA FIRLATMAZ — her hata `null` döner ("asset yok" ile aynı anlam).
 * Eskiden `!res.ok` kontrolü vardı ama FIRLATAN yollar açıktı: API'ye hiç
 * ulaşılamaması (DNS/bağlantı hatası), `cache.match`/`cache.put`, ve bozuk
 * gövdede `JSON.parse`. Bu Worker müşterinin edge'inde HER isteği karşılıyor;
 * fırlatan bir istisna Cloudflare'in 1101 hata sayfasına dönüşür → API'miz
 * ulaşılamaz olduğunda MÜŞTERİNİN SİTESİ KOMPLE ÇÖKERDİ. Aşağıdaki çağıran
 * "asset yoksa orijinali ASLA bozma" diyor; bu try/catch o sözü fırlatma
 * yolunda da tutar.
 */
async function getAssets(env) {
  try {
    const assetUrl = `${env.ASSETS_API}/api/edge/assets/${env.TENANT_ID}`;
    const cacheKey = new Request(assetUrl);
    const cache = caches.default;

    const cached = await cache.match(cacheKey);
    if (cached) {
      return await cached.json();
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
  } catch {
    return null; // ağ / cache / JSON hatası → asset yok; ziyaretçiye yansımaz
  }
}

/**
 * Semantik llms.txt'i (Markdown) çekirdek API'den çeker; edge cache'inde tutar.
 * ASLA FIRLATMAZ (bkz. getAssets gerekçesi) — hata `null` döner, çağıran 502 verir.
 */
async function getLlmsTxt(env) {
  try {
    const llmsUrl = `${env.ASSETS_API}/api/v1/edge/llms-txt/${env.TENANT_ID}`;
    const cacheKey = new Request(llmsUrl);
    const cache = caches.default;

    const cached = await cache.match(cacheKey);
    if (cached) return await cached.text();

    const res = await fetch(llmsUrl, { headers: edgeAuthHeaders(env) });
    if (!res.ok) return null;

    const body = await res.text();
    const toCache = new Response(body, {
      headers: { 'content-type': 'text/markdown; charset=utf-8', 'Cache-Control': `max-age=${ASSET_TTL_SECONDS}` },
    });
    await cache.put(cacheKey, toCache.clone());
    return body;
  } catch {
    return null;
  }
}

// ── AI trafiği beacon'ları (WP eklentisiyle parite: crawl izleme + ziyaret atfı) ──
// UA/Referer ÖN-FİLTRESİ gereksiz beacon volume'unu önler; sunucu KESİN sınıflandırır
// (worker yalnız aday gönderir). Tümü non-blocking (ctx.waitUntil) → yanıtı geciktirmez.
const AI_BOT_TOKENS = [
  'gptbot', 'oai-searchbot', 'chatgpt-user', 'claudebot', 'claude-user', 'claude-web',
  'anthropic-ai', 'perplexitybot', 'perplexity-user', 'google-extended', 'applebot-extended',
  'meta-externalagent', 'facebookbot', 'bytespider', 'ccbot', 'amazonbot', 'youbot',
  'cohere-ai', 'diffbot',
];
const AI_REFERRER_HOSTS = [
  'chatgpt.com', 'chat.openai.com', 'perplexity.ai', 'gemini.google.com', 'claude.ai',
  'copilot.microsoft.com', 'chat.deepseek.com', 'chat.mistral.ai', 'grok.com', 'you.com', 'poe.com',
];

function refHost(ref) {
  try {
    const h = new URL(ref).hostname.toLowerCase();
    return h.startsWith('www.') ? h.slice(4) : h;
  } catch {
    return '';
  }
}

function sendBeacon(env, kind, path, extra) {
  // Hata yutulur: beacon ASLA sayfayı/yanıtı etkilemez.
  return fetch(`${env.ASSETS_API}/api/v1/edge/${kind}/${env.TENANT_ID}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-edge-key': env.EDGE_KEY || '' },
    body: JSON.stringify({ path, ...extra }),
  }).catch(() => {});
}

/** AI tarayıcı (crawl) + AI-kaynaklı ziyaret (visit) beacon'larını non-blocking gönderir. */
function reportAiTraffic(request, env, ctx, url) {
  if (!ctx) return;
  const ua = request.headers.get('user-agent') || '';
  const uaL = ua.toLowerCase();
  if (ua && AI_BOT_TOKENS.some((t) => uaL.includes(t))) {
    ctx.waitUntil(sendBeacon(env, 'crawl', url.pathname, { userAgent: ua }));
  }
  const ref = request.headers.get('referer') || '';
  if (ref && request.method === 'GET' && (request.headers.get('accept') || '').includes('text/html')) {
    const rh = refHost(ref);
    if (rh && AI_REFERRER_HOSTS.some((h) => rh === h || rh.endsWith(`.${h}`))) {
      ctx.waitUntil(sendBeacon(env, 'visit', url.pathname, { referrer: ref }));
    }
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // AI trafiği beacon'ları (non-blocking, ön-filtreli) — yanıt yolunu etkilemez.
    reportAiTraffic(request, env, ctx, url);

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
    // try/catch: enjeksiyon kurulumu patlasa bile ziyaretçi orijinal sayfayı görür.
    // Aynı ilke: bizim eklediğimiz hiçbir şey müşterinin sitesini düşüremez.
    try {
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
    } catch {
      return originResponse;
    }
  },
};
