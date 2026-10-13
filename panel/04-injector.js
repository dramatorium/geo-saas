/* ═══════════ PANEL KAYNAĞI · PARÇA 4/9 · INJECTOR ═══════════
   Injector kurulum ŞABLONLARI: Cloudflare Worker / wrangler.toml / PHP, snippet ve dosya indirmeleri.

   ⚠️⚠️ BU DOSYA TEK BAŞINA SERVİS EDİLMİYOR. `panel/` altındaki dokuz parça
      sunucu açılışında SIRAYLA birleştirilip tek adresten veriliyor:
      `/app.js`. Birleştirme `server.js` -> `PANEL_PARCALARI` listesinde.
      Tarayıcıya giden dosya bölünmeden önceki `public/app.js` ile birebir
      aynı; bölme yalnız KAYNAĞI okunur kılmak için.

   ⚠️⚠️ SIRA ANLAMLI, DOSYA ADINDAKİ NUMARA SÜS DEĞİL. Parçalar tek bir küresel
      kapsamı paylaşıyor (import/export YOK) ve dosyanın en sonundaki açılış
      bloğu (`route()`, `sadeDogrulamaKur()`) her şeyin tanımlı olmasına
      güveniyor. Yeni parça eklersen numarayı ve `server.js` listesini
      birlikte güncelle; nöbetçi test ikisinin eşleştiğini kolluyor.

   ⚠️ KLASÖR `public/` ALTINDA DEĞİL, BİLEREK: `express.static` orayı olduğu
      gibi yayınlıyor; parçalar public'te olsaydı aynı kaynak ikinci bir
      adresten de (robots'ta yasaklanmamış hâlde) okunabilirdi.
*/
/* ⚠️ 08-19 ÖLÜ KOD TEMİZLİĞİ: bu dosyanın YARISI silindi.
   Silinenler `renderTenant` zincirine bağlıydı ve `route()` o ekranı hiç
   çağırmıyordu: `coachingPanel`, `assetBadge`, `injectorSetupPanel`,
   `valueRow`, `aiSetupPrompt(Box)`, `installPanel`, `keyStatus`,
   `renderEdgeKeys`, `setInstallTab`.
   ⚠️⚠️ KALANLAR CANLI, SİLME: `fileSlug`, `cloudflareWorkerTemplate`,
      `wranglerTomlTemplate`, `manualPhpTemplate`, `manualEndpointsTemplate`,
      `registerInstallDownloads`, `installSnippet` Kurulum ekranını besliyor
      (`06-veri.js` -> `renderSetupCode`, `07-admin.js` -> `setupIndirmeleriniYaz`).
      Ölçüm: bunlar silinseydi Kurulum ekranı çöker. */

/* ——— KURULUM ŞABLONLARINDAKİ API ADRESİ ———
   ⚠️⚠️ ÖNCE `location.origin` İDİ VE DEMODA SIZIYORDU (2026-10-02 kullanıcı
      bulgusu). `/demo` gerçek panelin kendisi olduğu için Kurulum ekranı da
      çiziliyor ve şablonlara tarayıcının adresi yazılıyordu: yerelde
      `http://localhost:3000`, yani demoyu açan ziyaretçi kendi bilgisayarının
      adresini kurulum talimatı diye görüyordu.
   ⚠️ ADRES GİZLENMEDİ, DÜZELTİLDİ. Gizlemek yanlış olurdu: `wrangler.toml`
      içindeki `ASSETS_API` ve beacon `curl` satırları o adres olmadan
      çalışmıyor, yani müşteri kopyaladığı şeyi kullanamazdı.
   ⚠️ DEMODA CANLI ADRES YAZILIYOR: demo bir vitrin, oradaki talimat gerçek
      kurulumun nasıl göründüğünü anlatmalı. Gerçek hesapta hiçbir şey
      değişmiyor (yine `location.origin`), yani canlı müşteri kendi eriştiği
      adresi görmeye devam ediyor.
   ⚠️ SABİT ADRES BURADA TEK YERDE: ikinci bir yere yazma. Alan adı 07-29'da
      bir kez taşındı (`api.ogrehub.com` -> `www.okamihub.com`) ve o tür bir
      taşımada kopyalanmış adres sessizce geride kalır. */
