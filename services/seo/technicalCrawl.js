/**
 * Teknik SEO crawl (tam SEO paketi — Faz 4) — kırık link, redirect zinciri,
 * duplicate içerik. Müşterinin KENDİ sitesine HTTP (ücretli API yok), ama:
 *  - SSRF-korumalı: tüm fetch'ler safeGet üzerinden (kullanıcı URL'leri).
 *  - SINIRLI (bounded): ≤maxPages sayfa, ≤maxLinks link; hop tavanı.
 *  - graceful: tek fetch hatası taramayı bozmaz.
 *
 * Saf yardımcılar (extractLinks/findDuplicates/followRedirectChain) ağsız + test
 * edilebilir; orkestrasyon enjekte-edilebilir getFn/headFn ile (canlı çağrı yok).
 */

import crypto from 'node:crypto';
import * as cheerio from 'cheerio';
import prisma from '../db/prisma.js';
import { safeGet } from '../ssrfGuard.js';
import { discoverSitemap } from '../boost/sitemap.js';
import { htmlWithRenderFallback, isRenderEnabled } from '../render/renderClient.js';
import { analyzeOnPageSeo } from './onPageAudit.js';
import { getTenantPlanAccess } from '../billing/planLimits.js';
import logger from '../logger.js';

const MAX_PAGES = 12;
const MAX_LINKS = 40;
const MAX_HOPS = 5;
/* ⚠️⚠️ RENDER BÜTÇESİ (09-03). Bu tarama senkron HTTP ucundan koşuyor
   (`POST /:tenantId/technical-crawl/run`) ve ≤12 sayfa çekiyor. Her sayfayı
   headless render'a vermek en kötü durumda 12 × RENDER_TIMEOUT_MS (20 sn) =
   240 sn eder; istek çoktan zaman aşımına düşer. Bütçe ilk N sayfayla sınırlı.
   ⚠️ SIRA ANLAMLI: `pages` listesinin başında HER ZAMAN ana sayfa var
      (`pages.unshift(baseUrl)`), yani bütçe önce ona harcanıyor. On-page SEO
      puanı da ana sayfadan çıkıyor, yani en değerli render birincidir.
   ⚠️ Bütçe dolduktan sonraki sayfalar STATİK HTML ile taranıyor ve bu
      dürüstçe raporlanıyor (`render.butceDoldu`): kırık link ve yönlendirme
      denetimi zaten durum kodlarına bakıyor, render'sız da doğru çalışıyor.
      Etkilenen tek denetim kopya içerik ve o yüzden JS-kabuk sitede
      bastırılıyor (bkz. `kopyaGuvenilirMi`). */
