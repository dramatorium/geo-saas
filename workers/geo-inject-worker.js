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
 * "Bu tenant icin llms.txt icerigi YOK" isareti.
 *
 * ⚠️⚠️ 404 ile AG HATASI AYRI SEYLER (08-17 hata duzeltmesi). Eskiden ikisi de
 *    `null` donuyordu ve cagiran ikisine de 502 basiyordu. Iki sonucu birden
 *    kiriyordu:
 *      • Musterinin KENDI elle yazdigi /llms.txt dosyasi erisilemez hale
 *        geliyordu (bu yol router'in en ustunde, origin'e hic gidilmiyor).
 *      • Icerigi henuz uretilmemis yeni musteride ziyaretci/bot 404 yerine 502
 *        goruyordu: "bu sitede yok" degil "bu sitede ARIZA var" sinyali.
 *    Bu dosyanin her yerinde tekrarlanan soz "asset yoksa orijinali ASLA bozma";
 *    bu yolda tutulmuyordu. `getPageSeo`'nun aciklamasi zaten dogru kurali
 *    yaziyor: "404 HATA DEGIL, bu sayfa icin icerik yok demek."
 *    502 yalnizca "bizim API'miz VAR ama bozuk" icin anlamli.
 */
const LLMS_ICERIK_YOK = Symbol('llms-icerik-yok');

/**
 * Semantik llms.txt'i (Markdown) çekirdek API'den çeker; edge cache'inde tutar.
 * ASLA FIRLATMAZ (bkz. getAssets gerekçesi).
 * Donus: markdown metni | LLMS_ICERIK_YOK (404) | null (ariza -> 502).
 */
