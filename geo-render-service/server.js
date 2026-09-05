/**
 * GEO SaaS — izole headless render servisi (Playwright/Chromium).
 *
 * POST /render { "url": "https://site.com" } -> { html, status, finalUrl }
 *   - URL SSRF-guard'lı (özel IP/host reddedilir; alt-kaynaklar da denetlenir).
 *   - Tek paylaşımlı Chromium + concurrency=1 kuyruğu -> RAM tavanı net.
 *   - image/media/font alt-kaynakları abort edilir (RAM + SSRF yüzeyi düşer).
 * GET /health -> { status: "ok" }
 *
 * GÜVENLİK: container postgres/redis ağından izoledir (compose) — page iç IP
 * istese bile veri katmanına ulaşamaz; bu, URL/alt-kaynak guard'ına ek savunma.
 */

import http from 'node:http';
import { chromium } from 'playwright';
import { assertPublicHttpUrl, isHostAllowed } from './ssrf.js';
import { startSafeProxy } from './safeProxy.js';
import { assertHtmlWithinLimit, resolveMaxHtmlBytes } from './limits.js';

const PORT = Number(process.env.PORT) || 3000;
const NAV_TIMEOUT_MS = Number(process.env.RENDER_NAV_TIMEOUT_MS) || 15_000;
const IDLE_TIMEOUT_MS = Number(process.env.RENDER_IDLE_TIMEOUT_MS) || 5_000;
const MAX_BODY = 64 * 1024;
const MAX_HTML_BYTES = resolveMaxHtmlBytes(process.env.RENDER_MAX_HTML_BYTES);
const MAX_QUEUE = 8;
/* Bir render'dan taşınan en fazla JS hata metni. Gerisi sayılıyor ama metni
   atılıyor: hatalı bir sayfa saniyede yüzlerce hata basabiliyor. */
const MAX_JS_ERRORS = 20;
const BLOCKED_TYPES = new Set(['image', 'media', 'font']);
const { proxy: safeProxy, url: safeProxyUrl } = await startSafeProxy();

let browserPromise = null;
function getBrowser() {
  if (!browserPromise) {
    browserPromise = chromium.launch({
      // Container'da Chromium iç sandbox'ı çalışmaz (non-root + no-new-privileges);
      // izolasyonu container/ağ düzeyinde sağlıyoruz.
      args: [
        '--no-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--disable-quic',
        '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
        '--proxy-bypass-list=<-loopback>',
      ],
      proxy: { server: safeProxyUrl, bypass: '<-loopback>' },
    })
      .then((browser) => {
        // Çökme/kapanmada memoization'ı SIFIRLA → sonraki istek yeniden başlatır (self-heal).
        browser.on('disconnected', () => { browserPromise = null; });
        return browser;
      })
      .catch((err) => {
        // Başarısız launch'ı KALICI tutma: aksi halde reddedilmiş promise sonsuza dek
        // memoize olur → her istek kalıcı 502. Sıfırla ki sonraki istek tekrar denesin.
        browserPromise = null;
        throw err;
      });
  }
  return browserPromise;
}

// concurrency=1: render'ları seri çalıştır (bellek tavanı). queueDepth ile cap.
let chain = Promise.resolve();
let queueDepth = 0;
function enqueue(task) {
  queueDepth += 1;
  const run = chain.then(task, task);
  chain = run.then(() => {}, () => {}).finally(() => { queueDepth -= 1; });
  return run;
}