const CANLI_API_ADRESI = 'https://www.okamihub.com';
function kurulumApiAdresi(){
  /* `typeof` kalkanı `00-cekirdek.js`teki kalıbın aynısı: `demoKipi` daha
     sonraki bir parçada tanımlı, bu fonksiyon ise yalnız ekran çizilirken
     (yani tüm parçalar yüklendikten sonra) çağrılıyor. */
  if (typeof demoKipi !== 'undefined' && demoKipi) return CANLI_API_ADRESI;
  return location.origin;
}

/* ⚠️ TÜRKÇE HARFLER ÖNCE LATİNLEŞTİRİLİYOR (08-14, tarayıcıda görüldü).
   Eski hâli `[^a-z0-9-]` ile hepsini siliyordu ve "Örnek Yapı" → "rnek-yap"
   çıkıyordu; bu ad hem indirilen dosyada hem kurulum snippet'indeki
   `wrangler deploy --config` satırında GÖRÜNÜYOR, yani müşteriye bozuk bir
   marka adı gösteriyorduk. `toLowerCase()` yerine `toLocaleLowerCase('tr')`
   kullanılmıyor: o "I" harfini noktasız "ı"ya çeviriyor ve tablo onu yine
   eleyecekti; önce harf harf eşleyip sonra düz küçültmek doğru sonucu veriyor. */
const SLUG_TR = { ç: 'c', ğ: 'g', ı: 'i', İ: 'i', ö: 'o', ş: 's', ü: 'u', Ç: 'c', Ğ: 'g', Ö: 'o', Ş: 's', Ü: 'u' };
function fileSlug(value) {
  return String(value || 'tenant')
    .replace(/[çğıİöşüÇĞÖŞÜ]/g, (c) => SLUG_TR[c] || c)
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'tenant';
}

