/**
 * Controllers Layer: GEO route handlers
 *
 * Extracts and validates request parameters, orchestrates the services, and
 * returns strictly formatted JSON. All handlers are wrapped with asyncHandler
 * upstream (in the routes layer) so thrown errors reach the global handler.
 */

import { AppError } from '../middleware/errorHandler.js';
import { calculateGeoScore } from '../services/geoScoringEngine.js';
import { analyzeOnPageSeo } from '../services/seo/onPageAudit.js';
import { analyzeMultimodal } from '../services/seo/multimodal.js';
import { analyzeCommerceReadiness } from '../services/seo/commerceReadiness.js';
import { analyzeNewsReadiness } from '../services/seo/haberSayfasi.js';
import { aiErisiminiDenetle } from '../services/geo/aiErisimi.js';
import { analyzeSiteDefects } from '../services/seo/siteKusurlari.js';
import { analyzeTeknikSaglik } from '../services/seo/teknikSaglik.js';
import { analyzeAccessibility } from '../services/seo/erisilebilirlik.js';
import { analyzeStructuredDataDetail } from '../services/seo/yapisalVeriDetayi.js';
import { analyzeInternationalReadiness } from '../services/seo/internationalReadiness.js';
import { analyzeGeoTechniques } from '../services/seo/geoTechniques.js';
import boostEngine, { resolveSchemaType } from '../services/boostEngine.js';
import { assertPublicHttpUrl, safeGet, FETCH_LIMITS } from '../services/ssrfGuard.js';
import env from '../config/env.js';
import { createAuditLeadReport } from '../services/growth/sharedReport.js';
import { cacheGet, cacheSet } from '../services/cache/redisCache.js';
/* ⚠️ companyName gönderilmediğinde ad host'tan türetiliyor. Kural ORTAK dosyada:
   MCP aracı da (services/mcp/server.js) aynı işi yapıyor ve iki kopya 08-14
   denetiminde aynı iki kusurla (Türkçe büyük harf + alt alan adı) yakalandı. */
import { deriveCompanyFromUrl } from '../services/companyName.js';

/**
 * Validate and normalize the shared request body parameters.
 * @param {object} body
 * @param {object} [opts]
 * @param {boolean} [opts.requireUrl=true]
 * @param {boolean} [opts.requireCompany=true] false → companyName yoksa host'tan türetilir
 * @returns {{
 *   companyName:string,
 *   industryKeywords:string[],
 *   websiteUrl:string,
 *   businessType:string,
 *   sector:string
 * }}
 */
