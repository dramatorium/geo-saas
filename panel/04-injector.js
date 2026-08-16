/* ═══════════ PANEL KAYNAĞI · PARÇA 4/9 · INJECTOR ═══════════
   Koçluk paneli ve injector kurulumu: Cloudflare Worker / PHP şablonları, edge anahtarı, dosya indirmeleri.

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
function coachingPanel(coaching) {
  actionPayloads.clear();
  if (!coaching) return '';

  const reasons = coaching.diagnosis?.reasons || [];
  const actions = coaching.actions || [];
  const completedActions = coaching.completedActions || [];
  const failing = coaching.failingQueries || [];
  const confidence = coaching.diagnosis?.confidence;
  const confidenceText = confidence && typeof confidence.scoreLow === 'number' && typeof confidence.scoreHigh === 'number'
    ? `Güven aralığı: %${Math.round(confidence.scoreLow)}-%${Math.round(confidence.scoreHigh)} · n=${confidence.n}`
    : 'Güven aralığı henüz yok';

  const reasonCards = reasons.map((reason) => {
    const meta = severityMeta(reason.severity);
    return `<div class="rounded-xl border border-white/5 bg-white/5 p-3">
      <div class="flex items-start justify-between gap-2">
        <div class="text-sm font-semibold text-white">${esc(reason.title)}</div>
        <span class="shrink-0 text-[10px] rounded border px-2 py-0.5 ${meta.cls}">${meta.label}</span>
      </div>
      <div class="text-xs text-gray-400 mt-1">${esc(reason.evidence || '')}</div>
      <div class="text-xs text-gray-500 mt-2">${esc(reason.explanation || '')}</div>
    </div>`;
  }).join('') || '<div class="text-sm text-gray-500">Belirgin teşhis yok. Düzenli tarama ile izleyin.</div>';

  const failingRows = failing.length
    ? `<div class="mt-4">
        <div class="text-[11px] uppercase tracking-wide text-gray-500 mb-2">En zayıf sorgular</div>
        <div class="space-y-1.5">
          ${failing.slice(0, 4).map((item) => `<div class="flex items-center justify-between gap-3 text-xs">
            <span class="text-gray-300 truncate">${esc(item.query)}${funnelStageChip(item.funnelStage)}${item.estVolume != null ? ` <span class="text-[10px] text-cyan-300/80" title="GSC arama gösterimi (hacim proxy'si)">~${num(item.estVolume)} gösterim</span>` : ''}</span>
            <span class="text-red-300 shrink-0">%${Math.round(item.score || 0)}</span>
          </div>`).join('')}
        </div>
      </div>`
    : '';

  // B1 — ROI önceliği: tahmini hacim (GSC proxy) × görünürlük boşluğu ile sıralı sorgular.
  const roi = Array.isArray(coaching.roiPriority) ? coaching.roiPriority : [];
  const roiBlock = roi.length
    ? `<div class="mt-4">
        <div class="text-[11px] uppercase tracking-wide text-gray-500 mb-2">ROI önceliği <span class="text-gray-600 normal-case">· tahmini hacim (GSC proxy) × boşluk</span></div>
        <div class="space-y-1">
          ${roi.map((r) => `<div class="flex items-center justify-between gap-3 text-[11px] bg-white/5 rounded px-2 py-1">
            <span class="text-gray-300 truncate">${esc(r.query)}</span>
            <span class="text-cyan-300 shrink-0">~${num(r.estVolume)} gösterim · ROI ${num(r.roiScore)}</span>
          </div>`).join('')}
        </div>
      </div>`
    : '';

  const funnelSection = funnelPanelHtml(coaching.funnel);

  const renderActionCard = (action, index) => {
    const meta = taskPriorityMeta(action);
    const queries = (action.targetQueries || []).slice(0, 3);
    const sections = (action.suggestedSections || []).slice(0, 4);
    const done = Boolean(action.done);
    const key = action.actionKey || `action-${index}`;
    const observation = observationMeta(action.scoreObservation, done);
    actionPayloads.set(key, actionPayload(action));

    return `<div class="rounded-xl border ${done ? 'border-emerald-400/20 bg-emerald-500/[0.06]' : 'border-white/5 bg-white/5'} p-4">
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <div class="text-[11px] text-gray-500">Görev ${index + 1}</div>
          <div class="text-sm font-semibold ${done ? 'text-gray-400 line-through' : 'text-white'} mt-0.5">${esc(action.title)}</div>
        </div>
        <button type="button" class="btn shrink-0 rounded-lg border px-2.5 py-1.5 text-[11px] ${done ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/15' : 'border-white/10 bg-black/20 text-gray-300 hover:bg-white/10'}" data-action-toggle data-action-key="${esc(key)}" data-action-done="${done ? 'true' : 'false'}">
          <span class="inline-flex items-center gap-1.5"><span class="inline-flex h-3.5 w-3.5 items-center justify-center rounded border ${done ? 'border-emerald-300 bg-emerald-400 text-black' : 'border-gray-500'}">${done ? '✓' : ''}</span>${done ? 'Yapıldı' : 'Yapıldı işaretle'}</span>
        </button>
      </div>
      <div class="mt-3 flex flex-wrap gap-1.5 text-[10px]">
        <span class="rounded border px-2 py-0.5 ${meta.cls}">${meta.tier === 'urgent' ? '⚡ ' : ''}${meta.label}</span>
        <span class="rounded border border-white/10 bg-white/5 px-2 py-0.5 text-gray-300">Efor: ${esc(effortLabel(action.effort))}</span>
      </div>
      <div class="text-xs text-gray-400 mt-2">${esc(action.why || '')}</div>
      <div class="text-xs text-gray-300 mt-2">${esc(action.how || '')}</div>
      ${queries.length ? `<div class="mt-3 flex flex-wrap gap-1.5">${queries.map((q) => `<span class="text-[11px] rounded bg-cyan-500/10 text-cyan-300 px-2 py-0.5">${esc(q)}</span>`).join('')}</div>` : ''}
      ${sections.length ? `<div class="mt-3 grid sm:grid-cols-2 gap-1.5">${sections.map((s) => `<div class="text-[11px] rounded bg-black/25 border border-white/5 px-2 py-1 text-gray-400">${esc(s)}</div>`).join('')}</div>` : ''}
      <div class="text-[11px] text-emerald-300 mt-3"><span class="text-gray-500">Beklenen etki:</span> ${esc(action.expectedImpact || 'Bir sonraki taramada görünürlük sinyalini iyileştirmesi beklenir.')}</div>
      <div class="mt-3 rounded-lg border px-3 py-2 text-[11px] ${observation.cls}">${esc(observation.text)}</div>
    </div>`;
  };

  // Görev listesi sırası: yapılmamış görevler önce, sonra aciliyet (rank) sırası.
  const orderedActions = actions.slice().sort((a, b) => {
    const doneDiff = (a.done ? 1 : 0) - (b.done ? 1 : 0);
    if (doneDiff) return doneDiff;
    return taskPriorityMeta(a).rank - taskPriorityMeta(b).rank;
  });
  const doneInList = actions.filter((a) => a.done).length;
  const urgentOpen = actions.filter((a) => !a.done && taskPriorityMeta(a).tier === 'urgent').length;
  const actionCards = orderedActions.map((action, index) => renderActionCard(action, index)).join('') || '<div class="text-sm text-gray-500">Şimdilik görev yok.</div>';
  const completedCards = completedActions.length
    ? `<div class="mt-5 pt-4 border-t border-white/5">
        <div class="text-[11px] uppercase tracking-wide text-gray-500 mb-1">Tamamlanan aksiyonlar ve sonraki ilk tarama farkı</div>
        <div class="text-[11px] text-gray-600 mb-3">Skor farkı, aksiyonun değişime neden olduğunu doğrulamaz.</div>
        <div class="space-y-3">${completedActions.map((action, index) => renderActionCard(action, actions.length + index)).join('')}</div>
      </div>`
    : '';

  return `${sourceGapPanel(coaching.sourceGap)}${offSitePanel(coaching.offSiteStrategy)}${factualityPanel(coaching.factuality)}${answerQualityPanel(coaching.answerQuality)}${fanOutPanel(coaching.fanOut)}${contentBriefPanel(coaching.contentBrief)}${personaPanel(coaching.personaCoverage)}<section class="grid2" style="margin-bottom:18px;">
    <div class="card">
      <div style="display:flex; align-items:flex-start; justify-content:space-between; gap:12px; margin-bottom:12px;">
        <div>
          <div class="kicker"><span class="mk"></span> ${esc(coaching.diagnosis?.title || 'Neden alıntılanmadınız?')}</div>
          <div class="sub" style="margin-top:8px;">${esc(coaching.diagnosis?.summary || '')}</div>
          ${coaching.measurementPower ? `<div class="tiny" style="margin-top:4px;">Ölçüm gücü: n=${num(coaching.measurementPower.currentN)}${coaching.measurementPower.mdePct != null ? ` · saptanabilir en küçük fark ≈${num(coaching.measurementPower.mdePct)} puan` : ''}${coaching.measurementPower.requiredN != null ? ` · 15 puan fark için ~${num(coaching.measurementPower.requiredN)} koşu` : ''}${coaching.measurementPower.sufficient ? ' (yeterli)' : ''}</div>` : ''}
        </div>
        <span class="badge neutral" style="white-space:nowrap;">${esc(confidenceText)}</span>
      </div>
      <div class="space-y-2">${reasonCards}</div>
      ${failingRows}
      ${roiBlock}
      ${funnelSection}
    </div>
    <div class="card">
      <div style="display:flex; align-items:flex-start; justify-content:space-between; gap:12px; margin-bottom:12px;">
        <div>
          <div class="kicker"><span class="mk"></span> Görev listesi</div>
          <div class="sub" style="margin-top:8px;">${actions.length} görev · ${urgentOpen} acil · ${doneInList} tamamlandı${coaching.actionSummary?.pendingNextScan ? ` · ${coaching.actionSummary.pendingNextScan} sonraki taramayı bekliyor` : ''}</div>
        </div>
      </div>
      <div class="space-y-3">${actionCards}</div>
      ${completedCards}
    </div>
  </section>`;
}

function assetBadge(assets) {
  const hasJsonLd = assets.some((a) => a.assetType === 'JSON_LD');
  const hasLlms = assets.some((a) => a.assetType === 'LLMS_TXT');
  if (hasJsonLd && hasLlms) return { text: 'Varlık hazır', cls: 'text-emerald-300 bg-emerald-500/10' };
  return { text: 'Varlık bekleniyor', cls: 'text-amber-300 bg-amber-500/10' };
}

/* ⚠️⚠️ METİN KADEMEYİ SUÇLAMIYOR ARTIK (08-14 sunucu değişikliği). Burada
   "FREE planda kullanılamaz, PRO veya AGENCY aboneliğine geçin" yazıyordu.
   Yetki kapısı artık kademeye DEĞİL satın alınan PAKETE bakıyor
   (`services/billing/planLimits.js`): üç self-servis paketin de kademesi PRO
   ama `seo-danismanlik` (₺10.000) injector'ı kapatıyor. Yani PRO müşteri bu
   kartı görüyor ve "zaten PRO'yum" diyor; cümle yanlış katmanı işaret ediyordu.
   ⚠️ `planAccess.packageId` yanıtta VAR; hangi paketin kapattığını söylemek
      destek biletinde ilk sorulan şey. */