function cloudflareWorkerTemplate() {
  return `/**
 * Okami Cloudflare Worker
 *
 * Kurulum:
 * 1. Bu dosyayi geo-saas-cloudflare-worker.js olarak kaydedin.
 * 2. wrangler.toml dosyasini ayni klasore koyun.
 * 3. wrangler secret put EDGE_KEY
 * 4. wrangler deploy
 */

const ASSET_TTL_SECONDS = 300;

function edgeAuthHeaders(env) {
  return env.EDGE_KEY ? { 'x-edge-key': env.EDGE_KEY } : {};
}

async function getAssets(env) {
  const assetUrl = \`\${env.ASSETS_API}/api/v1/edge/assets/\${env.TENANT_ID}\`;
  const cacheKey = new Request(assetUrl);
  const cache = caches.default;
  const cached = await cache.match(cacheKey);
  if (cached) return cached.json();

  const res = await fetch(assetUrl, { headers: edgeAuthHeaders(env) });
  if (!res.ok) return null;

  const body = await res.text();
  await cache.put(cacheKey, new Response(body, {
    headers: {
      'content-type': 'application/json',
      'Cache-Control': \`max-age=\${ASSET_TTL_SECONDS}\`,
    },
  }));
  return JSON.parse(body);
}

async function getLlmsTxt(env) {
  const llmsUrl = \`\${env.ASSETS_API}/api/v1/edge/llms-txt/\${env.TENANT_ID}\`;
  const cacheKey = new Request(llmsUrl);
  const cache = caches.default;
  const cached = await cache.match(cacheKey);
  if (cached) return cached.text();

  const res = await fetch(llmsUrl, { headers: edgeAuthHeaders(env) });
  if (!res.ok) return null;

  const body = await res.text();
  await cache.put(cacheKey, new Response(body, {
    headers: {
      'content-type': 'text/markdown; charset=utf-8',
      'Cache-Control': \`max-age=\${ASSET_TTL_SECONDS}\`,
    },
  }));
  return body;
}

// AI trafigi beacon'lari (WP eklentisiyle parite): crawl izleme + ziyaret atfi.
// UA/Referer on-filtresi gereksiz volume'u onler; sunucu KESIN siniflandirir.
// Tumu non-blocking (ctx.waitUntil) -> yanit yolunu geciktirmez, hata yutulur.
const AI_BOT_TOKENS = ['gptbot','oai-searchbot','chatgpt-user','claudebot','claude-user','claude-web','anthropic-ai','perplexitybot','perplexity-user','google-extended','applebot-extended','meta-externalagent','facebookbot','bytespider','ccbot','amazonbot','youbot','cohere-ai','diffbot'];
const AI_REFERRER_HOSTS = ['chatgpt.com','chat.openai.com','perplexity.ai','gemini.google.com','claude.ai','copilot.microsoft.com','chat.deepseek.com','chat.mistral.ai','grok.com','you.com','poe.com'];

function refHost(ref) {
  try { const h = new URL(ref).hostname.toLowerCase(); return h.indexOf('www.') === 0 ? h.slice(4) : h; } catch (e) { return ''; }
}

function sendBeacon(env, kind, path, extra) {
  return fetch(env.ASSETS_API + '/api/v1/edge/' + kind + '/' + env.TENANT_ID, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-edge-key': env.EDGE_KEY || '' },
    body: JSON.stringify(Object.assign({ path: path }, extra)),
  }).catch(function () {});
}

function reportAiTraffic(request, env, ctx, url) {
  if (!ctx) return;
  const ua = request.headers.get('user-agent') || '';
  const uaL = ua.toLowerCase();
  if (ua && AI_BOT_TOKENS.some(function (t) { return uaL.indexOf(t) !== -1; })) {
    ctx.waitUntil(sendBeacon(env, 'crawl', url.pathname, { userAgent: ua }));
  }
  const ref = request.headers.get('referer') || '';
  if (ref && request.method === 'GET' && (request.headers.get('accept') || '').indexOf('text/html') !== -1) {
    const rh = refHost(ref);
    if (rh && AI_REFERRER_HOSTS.some(function (h) { return rh === h || rh.endsWith('.' + h); })) {
      ctx.waitUntil(sendBeacon(env, 'visit', url.pathname, { referrer: ref }));
    }
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    reportAiTraffic(request, env, ctx, url);

    if (url.pathname === '/llms.txt' || url.pathname === '/.well-known/llms.txt') {
      const markdown = await getLlmsTxt(env);
      if (markdown == null) return new Response('llms.txt not configured', { status: 502 });
      return new Response(markdown, {
        headers: { 'content-type': 'text/markdown; charset=utf-8' },
      });
    }

    const originResponse = await fetch(request);
    const contentType = originResponse.headers.get('content-type') || '';
    if (!contentType.includes('text/html')) return originResponse;

    const assets = await getAssets(env);
    if (!assets || !assets.scriptBlock) return originResponse;

    // SEO meta (title/description/OG) YALNIZ ana sayfada uygulanir: uretilen meta
    // site-duzeyinde TEK oldugundan ic sayfalara basmak yinelenen baslik/aciklama
    // (kotu SEO) yaratir. Ic sayfalar yalniz JSON-LD + llms.txt alir.
    const isHome = url.pathname === '/' || url.pathname === '';
    const meta = isHome && assets.meta ? assets.meta : null;
    const ogBlock = isHome ? (assets.metaBlock || '') : '';
    const escAttr = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    let descFound = false;

    const rewriter = new HTMLRewriter()
      .on('head', {
        element(head) {
          head.append(assets.scriptBlock, { html: true });
          head.append('<link rel="alternate" type="text/markdown" href="/llms.txt" title="llms.txt">', { html: true });
          if (ogBlock) head.append(ogBlock, { html: true });
          head.onEndTag((end) => {
            if (meta && meta.description && !descFound) {
              end.before('<meta name="description" content="' + escAttr(meta.description) + '">', { html: true });
            }
          });
        },
      });

    if (meta && meta.title) {
      rewriter.on('title', { element(el) { el.setInnerContent(meta.title); } });
    }
    if (meta && meta.description) {
      rewriter.on('meta[name="description"]', {
        element(el) { el.setAttribute('content', meta.description); descFound = true; },
      });
    }

    return rewriter.transform(originResponse);
  },
};
`;
}