const MAX_RENDERS = 3;
const SKIP_SCHEME = /^(?:mailto:|tel:|javascript:|data:|#)/i;

function hostOf(url) {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

/** href'i base'e göre mutlak http(s) URL'ye çözer; çözülemez/atlanır → null. */
export function resolveUrl(href, base) {
  const raw = String(href || '').trim();
  if (!raw || SKIP_SCHEME.test(raw)) return null;
  try {
    const url = new URL(raw, base);
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    url.hash = '';
    return url.toString();
  } catch {
    return null;
  }
}

/** Sayfa HTML'inden iç/dış bağlantıları çıkarır (tekilleştirilmiş). */
export function extractLinks(html, baseUrl) {
  const $ = cheerio.load(String(html || ''));
  const base = hostOf(baseUrl);
  const internal = new Set();
  const external = new Set();
  for (const el of $('a[href]').toArray()) {
    const abs = resolveUrl($(el).attr('href'), baseUrl);
    if (!abs) continue;
    const h = hostOf(abs);
    if (base && h === base) internal.add(abs);
    else if (h) external.add(abs);
  }
  return { internal: [...internal], external: [...external] };
}

/** Duplicate tespiti için sayfa metnini normalize eder (script/style atılır). */
export function normalizeContentText(html) {
  const $ = cheerio.load(String(html || ''));
  $('script, style, noscript, svg').remove();
  return $('body').text().replace(/\s+/g, ' ').trim().toLocaleLowerCase('tr');
}

export function contentHash(text) {
  const t = String(text || '');
  if (!t) return '';
  return crypto.createHash('sha256').update(t).digest('hex');
}

/** Aynı içerik hash'ini paylaşan sayfa gruplarını (≥2) bulur. */
export function findDuplicates(pages) {
  const byHash = new Map();
  for (const p of Array.isArray(pages) ? pages : []) {
    if (!p?.hash) continue;
    if (!byHash.has(p.hash)) byHash.set(p.hash, []);
    byHash.get(p.hash).push(p.finalUrl || p.url);
  }
  return [...byHash.values()]
    .filter((urls) => urls.length >= 2)
    .map((urls) => ({ urls }));
}

/**
 * Bir URL'nin redirect zincirini takip eder (manuel; SSRF-güvenli headFn).
 * @returns {{chain:string[], finalStatus:number, finalUrl:string, hops:number, loop:boolean}}
 */
export async function followRedirectChain(startUrl, headFn, { maxHops = MAX_HOPS } = {}) {
  const chain = [startUrl];
  let current = startUrl;
  let finalStatus = 0;
  let loop = false;
  for (let i = 0; i < maxHops; i += 1) {
    let res;
    try {
      res = await headFn(current);
    } catch {
      finalStatus = 0; // ulaşılamadı
      break;
    }
    finalStatus = Number(res?.status) || 0;
    if (finalStatus >= 300 && finalStatus < 400 && res?.location) {
      const next = resolveUrl(res.location, current);
      if (!next) break;
      if (chain.includes(next)) { loop = true; chain.push(next); break; }
      chain.push(next);
      current = next;
      continue;
    }
    break; // 2xx / 4xx / 5xx → son
  }
  return { chain, finalStatus, finalUrl: current, hops: chain.length - 1, loop };
}

async function defaultGet(url) {
  const res = await safeGet(url, { maxRedirects: 5, validateStatus: () => true, maxContentLength: 2 * 1024 * 1024 });
  return {
    status: res.status,
    finalUrl: res.request?.res?.responseUrl || url,
    body: typeof res.data === 'string' ? res.data : '',
  };
}

/**
 * `getFn`i render bütçesiyle sarar: statik HTML JS-kabuk ise headless render'a
 * düşer, bütçe dolunca statik HTML'e geri döner.
 *
 * ⚠️⚠️ NEDEN GEREKLİ (09-03 kullanıcı isteği: "3b sitelerin okunabilmesini ve
 *    ölçülebilmesini sağla"). SEO tarafının TAMAMI bugüne kadar ham HTML
 *    okuyordu; Three.js/WebGL ya da herhangi bir SPA ile kurulmuş sitede
 *    denetim boş kabuğu görüyor ve "H1 yok, metin yok, başlık yok" diyordu.
 *    AI görünürlük tarafı (onboarding, semantik çıkarım, Boost doğrulama)
 *    render'ı zaten kullanıyordu, yani iki taraf AYNI SİTEYİ farklı görüyordu.
 *
 * ⚠️ CANVAS İÇERİĞİ YİNE OKUNMAZ ve bu bir eksiklik değil, sınır: render DOM'u
 *    çiziyor. İçerik gerçekten 3B sahnenin içindeyse (canvas'a çizilen yazı)
 *    o piksel, DOM değil; Google da okuyamaz. Çözüm okumak değil, sitenin o
 *    içeriği DOM'a da basması.
 *
 * ⚠️ SAYAÇ DIŞARIDA TUTULUYOR (kapanış): her `runSiteCrawl` çağrısı kendi
 *    bütçesini alıyor. Modül seviyesinde tutulsaydı bütçe süreç ömrü boyunca
 *    paylaşılır ve ikinci tarama render'sız kalırdı.
 */
export function renderBütçeliGet(getFn, durum, { renderFn } = {}) {
  return async function (url) {
    const r = await getFn(url);
    const body = r && typeof r.body === 'string' ? r.body : '';
    /* ⚠️ ENJEKTE EDİLMİŞ `renderFn` KAPIYI AÇAR. `isRenderEnabled()` VARSAYILAN
       render servisinin yapılandırılıp yapılandırılmadığını söylüyor; çağıran
       kendi renderleyicisini verdiyse o soru anlamsız. Bu ayrım olmadan
       fonksiyon enjeksiyonla test EDİLEMİYOR (ilk yazımda iki test yanlış
       sebeple kırıldı) ve `htmlWithRenderFallback`in `opts.enabled` kapısı da
       aynı gerekçeyle var. */
    const acik = Boolean(renderFn) || isRenderEnabled();
    if (!body || !acik) return r;
    if (durum.kullanilan >= MAX_RENDERS) { durum.butceDoldu = true; return r; }
    const html = await htmlWithRenderFallback(url, body, renderFn ? { renderFn, enabled: true } : {});
    if (html !== body) {
      durum.kullanilan += 1;
      durum.renderlenen.push(url);
      return { ...r, body: html, renderlendi: true };
    }
    return r;
  };
}

async function defaultHead(url) {
  const res = await safeGet(url, { maxRedirects: 0, validateStatus: () => true, maxContentLength: 256 * 1024 });
  return { status: res.status, location: res.headers?.location || null };
}

function pageTitle(html) {
  const $ = cheerio.load(String(html || ''));
  return $('title').first().text().replace(/\s+/g, ' ').trim().slice(0, 200);
}

/**
 * Tenant sitesini tarar: kırık link + redirect zinciri + duplicate içerik.
 * SSRF-güvenli + sınırlı + graceful. ASLA fırlatmaz. Enjekte-edilebilir
 * getFn/headFn/pageUrls (test/özel).
 */
/**
 * Bir siteyi tarar (DB'siz ÇEKİRDEK): kırık link + redirect zinciri + duplicate.
 * SSRF-güvenli + sınırlı + graceful. tenant & competitor wrapper'ları bunu paylaşır.
 * @returns {Promise<{brokenLinks,redirectChains,duplicates,pagesCrawled,linksChecked}>}
 */
async function runSiteCrawl(baseUrl, opts = {}) {
  const {
    getFn = defaultGet,
    headFn = defaultHead,
    pageUrls,
    maxPages = MAX_PAGES,
    maxLinks = MAX_LINKS,
  } = opts;
  // Sayfa listesi: verildiyse onu, yoksa sitemap keşfi, hep ana sayfa dahil.
  let pages = Array.isArray(pageUrls) ? pageUrls.slice() : null;
  if (!pages) {
    try {
      const discovered = await discoverSitemap(baseUrl, { maxUrls: maxPages });
      pages = Array.isArray(discovered?.pageUrls) ? discovered.pageUrls : [];
    } catch {
      pages = [];
    }
  }
  if (!pages.includes(baseUrl)) pages.unshift(baseUrl);
  pages = [...new Set(pages)].slice(0, maxPages);

  /* Render durumu bu çağrıya ÖZEL (gerekçe `renderBütçeliGet` başında). */
  const renderDurumu = { kullanilan: 0, butceDoldu: false, renderlenen: [] };
  const cekFn = renderBütçeliGet(getFn, renderDurumu, opts.renderFn ? { renderFn: opts.renderFn } : {});

  const crawledPages = [];
  const internalLinks = new Set();
  /* ⚠️ Ana sayfanın HTML'i on-page SEO puanı için ayrıca tutuluyor: `pages`
     dizisinin ilki HER ZAMAN `baseUrl` (yukarıda `unshift` ediliyor). */
  let girisHtml = '';
  for (const url of pages) {
    try {
      const r = await cekFn(url);
      const body = r.body || '';
      if (!girisHtml) girisHtml = body;
      crawledPages.push({
        url,
        finalUrl: r.finalUrl || url,
        status: Number(r.status) || 0,
        title: pageTitle(body),
        hash: contentHash(normalizeContentText(body)),
      });
      for (const link of extractLinks(body, url).internal) internalLinks.add(link);
    } catch (err) {
      logger.warn('[tech-crawl] sayfa fetch hatası → atlandı', { url, error: err.message });
    }
  }

  const linksToCheck = [...internalLinks].slice(0, maxLinks);
  const brokenLinks = [];
  const redirectChains = [];
  for (const link of linksToCheck) {
    const chain = await followRedirectChain(link, headFn);
    if (chain.finalStatus === 0 || chain.finalStatus >= 400) {
      brokenLinks.push({ url: link, status: chain.finalStatus });
    }
    if (chain.hops >= 1) {
      redirectChains.push({ url: link, finalUrl: chain.finalUrl, hops: chain.hops, loop: chain.loop, finalStatus: chain.finalStatus });
    }
  }

  /* ⚠️⚠️ KOPYA İÇERİK BULGUSU JS-KABUK SİTEDE BASTIRILIYOR (09-03). Render
     bütçesi (3 sayfa) dolduktan sonraki sayfalar STATİK HTML ile taranıyor ve
     bir SPA'da o kabukların hepsi BİREBİR AYNI. `findDuplicates` içerik
     hash'ine baktığı için her sayfayı "kopya içerik" ilan ederdi; müşteriye
     olmayan bir sorun raporlamak, bu deponun kaçındığı "veri yokluğunu bulgu
     gibi sunma" sınıfının bir örneği olurdu.
     ⚠️ Diğer denetimler ETKİLENMİYOR: kırık link ve yönlendirme zinciri durum
        kodlarına bakıyor, render'sız da doğru çalışıyor.
     ⚠️ Bastırma SESSİZ DEĞİL: `kopyaDenetimiAtlandi` sonuçta duruyor ve panel
        bunu söyleyebiliyor. */
  const kabukSite = renderDurumu.kullanilan > 0;
  const kopyaGuvenilir = !(kabukSite && renderDurumu.butceDoldu);
  const duplicates = kopyaGuvenilir ? findDuplicates(crawledPages) : [];

  /* ⚠️⚠️ ON-PAGE SEO PUANI (09-03 kullanıcı isteği: "seo puanını göstermeye
     çalış"). `analyzeOnPageSeo` bugüne kadar YALNIZ demo ucundan, rakip
     denetiminden ve içerik düzeltmeden çağrılıyordu; müşterinin KENDİ sitesi
     için hiç hesaplanmıyordu ve panelde `#seoTechScore` rozeti ölü markup
     olarak duruyordu.
     ⚠️ RENDER'LI HTML'DEN hesaplanıyor: statik kabuktan hesaplansaydı 3B/SPA
        sitede puan haksız yere sıfıra yakın çıkardı. Bu iki isteğin (okuma +
        puan) birbirine bağlı olma sebebi tam olarak bu.
     ⚠️ ASLA FIRLATMAZ: puan hesabı patlarsa tarama yine kaydediliyor. Teknik
        tarama ürünün teslim ettiği asıl şey; puan onun üstünde bir katman. */
  let onPage = null;
  try {
    if (girisHtml) onPage = analyzeOnPageSeo(girisHtml, { url: baseUrl });
  } catch (err) {
    logger.warn('[tech-crawl] on-page puan hesaplanamadı (atlandı)', { baseUrl, error: err.message });
  }

  return {
    brokenLinks,
    redirectChains,
    duplicates,
    pagesCrawled: crawledPages.length,
    linksChecked: linksToCheck.length,
    /* ⚠️ KONTROL EDİLEN LİNKLERİN KENDİSİ (10-13'te eklendi, sayı YETMİYOR).
       İki taramayı bulgu seviyesinde kıyaslarken (`services/seo/taramaKiyasi.js`)
       "bu kırık link düzeldi" demek, o linkin güncel taramada GERÇEKTEN kontrol
       edilmiş olmasını gerektiriyor; link kümesi `MAX_LINKS` ile kırpıldığı için
       bulgunun kaybolması tek başına düzeldiği anlamına gelmiyor. Sayı tutmak
       bunu ayırt ettirmiyordu, liste ettiriyor. Tavan zaten `MAX_LINKS` (40),
       yani `results` JSON'u şişmiyor. */
    checkedLinks: linksToCheck,
    onPage,
    render: {
      etkin: isRenderEnabled(),
      kullanilan: renderDurumu.kullanilan,
      butceDoldu: renderDurumu.butceDoldu,
      renderlenen: renderDurumu.renderlenen,
    },
    kopyaDenetimiAtlandi: !kopyaGuvenilir,
  };
}

async function persistCrawl({ tenantId, competitorId = null, results }) {
  return prisma.technicalCrawl.create({
    data: {
      tenantId,
      competitorId,
      results,
      brokenCount: results.brokenLinks.length,
      redirectCount: results.redirectChains.length,
      duplicateCount: results.duplicates.length,
    },
  });
}

/**
 * Tenant sitesini tarar. ASLA fırlatmaz; sonucu `skipped` + `reason` ile anlatır.
 *
 * ⚠️ SÖZLEŞME (çağıranın HTTP durumunu buna göre seçmesi gerekir, bkz.
 *    `controllers/insightsController.js` → `runTechnicalCrawl`):
 *      { skipped:false, checkId, ...sonuçlar }     → tarama koştu ve YAZILDI
 *      { skipped:true, reason:'no_tenant' }        → tenant kaydı yok
 *      { skipped:true, reason:'no_url' }           → tenant var, site adresi boş
 *      { skipped:true, reason:'error', error }     → tarama/kayıt patladı, satır YOK
 *    Bu üç `skipped` hâli AYNI ŞEY DEĞİL; hepsini 200 diye göstermek panelde
 *    "Teknik tarama tamamlandı" yalanı üretiyordu (08-14 ikinci tur bulgusu).
 *
 * ⚠️ SON DENEME DAMGASI TARAMADAN ÖNCE yazılıyor (`Tenant.technicalCrawlAttemptAt`).
 *    Bekleme kapısı eskiden yalnız yazılmış TechnicalCrawl satırına bakıyordu;
 *    satır tarama BİTİNCE yazıldığı için hata yolunda bekleme HİÇ kurulmuyordu ve
 *    ilk tarama sürerken gelen istekler de kapıdan geçiyordu (30/dk limitleyiciyle
 *    dakikada ~1500 dış istek). Damga yazılamazsa tarama yine de koşuyor: bekleme
 *    bir fren, taramanın ön koşulu değil.
 *
 * ⚠️⚠️ `damgaYaz:false` = DAMGAYI YAZMA (08-14 kapanış denetimi). Bekleme kapısı
 *    ADMIN'i muaf tutuyor (`middleware/crawlCooldown.js`) ama damga koşulsuz
 *    yazıldığı için destek sırasında operatörün koşturduğu tarama MÜŞTERİNİN kendi
 *    "Yeniden tara" düğmesini 10 dakika kilitliyordu; müşteri hiçbir şey yapmadan
 *    429 alıyordu. Damga müşteri kaynaklı yükün freni, operatör onu tüketmemeli.
 *    ⚠️ Bu, ADMIN taramasının müşteriyi HİÇ etkilemediği anlamına GELMEZ: BAŞARILI
 *       bir ADMIN taraması `TechnicalCrawl` satırı yazar ve kapı o satırı da
 *       görür, yani müşteri yine 429 alır. Orada bekleme DOĞRU: taze veri zaten
 *       yazıldı, hemen yeniden taramak müşterinin sitesine ikinci kez yüklenmek
 *       olurdu. Kapatılan tek şey, BAŞARISIZ destek taramasının müşteriden 10
 *       dakika çalması.
 */
export async function crawlTenantSite(tenantId, opts = {}) {
  const { damgaYaz = true } = opts;
  try {
    const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant) return { skipped: true, reason: 'no_tenant' };
    if (!tenant.url) return { skipped: true, reason: 'no_url' };
    /* ⚠️ SAYFA TAVANI ARTIK PAKETTEN (10-14). Eskiden `MAX_PAGES = 12` herkese
       sabitti: 40 sayfalık bir kurumsal sitede ürün "siteni taradım" derken
       sayfaların üçte birine bakıyordu ve müşterinin bunu görmesinin bir yolu
       yoktu. Tavan maliyet kalemi olduğu için PAKETE bağlandı, serbest
       bırakılmadı (her sayfa bir dış çekim + olası headless render).
       ⚠️ `opts.maxPages` HÂLÂ ÖNCELİKLİ: destek/ADMIN taraması ve testler
          tavanı açıkça verebiliyor; paket yalnız VARSAYILANI belirliyor.
       ⚠️ Plan okunamazsa eski sabit (12) kullanılıyor: sessizce üst pakete
          davranmak satılmamış kapasiteyi açardı. */
    let planTavani = null;
    try {
      const erisim = await getTenantPlanAccess(tenant);
      const n = Number(erisim?.limits?.seoTaramaSayfa);
      if (Number.isFinite(n) && n > 0) planTavani = n;
    } catch (err) {
      logger.warn('[tech-crawl] plan tavanı okunamadı, varsayılan kullanılıyor', { tenantId, error: err.message });
    }
    if (planTavani && opts.maxPages == null) opts = { ...opts, maxPages: planTavani };
    if (damgaYaz) {
      await prisma.tenant
        .update({ where: { id: tenantId }, data: { technicalCrawlAttemptAt: new Date() } })
        .catch((err) => logger.warn('[tech-crawl] deneme damgası yazılamadı', { tenantId, error: err.message }));
    }
    const results = await runSiteCrawl(tenant.url, opts);
    const check = await persistCrawl({ tenantId, competitorId: null, results });
    return { skipped: false, checkId: check.id, ...results };
  } catch (err) {
    logger.warn('[tech-crawl] tarama atlandı (degrade)', { tenantId, error: err.message });
    return { skipped: true, reason: 'error', error: err.message };
  }
}

/** Rakip sitesini tarar (#12-B). Sonuç sahibinin tenantId'si + competitorId ile saklanır. */
export async function crawlCompetitorSite(competitorId, opts = {}) {
  try {
    const competitor = await prisma.competitor.findUnique({ where: { id: competitorId } });
    if (!competitor?.url) return { skipped: true, reason: 'no_competitor' };
    const results = await runSiteCrawl(competitor.url, opts);
    const check = await persistCrawl({ tenantId: competitor.tenantId, competitorId, results });
    return { skipped: false, checkId: check.id, competitorId, ...results };
  } catch (err) {
    logger.warn('[tech-crawl] rakip tarama atlandı (degrade)', { competitorId, error: err.message });
    return { skipped: true, reason: 'error', error: err.message };
  }
}

/** Tenant'ın KENDİ crawl geçmişi (rakip crawl'ları hariç — competitorId null). */
export async function getTechnicalCrawlHistory(tenantId, { limit = 5 } = {}) {
  return prisma.technicalCrawl.findMany({
    where: { tenantId, competitorId: null },
    orderBy: { checkedAt: 'desc' },
    take: limit,
  });
}

/** Rakip-başına EN GÜNCEL crawl (#12-B). JS-filter (fakePrisma `not:null` belirsizliğinden kaçınır). */
export async function getCompetitorCrawls(tenantId, { limit = 50 } = {}) {
  const rows = await prisma.technicalCrawl.findMany({
    where: { tenantId },
    orderBy: { checkedAt: 'desc' },
    take: limit,
  });
  const latestByCompetitor = new Map();
  for (const r of rows) {
    if (r.competitorId && !latestByCompetitor.has(r.competitorId)) latestByCompetitor.set(r.competitorId, r);
  }
  return [...latestByCompetitor.values()];
}

export default {
  resolveUrl,
  extractLinks,
  normalizeContentText,
  contentHash,
  findDuplicates,
  followRedirectChain,
  crawlTenantSite,
  crawlCompetitorSite,
  getTechnicalCrawlHistory,
  getCompetitorCrawls,
};