function injectorSetupPanel(tenant, assets) {
  if (!tenant.planAccess?.injectorAllowed) {
    const paket = tenant.planAccess?.packageId;
    return `
      <section class="card mt-6 border border-amber-400/20" id="injectorSetup">
        <div class="text-sm font-semibold text-white">Injector kurulumu</div>
        <div class="text-sm text-gray-400 mt-2">Yapısal sinyal dağıtımı (JSON-LD + llms.txt enjeksiyonu ve edge anahtarları) bu pakette yok${paket ? ` (${esc(paket)})` : ''}. Dağıtımı içeren bir pakete geçince açılır.</div>
        <a href="/billing" class="btn inline-flex mt-4 bg-cyan-500 hover:bg-cyan-400 text-black font-semibold rounded-lg px-4 py-2 text-sm">Paketleri görüntüle</a>
      </section>`;
  }
  const badge = assetBadge(assets);
  return `
    <section class="card mt-6" id="injectorSetup">
      <div class="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-5">
        <div>
          <div class="text-sm font-semibold text-white">Injector kurulumu</div>
          <div class="text-xs text-gray-500 mt-1">JSON-LD ve llms.txt varlıklarını gerçek siteye bağlayın.</div>
        </div>
        <span class="text-[11px] rounded px-2 py-1 w-fit ${badge.cls}">${badge.text}</span>
      </div>

      <div class="grid lg:grid-cols-[1.05fr_0.95fr] gap-5">
        <div>
          <div class="flex flex-wrap gap-2 mb-4" id="injectorTabs">
            <button type="button" data-install-tab="wordpress" class="btn install-tab rounded-lg px-3 py-2 text-xs bg-cyan-500/15 text-cyan-300 border border-cyan-400/20">WordPress</button>
            <button type="button" data-install-tab="cloudflare" class="btn install-tab rounded-lg px-3 py-2 text-xs bg-white/5 text-gray-300 border border-white/10">Cloudflare</button>
            <button type="button" data-install-tab="manual" class="btn install-tab rounded-lg px-3 py-2 text-xs bg-white/5 text-gray-300 border border-white/10">Manuel</button>
          </div>
          <div id="injectorInstallPanel"></div>
        </div>

        <div id="edgeKeyPanel">${spinner('Edge anahtarları yükleniyor…')}</div>
      </div>
    </section>`;
}