async function renderOnce(url) {
  const browser = await getBrowser();
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (compatible; GEO-SaaS-Render/1.0)',
    javaScriptEnabled: true,
    serviceWorkers: 'block',
  });
  const page = await context.newPage();

  /* ⚠️⚠️ JS HATALARI TOPLANIYOR ve bunun tek müşterisi KADEME 2 DOĞRULAMASI.
     `services/coding/sayfaSagligi.js` bir kod değişikliğinden sonra "sayfa
     hâlâ çalışıyor mu" sorusunu soruyor ve betik yürütmesine dokunan bir
     değişiklikte (`defer`, öğe taşıma) "etiket yerinde" cevabı YETMİYOR:
     etiketi yerinde duran bir sayfa konsolda hata basıp çalışmıyor olabilir.
     Bu toplayıcı olmadan o boyut hep `OLCULEMEDI` dönüyordu, yani kademe 2
     hiçbir zaman `SAGLIKLI` olamıyordu.

     ⚠️⚠️ ÖLÇÜLEMEDİ İLE HATA YOK AYNI ŞEY DEĞİL. Dizi HER ZAMAN dönüyor (boş
        olsa bile), böylece tüketici "toplandı ve boştu" ile "hiç toplanmadı"
        arasındaki farkı alanın varlığından anlıyor. Alanı yalnız hata varken
        göndermek, hatasız bir sayfayı ölçülmemiş sayfadan ayırt edilemez
        kılardı.

     ⚠️ TAVAN VAR: hatalı bir sayfa saniyede yüzlerce hata basabiliyor ve
        hepsini taşımak yanıtı şişirirdi. İlk `MAX_JS_ERRORS` tanesi tutuluyor,
        gerisi sayılıyor ama metni atılıyor.

     ⚠️ `pageerror` YAKALANIYOR, `console` DEĞİL. `console.error` çoğu sitede
        gürültü (analitik, üçüncü taraf uyarıları) ve onu hata saymak sağlam
        sayfaları bozuk göstererek doğru çalışan bir değişikliği geri
        aldırırdı. `pageerror` yakalanmamış bir istisna demek. */
  const jsHatalari = [];
  let jsHataSayisi = 0;
  page.on('pageerror', (hata) => {
    jsHataSayisi += 1;
    if (jsHatalari.length < MAX_JS_ERRORS) {
      const metin = String(hata && hata.message ? hata.message : hata);
      jsHatalari.push(metin.slice(0, 300));
    }
  });

  try {
    await page.route('**', async (route) => {
      const req = route.request();
      let host;
      let protocol;
      try {
        const u = new URL(req.url());
        host = u.hostname;
        protocol = u.protocol;
      } catch {
        return route.abort();
      }
      if (protocol !== 'http:' && protocol !== 'https:') return route.abort();
      if (BLOCKED_TYPES.has(req.resourceType())) return route.abort(); // ağır kaynak
      if (!(await isHostAllowed(host))) return route.abort();           // alt-kaynak SSRF
      return route.continue();
    });

    const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT_MS });
    // JS'in oturması için kısa networkidle beklemesi (zaman aşımı tolere edilir).
    await page.waitForLoadState('networkidle', { timeout: IDLE_TIMEOUT_MS }).catch(() => {});
    const html = await page.content();
    assertHtmlWithinLimit(html, MAX_HTML_BYTES);
    return {
      html,
      status: resp ? resp.status() : 0,
      finalUrl: page.url(),
      jsHatalari,
      jsHataSayisi,
    };
  } finally {
    await context.close().catch(() => {});
  }
}

function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) });
  res.end(body);
}

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/health') return sendJson(res, 200, { status: 'ok' });

  if (req.method === 'POST' && req.url === '/render') {
    if (queueDepth >= MAX_QUEUE) return sendJson(res, 503, { error: 'render kuyruğu dolu' });
    let body = '';
    let aborted = false;
    req.on('data', (c) => {
      body += c;
      if (body.length > MAX_BODY) { aborted = true; req.destroy(); }
    });
    req.on('end', async () => {
      if (aborted) return;
      let url;
      try { url = String(JSON.parse(body).url || ''); } catch { return sendJson(res, 400, { error: 'geçersiz JSON' }); }
      let safe;
      try { safe = await assertPublicHttpUrl(url); } catch (e) { return sendJson(res, 400, { error: e.message }); }
      try {
        const out = await enqueue(() => renderOnce(safe));
        sendJson(res, 200, out);
      } catch (e) {
        sendJson(res, 502, { error: e.message || 'render hatası' });
      }
    });
    return;
  }

  sendJson(res, 404, { error: 'not found' });
});

server.listen(PORT, () => {
  /* eslint-disable-next-line no-console */
  console.log(`[render] dinleniyor :${PORT}`);
});

async function shutdown() {
  try { const b = await browserPromise; await b?.close(); } catch { /* yoksay */ }
  safeProxy.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}
['SIGINT', 'SIGTERM'].forEach((s) => process.on(s, shutdown));