/* Worker dosyasının ADI TEK YERDE.
   ⚠️⚠️ ÖLÇÜLMÜŞ KUSUR (08-14): indirilen worker `geo-saas-cloudflare-worker-
      <slug>.js` adıyla iniyordu ama `wrangler.toml` `main = "geo-saas-
      cloudflare-worker.js"` diyordu. Yani iki dosyayı da indirip `wrangler
      deploy` diyen kullanıcı "main module not found" alıyordu; kurulum
      talimatının kendisi çalışmıyordu. Slug'ı atmak yerine tek kaynağa
      bağladık: aynı kullanıcı birden çok site kurabiliyor ve iki tenant'ın
      worker'ı aynı klasöre inince biri diğerini ezerdi. */
function cloudflareWorkerDosyaAdi(tenant) {
  return `geo-saas-cloudflare-worker-${fileSlug(tenant.name || tenant.id)}.js`;
}
function wranglerTomlDosyaAdi(tenant) {
  return `wrangler-${fileSlug(tenant.name || tenant.id)}.toml`;
}

function wranglerTomlTemplate(tenant, apiBase) {
  const name = `geo-saas-${fileSlug(tenant.name || tenant.id)}`;
  return `name = "${name}"
main = "${cloudflareWorkerDosyaAdi(tenant)}"
compatibility_date = "2026-06-05"

[vars]
ASSETS_API = "${apiBase}"
TENANT_ID = "${tenant.id}"

# Edge anahtarini secret olarak girin:
# wrangler secret put EDGE_KEY
`;
}

function manualPhpTemplate(tenant, apiBase) {
  return `<?php
/**
 * Okami manuel server-side enjeksiyon ornegi.
 *
 * Bu dosya bir tema include'u veya kendi backend katmaniniz icindir.
 * EDGE_KEY degerini client-side HTML'e acik etmeyin.
 */

$api_base  = '${apiBase}';
$tenant_id = '${tenant.id}';
$edge_key  = getenv('GEO_SAAS_EDGE_KEY') ?: '<panelden-olusturulan-edge-anahtari>';

function geo_saas_edge_get($url, $edge_key) {
    $ch = curl_init($url);
    curl_setopt_array($ch, array(
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 5,
        CURLOPT_HTTPHEADER => array('x-edge-key: ' . $edge_key),
    ));
    $body = curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    return $code === 200 ? $body : null;
}

// AI tarayici izleme + AI-kaynakli ziyaret atfi (WP eklentisiyle parite).
// En iyi caba: yalniz AI bot/referrer ile tetiklenir (cogu istek atlar), kisa timeout.
function geo_saas_beacon($url, $edge_key, $payload) {
    $ch = curl_init($url);
    curl_setopt_array($ch, array(
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 2,
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => json_encode($payload),
        CURLOPT_HTTPHEADER => array('content-type: application/json', 'x-edge-key: ' . $edge_key),
    ));
    curl_exec($ch);
    curl_close($ch);
}

$geo_ua   = isset($_SERVER['HTTP_USER_AGENT']) ? $_SERVER['HTTP_USER_AGENT'] : '';
$geo_ref  = isset($_SERVER['HTTP_REFERER']) ? $_SERVER['HTTP_REFERER'] : '';
$geo_path = isset($_SERVER['REQUEST_URI']) ? strtok($_SERVER['REQUEST_URI'], '?') : '/';
$geo_bot_tokens = array('gptbot','oai-searchbot','chatgpt-user','claudebot','claude-user','claude-web','anthropic-ai','perplexitybot','perplexity-user','google-extended','applebot-extended','meta-externalagent','facebookbot','bytespider','ccbot','amazonbot','youbot','cohere-ai','diffbot');
$geo_ref_hosts  = array('chatgpt.com','chat.openai.com','perplexity.ai','gemini.google.com','claude.ai','copilot.microsoft.com','chat.deepseek.com','chat.mistral.ai','grok.com','you.com','poe.com');

$geo_ua_l = strtolower($geo_ua);
if ($geo_ua_l !== '') {
    foreach ($geo_bot_tokens as $geo_t) {
        if (strpos($geo_ua_l, $geo_t) !== false) {
            geo_saas_beacon($api_base . '/api/v1/edge/crawl/' . rawurlencode($tenant_id), $edge_key, array('userAgent' => $geo_ua, 'path' => $geo_path));
            break;
        }
    }
}
if ($geo_ref !== '') {
    $geo_rh = strtolower((string) parse_url($geo_ref, PHP_URL_HOST));
    if (strpos($geo_rh, 'www.') === 0) { $geo_rh = substr($geo_rh, 4); }
    foreach ($geo_ref_hosts as $geo_h) {
        if ($geo_rh === $geo_h || substr($geo_rh, -(strlen($geo_h) + 1)) === '.' . $geo_h) {
            geo_saas_beacon($api_base . '/api/v1/edge/visit/' . rawurlencode($tenant_id), $edge_key, array('referrer' => $geo_ref, 'path' => $geo_path));
            break;
        }
    }
}

$assets_json = geo_saas_edge_get($api_base . '/api/v1/edge/assets/' . rawurlencode($tenant_id), $edge_key);
$assets = $assets_json ? json_decode($assets_json, true) : null;

if (is_array($assets) && !empty($assets['scriptBlock'])) {
    echo "\\n<!-- Okami -->\\n";
    echo $assets['scriptBlock'];
    echo "\\n<link rel=\\"alternate\\" type=\\"text/markdown\\" href=\\"/llms.txt\\" title=\\"llms.txt\\">\\n";
    echo "<!-- /Okami -->\\n";
}
`;
}