function valueRow(label, value, tone = 'text-gray-200', copyable = true) {
  return `<div class="flex items-start justify-between gap-3 py-2 border-b border-white/5 last:border-0">
    <div class="min-w-0">
      <div class="text-[11px] text-gray-500">${esc(label)}</div>
      <div class="text-xs ${tone} font-mono break-all">${esc(value)}</div>
    </div>
    ${copyable ? `<button type="button" class="btn shrink-0 text-[11px] text-cyan-300 hover:text-cyan-200" data-copy-value="${esc(value)}">Kopyala</button>` : ''}
  </div>`;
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
    'Not: Edge anahtarini client-side kaynak kodunda yayinlamayin; manuel entegrasyonu (asset enjeksiyonu + beacon) server-side yapin. PHP ornegi bunlari hazir icerir.',
  ].join('\n');
}

function registerInstallDownloads(tab, tenant, latestRawKey) {
  const apiBase = location.origin;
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
  const apiBase = location.origin;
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

// GÜVENLİK: AI promptuna gerçek edge anahtarını GÖMME — üçüncü taraf bir AI'a
// (Claude/Cursor/ChatGPT) sır sızdırmamak için yer tutucu bırakılır.
const AI_PROMPT_EDGE_KEY_PLACEHOLDER = '<panelden-aldığın-edge-anahtarı>';

// "AI asistanına kurdur" (rakip incelemesinden): kullanıcının Claude/Cursor/ChatGPT'ye
// yapıştırıp injector kurulumunu yaptırabileceği, yönteme özel hazır Türkçe prompt.
function aiSetupPrompt(tab, tenant) {
  const apiBase = location.origin;
  const methodLabel = { wordpress: 'WordPress', cloudflare: 'Cloudflare Worker', manual: 'manuel (server-side)' }[tab] || 'manuel';
  const lines = [
    `Bir Okami "injector" kurulumunu ${methodLabel} yöntemiyle yapmana ihtiyacım var. Aşağıdaki bilgilerle adım adım rehberlik et ve gerektiğinde kod/komut yaz.`,
    '',
    '## Bağlantı bilgileri',
    `- API adresi: ${apiBase}`,
    `- Tenant ID: ${tenant.id}`,
    `- Edge anahtarı: ${AI_PROMPT_EDGE_KEY_PLACEHOLDER}`,
    '  (Bu bir yer tutucudur. Gerçek değeri Okami panelindeki "Edge anahtarları" bölümünden ben gireceğim. Anahtarı ASLA herkese açık HTML/JS içine yazma; yalnızca sunucu tarafında kullan.)',
    '',
    '## Edge API sözleşmesi',
    'İki endpoint var; ikisi de "x-edge-key" HTTP header\'ı ile kimlik doğrular (anahtar yoksa/yanlışsa 401 döner):',
    `- GET ${apiBase}/api/v1/edge/assets/${tenant.id}`,
    '  → JSON döner; "scriptBlock" alanı sayfanın <head>\'ine eklenecek hazır JSON-LD bloğudur.',
    `- GET ${apiBase}/api/v1/edge/llms-txt/${tenant.id}`,
    '  → text/markdown döner; /llms.txt ve /.well-known/llms.txt adreslerinden sunulmalı.',
    'Hızlı doğrulama:',
    `  curl -H "x-edge-key: ${AI_PROMPT_EDGE_KEY_PLACEHOLDER}" ${apiBase}/api/v1/edge/assets/${tenant.id}`,
    '  (geçerli anahtar → 200 + scriptBlock; eksik/yanlış anahtar → 401)',
    '',
  ];

  if (tab === 'wordpress') {
    lines.push(
      '## Yapılacaklar (WordPress)',
      '1. Okami panelindeki "WordPress eklentisini indir (.zip)" ile geo-saas-injector.zip dosyasını indir.',
      '2. WordPress yönetimi > Eklentiler > Yeni Ekle > Eklenti Yükle ile zip\'i kur ve etkinleştir.',
      '3. Ayarlar > Okami sayfasını aç ve şu alanları doldur:',
      `   - API Adresi: ${apiBase}`,
      `   - Tenant ID: ${tenant.id}`,
      `   - Edge Anahtarı: ${AI_PROMPT_EDGE_KEY_PLACEHOLDER}`,
      '   - "Etkin" kutusunu işaretleyip kaydet.',
      '4. "Bağlantı Durumu" yeşile dönmeli. Eklenti <head>\'e JSON-LD ekler ve /llms.txt adresini sunar.',
      '5. Doğrula: sitenin /llms.txt adresini aç (markdown künye görünmeli) ve bir sayfanın kaynak kodunda (Sayfa Kaynağını Görüntüle) "Okami" içeren JSON-LD bloğunu ara.',
      'Not: Eklenti edge anahtarını sunucu tarafında tutar, HTML\'e sızdırmaz.',
    );
  } else if (tab === 'cloudflare') {
    lines.push(
      '## Yapılacaklar (Cloudflare Worker)',
      '1. Okami panelinden "Worker indir (.js)" ve "wrangler.toml indir" dosyalarını al; ikisini aynı klasöre koy.',
      `2. wrangler.toml içinde ASSETS_API=${apiBase} ve TENANT_ID=${tenant.id} dolu olmalı (panelden gelen dosyada hazırdır).`,
      '3. Edge anahtarını secret olarak gir (HTML\'e DEĞİL, secret\'a):',
      '   wrangler secret put EDGE_KEY',
      `   (değer olarak ${AI_PROMPT_EDGE_KEY_PLACEHOLDER} gir)`,
      '4. wrangler deploy',
      '5. Worker\'ı sitenin alan adına route et (Cloudflare panosu > Workers Routes / Triggers).',
      '6. Doğrula: /llms.txt açılmalı; bir HTML sayfanın kaynağında scriptBlock (JSON-LD) ve llms.txt link etiketi görünmeli.',
      'Worker mantığı: origin HTML yanıtına HTMLRewriter ile <head> içine scriptBlock + llms.txt link\'i eklenir; /llms.txt ve /.well-known/llms.txt için edge\'den markdown sunulur; yanıtlar ~300 sn cache\'lenir.',
    );
  } else {
    lines.push(
      '## Yapılacaklar (Manuel / server-side)',
      '1. Backend\'inde (tema include\'u veya kendi katmanın) server-side olarak edge API\'yi çağır:',
      '   - Edge anahtarını ortam değişkeninde tut (ör. GEO_SAAS_EDGE_KEY); kaynak koda veya client-side HTML\'e GÖMME.',
      `   - GET ${apiBase}/api/v1/edge/assets/${tenant.id} (x-edge-key header ile) çağır; dönen JSON\'daki scriptBlock\'u sayfanın <head>\'ine bas.`,
      `   - /llms.txt ve /.well-known/llms.txt istekleri için GET ${apiBase}/api/v1/edge/llms-txt/${tenant.id} çıktısını text/markdown olarak döndür.`,
      '2. Sayfanın <head>\'ine llms.txt link etiketi ekle:',
      '   <link rel="alternate" type="text/markdown" href="/llms.txt" title="llms.txt">',
      '3. Edge yanıtlarını kısa süreli (ör. 300 sn) cache\'le; edge erişilemezse sayfayı BOZMA (scriptBlock yoksa hiçbir şey ekleme; graceful).',
      '4. Doğrula:',
      `   curl -H "x-edge-key: ${AI_PROMPT_EDGE_KEY_PLACEHOLDER}" ${apiBase}/api/v1/edge/assets/${tenant.id}`,
      '   200 + scriptBlock dönmeli; site /llms.txt açılmalı; sayfa kaynağında JSON-LD görünmeli.',
      'GÜVENLİK: Edge anahtarı yalnızca server-side kullanılır; tarayıcıya/HTML\'e asla yazma.',
    );
  }

  lines.push(
    '',
    'Adımları sırayla uygula. Bir adımda hata/karşılık alırsam tam çıktıyı sana ileteceğim; birlikte çözelim.',
  );
  return lines.join('\n');
}

function aiSetupPromptBox(tab, tenant) {
  const prompt = aiSetupPrompt(tab, tenant);
  return `
    <div class="mt-3 rounded-xl border border-violet-400/20 bg-violet-500/[0.06] p-4">
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <div class="kicker"><span class="mk"></span>AI asistanına kurdur</div>
          <div class="text-[11px] text-gray-400 mt-1">Bu hazır Türkçe promptu Claude, Cursor veya ChatGPT'ye yapıştırın; kurulumu adım adım sizin için yapsın.</div>
        </div>
        <button type="button" class="btn shrink-0 rounded-lg border border-violet-400/30 bg-violet-500/15 px-3 py-2 text-[11px] text-violet-200 hover:bg-violet-500/25" data-copy-value="${esc(prompt)}">Promptu kopyala</button>
      </div>
      <div class="text-[11px] text-amber-300/90 mt-2">Güvenlik: prompt edge anahtarınızı İÇERMEZ, yer tutucu (<code>${esc(AI_PROMPT_EDGE_KEY_PLACEHOLDER)}</code>) bırakılır. Gerçek anahtarı üçüncü taraf bir AI'a yapıştırmaktan kaçının; tercihen kurulum sırasında siz girin.</div>
      <details class="mt-3">
        <summary class="cursor-pointer text-[11px] text-violet-300 hover:text-violet-200">Promptu önizle</summary>
        <pre class="mt-2 text-[11px] leading-5 whitespace-pre-wrap break-words bg-black/30 rounded-lg p-3 text-gray-300 border border-white/5 max-h-72 overflow-auto">${esc(prompt)}</pre>
      </details>
    </div>`;
}

function installPanel(tab, tenant, latestRawKey) {
  const apiBase = location.origin;
  const snippet = installSnippet(tab, tenant, latestRawKey);
  const downloadItems = registerInstallDownloads(tab, tenant, latestRawKey);
  const tabTitles = {
    wordpress: 'WordPress eklentisi',
    cloudflare: 'Cloudflare Worker',
    manual: 'Manuel API testi',
  };
  const rows = tab === 'manual'
    ? [
        valueRow('Assets endpoint', `${apiBase}/api/v1/edge/assets/${tenant.id}`),
        valueRow('llms.txt endpoint', `${apiBase}/api/v1/edge/llms-txt/${tenant.id}`),
      ].join('')
    : [
        valueRow('API Adresi', apiBase),
        valueRow('Tenant ID', tenant.id),
        valueRow('Edge Anahtarı', latestRawKey || 'Yeni anahtar oluşturun', latestRawKey ? 'text-emerald-200' : 'text-amber-300', Boolean(latestRawKey)),
      ].join('');

  const downloadBlock = tab === 'wordpress'
    ? `<div class="mb-3">
        <button type="button" data-protected-download="/api/v1/edge/injector/wordpress" data-filename="geo-saas-injector.zip" class="btn inline-flex items-center gap-2 bg-cyan-500 hover:bg-cyan-400 text-black font-semibold rounded-lg px-3 py-2 text-xs">⬇ WordPress eklentisini indir (.zip)</button>
        <div class="text-[11px] text-gray-500 mt-2">Eklentiler &gt; Yeni Ekle &gt; Eklenti Yükle ile kurun; sonra Ayarlar &gt; Okami alanlarını aşağıdaki değerlerle doldurup "Kurulum Doğrulama" panelini kontrol edin.</div>
      </div>`
    : downloadItems.length
      ? `<div class="mb-3">
          <div class="flex flex-wrap gap-2">
            ${downloadItems.map((item) => `<button type="button" class="btn inline-flex items-center gap-2 bg-cyan-500 hover:bg-cyan-400 text-black font-semibold rounded-lg px-3 py-2 text-xs" data-install-download="${esc(item.key)}">⬇ ${esc(item.label)}</button>`).join('')}
          </div>
          <div class="text-[11px] text-gray-500 mt-2">${tab === 'cloudflare' ? 'Worker dosyasını ve wrangler.toml dosyasını aynı klasöre koyun; EDGE_KEY değerini Cloudflare secret olarak girin.' : 'Manuel örnek server-side kullanım içindir; edge anahtarını public HTML içinde yayınlamayın.'}</div>
        </div>`
      : '';

  return `
    <div class="bg-black/25 border border-white/5 rounded-xl p-4">
      <div class="flex items-center justify-between gap-3 mb-3">
        <div class="text-sm font-semibold text-white">${esc(tabTitles[tab])}</div>
        <button type="button" class="btn text-[11px] text-cyan-300 hover:text-cyan-200" data-copy-value="${esc(snippet)}">Tümünü kopyala</button>
      </div>
      ${downloadBlock}
      <div class="mb-3">${rows}</div>
      <pre class="text-xs leading-5 whitespace-pre-wrap break-words bg-black/30 rounded-lg p-3 text-gray-300 border border-white/5">${esc(snippet)}</pre>
      ${aiSetupPromptBox(tab, tenant)}
    </div>`;
}

function keyStatus(key) {
  if (key.revokedAt) return { text: 'İptal', cls: 'text-red-300 bg-red-500/10' };
  if (key.lastUsedAt) return { text: 'Aktif', cls: 'text-emerald-300 bg-emerald-500/10' };
  return { text: 'Bekliyor', cls: 'text-cyan-300 bg-cyan-500/10' };
}

function renderEdgeKeys(keys, latestRawKey = '') {
  const raw = latestRawKey ? `
    <div class="mb-4 border border-emerald-400/20 bg-emerald-500/10 rounded-xl p-3">
      <div class="text-xs font-semibold text-emerald-200 mb-2">Yeni anahtar</div>
      <div class="flex items-start gap-2">
        <code class="text-xs text-emerald-100 break-all flex-1">${esc(latestRawKey)}</code>
        <button type="button" class="btn shrink-0 text-[11px] text-emerald-200" data-copy-value="${esc(latestRawKey)}">Kopyala</button>
      </div>
      <div class="text-[11px] text-emerald-200/70 mt-2">Bu değer tekrar gösterilmez.</div>
    </div>` : '';

  const rows = keys.length ? keys.map((key) => {
    const s = keyStatus(key);
    return `<div class="py-3 border-b border-white/5 last:border-0">
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <div class="text-sm text-gray-200 truncate">${esc(key.label)}</div>
          <div class="text-[11px] text-gray-500 font-mono truncate">${esc(key.id)}</div>
        </div>
        <span class="text-[11px] rounded px-2 py-0.5 shrink-0 ${s.cls}">${s.text}</span>
      </div>
      <div class="flex items-center justify-between gap-3 mt-2 text-[11px] text-gray-500">
        <span>Oluşturma: ${dateTR(key.createdAt)}</span>
        <span>Son kullanım: ${dateTR(key.lastUsedAt)}</span>
      </div>
      ${key.revokedAt ? `<div class="text-[11px] text-red-300/80 mt-1">İptal: ${dateTR(key.revokedAt)}</div>` : `
        <button type="button" class="btn text-[11px] text-red-300 hover:text-red-200 mt-2" data-revoke-key="${esc(key.id)}">İptal et</button>`}
    </div>`;
  }).join('') : '<div class="text-sm text-gray-500 py-4">Henüz edge anahtarı yok.</div>';

  return `
    <div class="bg-black/25 border border-white/5 rounded-xl p-4">
      <div class="text-sm font-semibold text-white mb-3">Edge anahtarları</div>
      ${raw}
      <form id="edgeKeyForm" class="flex gap-2 mb-3">
        <input name="label" maxlength="120" placeholder="WordPress canlı site" class="flex-1 min-w-0 bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-xs focus:border-cyan-400 outline-none">
        <button class="btn bg-cyan-500 hover:bg-cyan-400 text-black font-semibold px-3 rounded-lg text-xs">Oluştur</button>
      </form>
      <div>${rows}</div>
    </div>`;
}

function setInstallTab(activeTab, tenant, latestRawKey) {
  $('#injectorInstallPanel').innerHTML = installPanel(activeTab, tenant, latestRawKey);
  $('#injectorTabs').querySelectorAll('[data-install-tab]').forEach((btn) => {
    const active = btn.dataset.installTab === activeTab;
    btn.className = `btn install-tab rounded-lg px-3 py-2 text-xs border ${active ? 'bg-cyan-500/15 text-cyan-300 border-cyan-400/20' : 'bg-white/5 text-gray-300 border-white/10'}`;
  });
  bindCopyButtons($('#injectorInstallPanel'));
  bindInstallDownloadButtons($('#injectorInstallPanel'));
}