function validateBody(body, opts = {}) {
  const requireUrl = opts.requireUrl !== false;
  const requireCompany = opts.requireCompany !== false;
  const data = body && typeof body === 'object' ? body : {};

  const companyName = typeof data.companyName === 'string' ? data.companyName.trim() : '';
  const websiteUrl = typeof data.websiteUrl === 'string' ? data.websiteUrl.trim() : '';
  const businessType = typeof data.businessType === 'string' ? data.businessType.trim() : '';
  const sector = typeof data.sector === 'string' ? data.sector.trim() : '';

  let industryKeywords = data.industryKeywords;
  if (typeof industryKeywords === 'string') {
    industryKeywords = industryKeywords
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);
  }
  if (!Array.isArray(industryKeywords)) {
    industryKeywords = [];
  }

  /* ⚠️⚠️ SIRA ÖNEMLİ: companyName kontrolü URL kontrolünden SONRA. Eskiden
     önceydi ve yalnız `websiteUrl` gönderen çağıran "companyName gerekli"
     hatası alıyordu, yani asıl eksiğini hiç öğrenemiyordu. */
  if (requireUrl) {
    if (!websiteUrl) {
      throw new AppError('Field "websiteUrl" is required and must be a non-empty string.', 400);
    }
    let parsed;
    try {
      parsed = new URL(websiteUrl);
    } catch {
      throw new AppError(`Field "websiteUrl" is not a valid URL: "${websiteUrl}".`, 400);
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new AppError('Field "websiteUrl" must use http or https.', 400);
    }
  }

  /* ⚠️⚠️ `/api/audit` İÇİN companyName ARTIK OPSİYONEL (08-14 sözleşme düzeltmesi).
     ÖLÇÜLDÜ: `public/openapi.json` `required: ["websiteUrl"]` diyordu ama uç
     companyName'i de zorunlu tutuyordu; şemaya uyan bir Custom GPT Action
     yalnız `websiteUrl` gönderip 400 alıyordu. Aracı asıl AI ajanlarına
     sunuyoruz, yani kırık olan taraf sözleşmeydi.
     İki seçenekten (şemaya `required` eklemek / kodu opsiyonel yapmak) ikincisi
     seçildi: (1) ajan için daha az sürtünme, (2) MCP zaten host'tan türetiyordu
     (davranış orada doğrulanmıştı, iki yüzey artık aynı), (3) geriye dönük
     UYUMLU: companyName gönderen mevcut çağıranlar (panel, curl) etkilenmiyor.
     ⚠️ `/api/boost` HÂLÂ ZORUNLU TUTUYOR ve tutmalı: orada ad JSON-LD
        Organization'a yazılıyor, host'tan uydurulmuş bir marka adını canlı
        siteye gömmek yanlış veri üretir. */
  if (!companyName && requireCompany) {
    throw new AppError('Field "companyName" is required and must be a non-empty string.', 400);
  }

  // Buraya boş companyName ile ancak requireCompany=false iken gelinir (üstte fırlatıldı).
  return {
    companyName: companyName || deriveCompanyFromUrl(websiteUrl),
    industryKeywords,
    websiteUrl,
    businessType,
    sector,
  };
}

/**
 * Fetch the raw HTML for a URL. On any network failure, synthesize a small
 * deterministic placeholder document so the audit still returns a score while
 * flagging that the live page could not be retrieved.
 * @param {string} websiteUrl
 * @returns {Promise<{ html:string, fetched:boolean, note?:string }>}
 */
async function fetchHtml(websiteUrl) {
  try {
    // SSRF: redirect & DNS-rebinding korumalı fetch (auditHandler ayrıca ön-doğrular).
    const response = await safeGet(websiteUrl, {
      timeout: 8000,
      maxRedirects: 2,
      responseType: 'text',
      // Bu yol POST /api/audit'ten beslenir ve o uç KİMLİK DOĞRULAMASIZ.
      // Sitedeki en maruz fetch burası → 8MB emniyet tavanı yerine sayfa-HTML limiti.
      maxContentLength: FETCH_LIMITS.PAGE_HTML,
      // Accept any 2xx/3xx; treat 4xx/5xx as a soft failure below.
      validateStatus: (status) => status >= 200 && status < 400,
      headers: {
        'User-Agent': 'GEO-SaaS-Auditor/1.0 (+https://geosaas.io)',
        Accept: 'text/html,application/xhtml+xml',
      },
    });
    const html = typeof response.data === 'string'
      ? response.data
      : String(response.data ?? '');
    /* ⚠️⚠️ BAŞLIKLAR, DURUM ve SON ADRES ARTIK DÖNÜYOR (2026-09-10).
       Önce yalnız `html` dönüyordu ve bu bilgi ATILIYORDU; oysa teknik sağlık
       denetimi (`analyzeTeknikSaglik`) tam olarak buna dayanıyor ve EK AĞ
       İSTEĞİ GEREKTİRMİYOR. Aynı yanıttan geliyor.
       ⚠️ Son adres axios'ta iki yerde durabiliyor (Node'da `request.res
          .responseUrl`, başka ortamlarda `request.responseURL`); ikisi de
          yoksa istenen adres kullanılıyor. */
    const finalUrl =
      response?.request?.res?.responseUrl ||
      response?.request?.responseURL ||
      websiteUrl;
    return {
      html,
      fetched: true,
      headers: response?.headers || null,
      status: response?.status ?? null,
      finalUrl,
      bayt: Buffer.byteLength(html, 'utf8'),
    };
  } catch (err) {
    const placeholder = [
      '<!doctype html><html><head>',
      `<title>${websiteUrl}</title>`,
      '</head><body><h1>Unreachable Page</h1>',
      '<p>The live page could not be retrieved for analysis.</p>',
      '</body></html>',
    ].join('');
    return {
      html: placeholder,
      fetched: false,
      note: `Live fetch failed (${err.code || err.message}); scored placeholder document.`,
      /* ⚠️ Başarısız dalda başlık YOK ve `null` dönüyor: boş nesne dönmek
         "başlıklar okundu, hiçbiri yoktu" anlamına gelir ve teknik sağlık
         bloğu o hâlde yanlışlıkla "sıkıştırma yok" derdi. */
      headers: null,
      status: null,
      finalUrl: websiteUrl,
      bayt: Buffer.byteLength(placeholder, 'utf8'),
    };
  }
}