function manualEndpointsTemplate(tenant, apiBase, latestRawKey) {
  const edgeKey = latestRawKey || '<panelden-olusturulan-edge-anahtari>';
  return [
    'Okami manuel kurulum notlari',
    '',
    `Tenant ID: ${tenant.id}`,
    `API Adresi: ${apiBase}`,
    '',
    'Assets JSON-LD:',
    `curl -H "x-edge-key: ${edgeKey}" ${apiBase}/api/v1/edge/assets/${tenant.id}`,
    '',
    'llms.txt:',
    `curl -H "x-edge-key: ${edgeKey}" ${apiBase}/api/v1/edge/llms-txt/${tenant.id}`,
    '',
    'AI tarayici beacon (server-side; istek UA bir AI botu icerince gonderin):',
    `curl -X POST -H "x-edge-key: ${edgeKey}" -H "content-type: application/json" -d '{"userAgent":"GPTBot","path":"/"}' ${apiBase}/api/v1/edge/crawl/${tenant.id}`,
    '',
    'AI ziyaret atfi beacon (server-side; ziyaretci Referer bir AI motoru olunca):',
    `curl -X POST -H "x-edge-key: ${edgeKey}" -H "content-type: application/json" -d '{"referrer":"https://chatgpt.com/","path":"/"}' ${apiBase}/api/v1/edge/visit/${tenant.id}`,
    '',
    /* 10-13: MCP yuzeyi. Ayni edge anahtari AI ajanlarina da kapi aciyor; ayri
       bir anahtar turu uretilmedi (gerekce: services/mcp/tenantTools.js). */
    'AI ajani baglantisi (MCP, JSON-RPC 2.0 / Streamable HTTP):',
    `Adres: ${apiBase}/mcp`,
    `Kimlik: x-edge-key: ${edgeKey}`,
    'Araclar: okami_visibility (gorunurluk skoru + olcum kunyesi), okami_engines (motor kirilimi), okami_citations (kaynak alan adlari), okami_findings (teknik bulgular + onceki taramayla kiyas). Hepsi tenantId parametresi alir.',
    `Ornek: curl -X POST -H "x-edge-key: ${edgeKey}" -H "content-type: application/json" -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"okami_visibility","arguments":{"tenantId":"${tenant.id}"}}}' ${apiBase}/mcp`,
    '',
    'Not: Edge anahtarini client-side kaynak kodunda yayinlamayin; manuel entegrasyonu (asset enjeksiyonu + beacon) server-side yapin. PHP ornegi bunlari hazir icerir. MCP anahtarini da ajan yapilandirmasinda sakli tutun.',
  ].join('\n');
}