async function getLlmsTxt(env) {
  try {
    const llmsUrl = `${env.ASSETS_API}/api/v1/edge/llms-txt/${env.TENANT_ID}`;
    const cacheKey = new Request(llmsUrl);
    const cache = caches.default;

    const cached = await cache.match(cacheKey);
    if (cached) return await cached.text();

    const res = await fetch(llmsUrl, { headers: edgeAuthHeaders(env) });
    // ⚠️ 404 = "icerik yok" (origin'e devret); diger hatalar = ariza (502).
    if (res.status === 404) return LLMS_ICERIK_YOK;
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

/**
 * SAYFA seviyesinde Studio içeriği (Okami Cloud Content Studio).
 *
 * ⚠️ ASLA FIRLATMAZ — `getAssets` ile aynı gerekçe: bu Worker müşterinin
 *    edge'inde HER isteği karşılıyor, fırlatan bir istisna Cloudflare 1101
 *    hata sayfasına dönüşür ve MÜŞTERİNİN SİTESİ KOMPLE ÇÖKER.
 * ⚠️ 404 HATA DEĞİL, "bu sayfa için içerik yok" demek. O durumda orijinal
 *    sayfaya hiç dokunmuyoruz.
 */
async function getPageSeo(env, pathname) {
  try {
    const pageUrl = `${env.ASSETS_API}/api/v1/edge/page/${env.TENANT_ID}?path=${encodeURIComponent(pathname)}`;
    const cacheKey = new Request(pageUrl);
    const cache = caches.default;

    const cached = await cache.match(cacheKey);
    if (cached) return await cached.json();

    const res = await fetch(pageUrl, { headers: edgeAuthHeaders(env) });
    if (res.status === 404) {
      // Negatif sonucu da önbelleğe alıyoruz: Studio içeriği olmayan sayfalar
      // (çoğunluk) her istekte API'ye gitmesin.
      const empty = new Response(JSON.stringify({ found: false }), {
        headers: { 'content-type': 'application/json', 'Cache-Control': `max-age=${ASSET_TTL_SECONDS}` },
      });
      await cache.put(cacheKey, empty.clone());
      return { found: false };
    }
    if (!res.ok) return null;

    const body = await res.text();
    const toCache = new Response(body, {
      headers: { 'content-type': 'application/json', 'Cache-Control': `max-age=${ASSET_TTL_SECONDS}` },
    });
    await cache.put(cacheKey, toCache.clone());
    return JSON.parse(body);
  } catch {
    return null;
  }
}

/** HTML özniteliği için kaçış (Worker tarafında ayrı bir bağımlılık yok). */
function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * `robots` etiketinin icerigi.
 *
 * ⚠️⚠️ SADECE ACIK `false` "noindex/nofollow" URETIR. Alan hic gelmemisse
 *    (eski bir manifest, kismi bir govde) dogru okuma "dizine acik"tir;
 *    `deger ? 'index' : 'noindex'` yazmak eksik bir alan yuzunden musterinin
 *    sayfasini SESSIZCE dizin disi birakirdi. Iki yonlu hatanin maliyeti esit
 *    degil: yanlislikla noindex basmak trafigi sifirlar.
 *    `normalizeSeo` bu iki alani zaten her zaman boolean birakiyor, yani
 *    normal yolda iki yazim ayni sonucu verir; fark yalnizca bozuk girdide.
 */
function robotsIcerigi(seo) {
  const index = seo?.robotsIndex === false ? 'noindex' : 'index';
  const follow = seo?.robotsFollow === false ? 'nofollow' : 'follow';
  return `${index}, ${follow}`;
}

/**
 * Studio SEO alanlarını sayfaya uygular.
 *
 * ⚠️⚠️ VAR OLAN ETİKET DEĞİŞTİRİLİR, İKİNCİSİ EKLENMEZ. İki `<title>` ya da iki
 *    canonical bırakmak, hiç dokunmamaktan KÖTÜDÜR: arama motorları hangisini
 *    okuyacağını kendi seçer ve sonuç öngörülemez olur. Bu yüzden gördüğümüz
 *    etiketi güncelliyoruz, görmediğimizi `</head>` kapanırken bir kez ekliyoruz.
 */
function applyPageSeo(rewriter, seo) {
  const seen = { title: false, description: false, canonical: false, ogTitle: false, ogDescription: false, ogImage: false, twitterCard: false, robots: false };

  if (seo.title) {
    rewriter.on('title', {
      element(el) { seen.title = true; el.setInnerContent(seo.title); },
    });
  }
  /* ⚠️⚠️ MEVCUT `robots` ETIKETI DE GUNCELLENIYOR (08-17 duzeltmesi). Yalnizca
     `onEndTag`te yeni etiket basmak yetmez: origin sayfasinin kendi
     `<meta name="robots">` etiketi oldugu gibi kaliyor ve sayfada IKI TANE
     robots etiketi olusuyordu. Diger alanlarda zaten "gordugunu guncelle,
     gormedigini bir kez ekle" kalibi var; robots atlanmisti.
     ⚠️⚠️ KOSUL KALDIRILDI (08-28 duzeltmesi). Etiket eskiden YALNIZ `noindex`
        ya da `nofollow` istendiginde yaziliyordu. "Dizine alinsin" (varsayilan)
        durumunda origin sayfasinin KENDI `noindex` etiketine hic
        dokunulmuyordu: musterinin temasindan/staging'inden kalma bir
        `noindex` varsa panel "dagitildi" diyor, sayfa HALA dizin disi
        kaliyordu. Ustelik `liveVerifier` canli sayfadan `robotsIndex` okuyup
        her turda kalici `mismatch` yaziyordu, yani sistem kendi ciktisini
        dogrulayamiyordu. Manuel export (`manualConnector.buildMetaBlock`) ve
        WP eklentisi bu etiketi KOSULSUZ basiyor; ayni urun vaadinin hedefe
        gore farkli sonuc vermesi 08-17'de zaten bir kez isirmisti (o turda
        etiketin ADI duzeltilmis, KOSULU duzeltilmemisti). */
  const robotsDegeri = robotsIcerigi(seo);
  rewriter.on('meta[name="robots"]', {
    element(el) { seen.robots = true; el.setAttribute('content', robotsDegeri); },
  });
  if (seo.metaDescription) {
    rewriter.on('meta[name="description"]', {
      element(el) { seen.description = true; el.setAttribute('content', seo.metaDescription); },
    });
  }
  if (seo.canonicalUrl) {
    rewriter.on('link[rel="canonical"]', {
      element(el) { seen.canonical = true; el.setAttribute('href', seo.canonicalUrl); },
    });
  }
  if (seo.ogTitle) {
    rewriter.on('meta[property="og:title"]', {
      element(el) { seen.ogTitle = true; el.setAttribute('content', seo.ogTitle); },
    });
  }
  if (seo.ogDescription) {
    rewriter.on('meta[property="og:description"]', {
      element(el) { seen.ogDescription = true; el.setAttribute('content', seo.ogDescription); },
    });
  }
  if (seo.ogImageUrl) {
    rewriter.on('meta[property="og:image"]', {
      element(el) { seen.ogImage = true; el.setAttribute('content', seo.ogImageUrl); },
    });
  }
  if (seo.twitterCard) {
    rewriter.on('meta[name="twitter:card"]', {
      element(el) { seen.twitterCard = true; el.setAttribute('content', seo.twitterCard); },
    });
  }

  rewriter.on('head', {
    element(head) {
      // `</head>` kapanırken: gördüğümüz etiketler zaten güncellendi, YALNIZ
      // eksik olanlar ekleniyor. onEndTag kullanılıyor çünkü bir etiketin
      // olmadığına ancak head bittiğinde emin olabiliriz.
      head.onEndTag((end) => {
        const parts = [];
        if (seo.title && !seen.title) parts.push(`<title>${esc(seo.title)}</title>`);
        if (seo.metaDescription && !seen.description) parts.push(`<meta name="description" content="${esc(seo.metaDescription)}">`);
        if (seo.canonicalUrl && !seen.canonical) parts.push(`<link rel="canonical" href="${esc(seo.canonicalUrl)}">`);
        if (seo.ogTitle && !seen.ogTitle) parts.push(`<meta property="og:title" content="${esc(seo.ogTitle)}">`);
        if (seo.ogDescription && !seen.ogDescription) parts.push(`<meta property="og:description" content="${esc(seo.ogDescription)}">`);
        if (seo.ogImageUrl && !seen.ogImage) parts.push(`<meta property="og:image" content="${esc(seo.ogImageUrl)}">`);
        if (seo.twitterCard && !seen.twitterCard) parts.push(`<meta name="twitter:card" content="${esc(seo.twitterCard)}">`);

        /* ⚠️⚠️ GERÇEK `robots` ADI (08-17 hata düzeltmesi). Eskiden
           `okami-robots` basılıyordu ve bunu HİÇBİR arama motoru okumuyor:
           kullanıcı Studio'da "dizine alma" dediği hâlde sayfası dizine açık
           kalıyordu. Üç connector, iki davranış: WordPress eklentisi ve manuel
           export gerçek `robots` basarken yalnız EDGE basmıyordu, yani aynı
           ürün vaadi hedefe göre farklı sonuç veriyordu.
           ⚠️ Ayrıca `liveVerifier` canlı sayfadan `meta[name="robots"]` okuyor
              ve `robotsIndex` her zaman karşılaştırılıyor (normalizeSeo bu alanı
              hiç null bırakmıyor). Yanlış adla basıldığı sürece EDGE dağıtımları
              kalıcı olarak `robotsIndex: mismatch` raporluyordu.
           ⚠️⚠️ KOSUL KALDIRILDI (08-28): "index, follow" da BASILIYOR, cunku
              sessiz kalmak origin'in kendi `noindex` etiketini oldugu gibi
              birakmak demekti (bkz. yukaridaki uzun not). Diger alanlarla ayni
              kalip: gordugunu guncelle, gormedigini bir kez ekle. */
        if (!seen.robots) {
          parts.push(`<meta name="robots" content="${esc(robotsIcerigi(seo))}">`);
        }

        if (seo.schemaJson) {
          // `</script>` kırılıyor: kırılmazsa script erken kapanır ve kalan JSON
          // sayfaya HTML olarak düşer (JSON-LD üzerinden XSS'in klasik yolu).
          const json = JSON.stringify(seo.schemaJson).replace(/<\/(script)/gi, '<\\/$1');
          parts.push(`<script type="application/ld+json">${json}</script>`);
        }

        if (parts.length) end.before(parts.join(''), { html: true });
      });
    },
  });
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
      // Icerik yoksa origin ne diyorsa o: musterinin kendi dosyasi olabilir.
      if (markdown === LLMS_ICERIK_YOK) return fetch(request);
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

    // İKİ KATMAN, İKİSİ DE OPSİYONEL:
    //   site-geneli varlıklar (JSON-LD + llms.txt bağlantısı)  → getAssets
    //   SAYFA seviyesinde Studio SEO alanları                  → getPageSeo
    // İkisi de yoksa orijinal yanıt DOKUNULMADAN döner.
    const [assets, page] = await Promise.all([getAssets(env), getPageSeo(env, url.pathname)]);

    const hasSiteAssets = Boolean(assets && assets.scriptBlock);
    const hasPageSeo = Boolean(page && page.found && page.seo);
    if (!hasSiteAssets && !hasPageSeo) {
      return originResponse; // içerik yoksa orijinali ASLA bozma
    }

    // 3) HTMLRewriter ile akış halinde uygula.
    // try/catch: kurulum patlasa bile ziyaretçi orijinal sayfayı görür.
    // Aynı ilke: bizim eklediğimiz hiçbir şey müşterinin sitesini düşüremez.
    try {
      const rewriter = new HTMLRewriter();

      if (hasSiteAssets) {
        rewriter.on('head', {
          element(head) {
            head.append(assets.scriptBlock, { html: true });
            head.append(
              '<link rel="alternate" type="text/markdown" href="/llms.txt" title="llms.txt">',
              { html: true }
            );
          },
        });
      }

      // ⚠️ SAYFA ALANLARI SİTE VARLIKLARINDAN SONRA uygulanıyor: sayfa
      //    seviyesindeki onaylanmış revision, site geneli varsayılanı EZER.
      //    Ters sıra, tek tek onaylanmış sayfa başlıklarının site geneli
      //    şablonla geri alınmasına yol açardı.
      if (hasPageSeo) applyPageSeo(rewriter, page.seo);

      return rewriter.transform(originResponse);
    } catch {
      return originResponse;
    }
  },
};