/**
 * POST /api/audit
 * Runs the deterministic GEO scoring engine against the target website.
 */
export async function auditHandler(req, res) {
  const {
    companyName,
    industryKeywords,
    websiteUrl,
    businessType,
    sector,
    // companyName opsiyonel: yoksa host'tan türetilir (gerekçe validateBody içinde;
    // `public/openapi.json` ile birebir aynı sözleşme).
  } = validateBody(req.body, { requireCompany: false });

  // Cache (D): aynı URL kısa sürede tekrar taranırsa canlı fetch + skorlama tekrarlanmaz.
  // Yalnız başarılı taramayı 10dk cache'le; Redis yoksa cacheGet null → normal akış.
  const cacheKey = `audit:v1:${websiteUrl}:${businessType || ''}:${sector || ''}`;
  let computed = await cacheGet(cacheKey);
  if (!computed) {
    // SSRF koruması: oturumsuz/public uç; iç ağ adresleri çekilemez.
    try {
      await assertPublicHttpUrl(websiteUrl);
    } catch (err) {
      throw new AppError(err.message || 'Bu URL taranamaz.', 400);
    }

    /* ⚠️⚠️ ERİŞİM DENETİMİ SAYFA ÇEKMEYLE PARALEL. Üç yardımcı dosyayı
       (robots.txt, llms.txt, sitemap.xml) ayrı ayrı beklemek denetimi
       saniyelerce uzatırdı; ikisi de yalnız adrese ihtiyaç duyuyor.
       ⚠️ `catch` ZORUNLU: erişim bloğu YARDIMCI bir ölçüm ve düşmesi tüm
          denetimi düşürmemeli. Hata hâlinde `null` dönüyor ve yanıtta
          `erisim: null` görünüyor, yani "sorun yok" DEMİYOR. */
    const [sayfa, erisimComputed] = await Promise.all([
      fetchHtml(websiteUrl),
      aiErisiminiDenetle(websiteUrl).catch(() => null),
    ]);
    const { html, fetched: live, note: fetchNote, headers: yanitBasliklari, finalUrl, bayt } = sayfa;
    const sectorSignals = [sector, ...industryKeywords].filter(Boolean);
    const inferredSchemaType = sectorSignals.length ? resolveSchemaType(sectorSignals) : '';
    const expectedSchemaType = businessType && businessType !== 'Organization'
      ? businessType
      : inferredSchemaType && inferredSchemaType !== 'Organization'
        ? inferredSchemaType
        : businessType || undefined;
    const reportComputed = calculateGeoScore(websiteUrl, html, { expectedSchemaType });
    const seoComputed = analyzeOnPageSeo(html, { url: websiteUrl });
    // GEO içerik teknikleri (Princeton): kaynak/istatistik/alıntı/SSS sinyalleri + öneri.
    const geoTech = analyzeGeoTechniques(html);
    // E3: multimodal hazırlık (görsel/video/Speakable); aynı HTML, ek ağ maliyeti yok.
    const multimodalComputed = analyzeMultimodal(html);
    // E2: AI-shopping hazırlığı (yalnız ticaret sayfalarında applicable); aynı HTML.
    const commerceComputed = analyzeCommerceReadiness(html);
    // F4: i18n/hreflang uluslararası hazırlık (aynı HTML).
    const internationalComputed = analyzeInternationalReadiness(html);
    /* ⚠️⚠️ HABER HAZIRLIĞI (2026-09-08). Denetim haber sitelerinde de koşuyordu
       ama HABER OLARAK değil: üç KPI site türünden bağımsız ve sektör
       profillerinin hepsi işletme odaklıydı, yani kusursuz `NewsArticle`
       işaretlemesi olan bir yayın bunun için hiç puan almıyordu. Ticaret
       tarafının karşılığı (`analyzeCommerceReadiness`) zaten vardı; bu onun
       kardeşi ve AYNI HTML üzerinde koşuyor, ek ağ maliyeti yok. */
    const newsComputed = analyzeNewsReadiness(html);
    /* ⚠️⚠️ KUSURLAR HAZIRLIKTAN AYRI (2026-09-10 kullanıcı: "websitedeki
       kusurları da fark etmeli"). `seo` bloğu HAZIRLIK ölçüyor (başlık
       uzunluğu uygun mu); bu blok ARIZA arıyor (sayfa noindex mi, karışık
       içerik var mı, bağlantılar ölü mü). İkisini aynı listeye katmak
       "başlık 8 karakter kısa" ile "hiçbir yerde görünmüyorsun" bulgularını
       eşitlerdi. Aynı HTML, ek ağ maliyeti YOK. */
    const kusurComputed = analyzeSiteDefects(html, { url: websiteUrl });
    /* ⚠️ TEKNİK SAĞLIK: sayfanın içeriği değil, NASIL TESLİM EDİLDİĞİ
       (https/HSTS, sıkıştırma, charset başlığı, HTML ağırlığı, engelleyici
       betik, yönlendirme, içeriğin JS'e bağlı olması). Girdisi zaten elde
       olan yanıt; ek ağ isteği YOK. */
    const teknikComputed = analyzeTeknikSaglik({ html, headers: yanitBasliklari, url: websiteUrl, finalUrl, bayt });
    /* ⚠️ ERİŞİLEBİLİRLİK: denetimde hiç yoktu. `imageAlt`/`lang` (onPageAudit)
       ve etiketsiz form (siteKusurlari) TEKRARLANMIYOR; bu modül geri kalanını
       ölçüyor. Renk kontrastı ve odak görünürlüğü BURADA YOK, tarayıcı ister. */
    const erisilebilirlikComputed = analyzeAccessibility(html);
    /* ⚠️ YAPISAL VERİ DETAYI: skor "57" diyor, bu blok NEDEN 57 olduğunu
       söylüyor (kaç blok, hangi tipler, bozuk JSON var mı, hangi önerilen
       alan eksik). Skora karışmıyor. */
    const yapisalDetayComputed = analyzeStructuredDataDetail(html);
    computed = { report: reportComputed, seo: seoComputed, geoTechniques: geoTech, multimodal: multimodalComputed, commerce: commerceComputed, news: newsComputed, international: internationalComputed, erisim: erisimComputed, kusurlar: kusurComputed, teknik: teknikComputed, erisilebilirlik: erisilebilirlikComputed, yapisalDetay: yapisalDetayComputed, fetched: live, note: fetchNote || null };
    if (live) await cacheSet(cacheKey, computed, 600);
  }
  const { report, seo, geoTechniques, multimodal, commerce, news, international, erisim, kusurlar, teknik, erisilebilirlik, yapisalDetay, fetched, note } = computed;

  // Lead-magnet (#8): istenirse public taramadan login'siz paylaşılabilir rapor üret.
  let shared = null;
  if (req.body?.share && fetched) {
    try {
      const lead = await createAuditLeadReport({ url: websiteUrl, company: companyName, geo: report, seo }, { ttlDays: 30 });
      if (lead?.token) shared = { token: lead.token, url: `${env.AUTH_PUBLIC_BASE_URL || ''}/r/${lead.token}` };
    } catch { /* paylaşım opsiyonel; audit'i bozma */ }
  }

  res.status(200).json({
    error: false,
    type: 'audit',
    company: companyName,
    industryKeywords,
    fetched,
    note: note || null,
    report,
    seo,
    geoTechniques,
    multimodal,
    commerce,
    news,
    /* ⚠️ ERİŞİM: sayfanın İÇİ değil, motorun sayfayı okuyup okuyamadığı.
       Kritik engel varsa `erisim.aiEngeli.sorunVar` true olur ve o bulgu
       skorun ÖNÜNE konmalı: robots.txt kapalıyken sayfa içi iyileştirmenin
       karşılığı yok. Skora KARIŞMIYOR, gerekçesi `services/geo/aiErisimi.js`
       başında (kıyaslanabilirlik). */
    erisim,
    /* ⚠️ KUSURLAR: hazırlık değil arıza. `sayim.engel > 0` ise o bulgular
       skorun ÖNÜNE konmalı (ör. noindex varken şema önerisi anlamsız). */
    kusurlar,
    /* ⚠️ TEKNİK: aktarım ve ağırlık. `olculenler` ham sayıları taşıyor ki
       panel kendi eşiğini kurabilsin; `bulgular` yorumlanmış hâli. */
    teknik,
    /* ⚠️ Erişilebilirlik ve yapısal veri detayı: ikisi de skora karışmıyor,
       ikisi de bulgu listesi döndürüyor. `olculemeyen` alanı neyin
       ölçülmediğini AÇIKÇA söylüyor (renk kontrastı vb.). */
    erisilebilirlik,
    yapisalDetay,
    international,
    shared,
  });
}