function registerInstallDownloads(tab, tenant, latestRawKey) {
  const apiBase = kurulumApiAdresi();
  const slug = fileSlug(tenant.name || tenant.id);
  const items = [];

  if (tab === 'cloudflare') {
    items.push({
      key: `cloudflare-worker-${tenant.id}`,
      label: 'Worker indir (.js)',
      /* ⚠️ Ad `cloudflareWorkerDosyaAdi`dan: `wrangler.toml` içindeki `main`
         alanı da aynı fonksiyondan besleniyor. İkisi ayrı yazıldığı sürece
         `wrangler deploy` "main module not found" veriyordu. */
      filename: cloudflareWorkerDosyaAdi(tenant),
      mime: 'text/javascript;charset=utf-8',
      content: cloudflareWorkerTemplate(),
    });
    items.push({
      key: `cloudflare-wrangler-${tenant.id}`,
      label: 'wrangler.toml indir',
      filename: wranglerTomlDosyaAdi(tenant),
      mime: 'text/plain;charset=utf-8',
      content: wranglerTomlTemplate(tenant, apiBase),
    });
  }

  if (tab === 'manual') {
    items.push({
      key: `manual-php-${tenant.id}`,
      label: 'PHP örneği indir',
      filename: `geo-saas-manual-injection-${slug}.php`,
      mime: 'text/x-php;charset=utf-8',
      content: manualPhpTemplate(tenant, apiBase),
    });
    items.push({
      key: `manual-endpoints-${tenant.id}`,
      label: 'Endpoint notları indir',
      filename: `geo-saas-endpoints-${slug}.txt`,
      mime: 'text/plain;charset=utf-8',
      content: manualEndpointsTemplate(tenant, apiBase, latestRawKey),
    });
  }

  items.forEach((item) => installDownloadPayloads.set(item.key, item));
  return items;
}

function installSnippet(tab, tenant, latestRawKey) {
  const apiBase = kurulumApiAdresi();
  const edgeKey = latestRawKey || '<panelden-olusturulan-edge-anahtari>';
  if (tab === 'cloudflare') {
    /* ⚠️⚠️ SNIPPET TEK BAŞINA ÇALIŞMIYORDU (08-14 ölçümü). Eski hâli dört satırdı
       (`ASSETS_API=…`, `TENANT_ID=…`, `wrangler secret put EDGE_KEY`,
       `wrangler deploy`) ve DEPLOY EDİLECEK ŞEYİ hiç vermiyordu: worker kaynağı
       ve `wrangler.toml` yalnız artık çağrılmayan `installPanel` ekranında
       üretiliyordu. Üstelik ilk iki satır kabuk değişkeni gibi görünüyor ama
       gerçekte `wrangler.toml` içindeki `[vars]` alanları, yani kopyalayıp
       terminale yapıştıran kullanıcı hiçbir şey yapılandırmıyordu.
       Artık iki dosya da kartın altından indiriliyor ve komutlar o dosyaların
       ADLARINI söylüyor.
       ⚠️ `--config` ŞART: dosya adı tenant slug'ı taşıyor (aynı klasöre iki
          sitenin dosyası inebilir), wrangler varsayılan olarak `wrangler.toml`
          arıyor ve bulamıyor. */
    return [
      '# 1) Kartın altındaki iki dosyayı aynı klasöre indirin:',
      `#    ${cloudflareWorkerDosyaAdi(tenant)}`,
      `#    ${wranglerTomlDosyaAdi(tenant)}`,
      '#    (ASSETS_API ve TENANT_ID değerleri .toml içine yazılı geliyor)',
      '',
      '# 2) Edge anahtarını secret olarak girin (panelde üretilen anahtar):',
      `wrangler secret put EDGE_KEY --config ${wranglerTomlDosyaAdi(tenant)}`,
      '',
      '# 3) Yayına alın:',
      `wrangler deploy --config ${wranglerTomlDosyaAdi(tenant)}`,
    ].join('\n');
  }
  if (tab === 'manual') {
    return [
      `curl -H "x-edge-key: ${edgeKey}" ${apiBase}/api/v1/edge/assets/${tenant.id}`,
      `curl -H "x-edge-key: ${edgeKey}" ${apiBase}/api/v1/edge/llms-txt/${tenant.id}`,
    ].join('\n');
  }
  return [
    `API Adresi: ${apiBase}`,
    `Tenant ID: ${tenant.id}`,
    `Edge Anahtarı: ${edgeKey}`,
    'WordPress > Ayarlar > Okami alanlarına girin.',
  ].join('\n');
}