/* ⚠️⚠️ `boostHandler` ve `deploymentsHandler` KALDIRILDI (08-18).
 *
 * İkisi de eski bir demo yüzeyiydi ve HİÇBİR TÜKETİCİSİ YOKTU: landing'de,
 * panelde, testlerde çağıran yok. Buna karşılık gerçek maliyetleri vardı:
 *
 *   · `/api/boost` KİMLİKSİZDİ ve her istekte `config/mockStore.json`'a
 *     SENKRON yazıyordu (`fs.readFileSync` + `fs.writeFileSync`), diziye
 *     sınırsız `push` ile. Tavan, TTL, budama yoktu. Dosya büyüdükçe her
 *     istek Node olay döngüsünü TÜM SÜREÇ için blokluyordu; IP döndüren biri
 *     API'yi yavaşlatabilir ve diski doldurabilirdi.
 *   · Yanıtı `activeDeployments` listesinin TAMAMINI döndürüyordu: bugüne
 *     kadar girilmiş her `companyName`, `websiteUrl` ve `clientId`. Yani
 *     aday müşteri listesi kimliksiz okunabiliyordu. (`/api/deployments`
 *     08-18'de ADMIN kapısına alınmıştı; bu uç aynı veriyi kimliksiz
 *     veriyordu, yani o kapı yarım kalmıştı.)
 *   · "Anonymous trial deployment" kabul ediyordu, yani abonelik kapısı da
 *     fiilen yoktu.
 *
 * ⚠️ `services/boostEngine.js` KALIYOR ve kaldırılmamalı: `generateSemanticAssets`
 *    ve `generateLlmTxt` gerçek üretim yollarında kullanılıyor (onboarding,
 *    içerik taslakları, kuyruk işlemcileri). Kaldırılan yalnız mockStore'a
 *    YAZAN yol; `simulateWebhookDeploy` ve mock `listDeployments` başka
 *    hiçbir yerden çağrılmıyordu.
 */
