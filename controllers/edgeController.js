/**
 * Edge Controller — Cloudflare Worker köprüsü.
 *
 * GET /api/edge/assets/:tenantId
 *   - Güvenlik: yalnız tenant-scoped, döndürülebilir x-edge-key.
 *   - Hız: önce Redis (TTL 5dk), yoksa Prisma AssetCache.
 *   - Çıktı: Worker'ın HTMLRewriter'ı için scriptBlock (JSON-LD) + llms.txt.
 *
 * GET /api/edge/coaching/:tenantId
 *   - WordPress eklentisinin AI Site Copilot paneli için güvenli, tenant-scoped
 *     teşhis + içerik aksiyonları.
 */

import prisma from '../services/db/prisma.js';
import { metaTagsHtmlBlock } from '../services/seo/metaTags.js';
import { cacheGet, cacheSet } from '../services/cache/redisCache.js';
import { AppError } from '../middleware/errorHandler.js';
import { verifyEdgeApiKey } from '../services/edgeApiKeys.js';
import { buildCitationCoaching } from '../services/insights/coaching.js';
import { latestCompleteMetric } from '../services/citation/measurement.js';
import {
  listTenantContentDrafts,
  markContentDraftPublished,
} from '../services/content/contentDrafts.js';
import { recordAiReferralHit, recordAiCrawlHit, recordAiConversion } from '../services/attribution/aiTraffic.js';
import { resolveEdgeContent } from '../services/connectors/edgeConnector.js';
import { canonicalUrlKey, edgePageCacheKey } from '../services/studio/urlKey.js';
import { maybeForwardGa4 } from '../services/attribution/ga4Forward.js';
import { assertTenantInjectorAccess } from '../middleware/planAccess.js';
import { makbuzIsle } from '../services/coding/makbuz.js';

const EDGE_CACHE_TTL = 300; // 5 dakika

/* ⚠️⚠️ BULUNAMADI YANITININ ÖMRÜ AYRI VE KISA (08-19'da ölçüldü).
   `GET /api/edge/page/:tenantId?path=...` önbellek anahtarına normalize edilmiş
   yolu ve sorguyu koyuyor (`services/studio/urlKey.js` → `edgePageCacheKey`).
   `?rand=1`, `?rand=2` ya da `/olmayan-1`, `/olmayan-2` her seferinde YENİ bir
   anahtar açıyor ve BULUNAMAYAN sonuç da ({found:false}) 300 saniye yazılıyordu.
   `edgeLimiter` IP başına 5000/dk olduğu için tek bir istemci 5 dakikada
   ~25.000 kalıcı anahtar bırakabiliyordu (girdi başına ~250 bayt ile ~6 MB, ve
   bu Redis BullMQ kuyruğuyla PAYLAŞILAN örnek). Geçersiz kılma yalnız kanonik
   anahtarı siliyor, varyantları değil; yani çöp yalnız TTL ile eriyor.

   ⚠️ NEDEN "HİÇ ÖNBELLEKLEME" DEĞİL. Bir sitedeki sayfaların ÇOĞUNDA Studio
      içeriği yok; negatif yanıt sıcak yol. Önbelleği tamamen kaldırmak her
      sayfa görüntülemesini `resolveEdgeContent`in iki Postgres sorgusuna
      düşürürdü (aynı 5000/dk tavanıyla saniyede ~83 sorgu). Redis'te 30
      saniyelik küçük bir kayıt, Postgres'te sürekli sorgudan ucuz.

   ⚠️ 30 SANİYE İKİ TARAFI DA ÖLÇEREK: kalıcı anahtar sayısı 10 kat azalıyor
      (5 dakikada ~25.000 yerine ~2.500) ve `urlKey.js`te belgelenen TERS
      GECİKME de aynı oranda küçülüyor: yeni bir teslim, daha önce 404
      önbelleğe girdiyse 5 dakika değil en fazla 30 saniye görünmez kalıyor. */
const EDGE_BULUNAMADI_TTL = 30;

function headerValue(req, name) {
  const value = req.headers[name];
  return Array.isArray(value) ? value[0] : value;
}

/** Tenant bazlı x-edge-key'i doğrular. Global/legacy secret kabul edilmez. */
export async function assertEdgeAccess(req, tenantId) {
  const edgeKey = headerValue(req, 'x-edge-key');
  const auth = await verifyEdgeApiKey(tenantId, edgeKey);
  if (!auth.ok) throw new AppError(auth.message, auth.statusCode);
  await assertTenantInjectorAccess(tenantId);
  return auth;
}

export async function edgeAssetsHandler(req, res) {
  const { tenantId } = req.params;
  await assertEdgeAccess(req, tenantId);
  const cacheKey = `edge:assets:${tenantId}`;

  const cached = await cacheGet(cacheKey);
  if (cached) {
    res.setHeader('X-Cache', 'HIT');
    return res.status(200).json(cached);
  }

  const assets = await prisma.assetCache.findMany({
    where: { tenantId },
    select: { assetType: true, content: true, version: true },
  });
  if (!assets.length) {
    throw new AppError(`Bu tenant için varlık bulunamadı: ${tenantId}`, 404);
  }

  const jsonLd = assets.find((a) => a.assetType === 'JSON_LD');
  const llms = assets.find((a) => a.assetType === 'LLMS_TXT');
  const metaAsset = assets.find((a) => a.assetType === 'META_TAGS');

  // SEO meta etiketleri (Faz 2): title/description injector tarafından DEĞİŞTİRİLİR;
  // metaBlock yalnız Open Graph içerir (additive, güvenle eklenir).
  let meta = null;
  let metaBlock = '';
  if (metaAsset?.content) {
    try {
      meta = JSON.parse(metaAsset.content);
      metaBlock = metaTagsHtmlBlock(meta);
    } catch { /* bozuk META_TAGS JSON → sessizce atla */ }
  }

  const payload = {
    tenantId,
    scriptBlock: jsonLd?.content || '',
    llmsTxt: llms?.content || '',
    meta, // { title, description, og } — injector title/description'ı değiştirir
    metaBlock, // OG <meta> HTML (additive)
    version: jsonLd?.version || 0,
  };

  await cacheSet(cacheKey, payload, EDGE_CACHE_TTL);
  res.setHeader('X-Cache', 'MISS');
  return res.status(200).json(payload);
}

/**
 * GET /api/edge/llms-txt/:tenantId
 * AI botları için semantik llms.txt (Markdown). x-edge-key + Redis (5dk).
 * Önce Tenant.aiKnowledgeBase, yoksa AssetCache LLMS_TXT'e düşer.
 */
export async function edgeLlmsTxtHandler(req, res) {
  const { tenantId } = req.params;
  await assertEdgeAccess(req, tenantId);
  const cacheKey = `edge:llmstxt:${tenantId}`;

  const cached = await cacheGet(cacheKey);
  if (cached && typeof cached.markdown === 'string') {
    res.setHeader('X-Cache', 'HIT');
    return res.type('text/markdown; charset=utf-8').send(cached.markdown);
  }

  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { llmsTxtContent: true },
  });
  const markdown = tenant?.llmsTxtContent || null;
  if (!markdown) {
    // DİREKTİF: içerik yoksa 404.
    throw new AppError(`Bu tenant için llms.txt bulunamadı: ${tenantId}`, 404);
  }

  await cacheSet(cacheKey, { markdown }, EDGE_CACHE_TTL);
  res.setHeader('X-Cache', 'MISS');
  return res.type('text/markdown; charset=utf-8').send(markdown);
}

/**
 * GET /api/edge/page/:tenantId?path=/hizmetler
 *
 * SAYFA seviyesinde Studio içeriği — Worker"ın per-page yeniden yazma yolu.
 *
 * ⚠️⚠️ SERVİS KAYNAĞI DAĞITIM KAYDININ KENDİSİ. Ayrı bir "yayın tablosu"
 *    tutmuyoruz: edge, o doküman için DELIVERED/LIVE/VERIFIED durumundaki EDGE
 *    dağıtımının manifestini okuyor. Böylece "teslim edildi" ile "servis edilen
 *    içerik" arasında sapma İMKÂNSIZ; ikisi aynı satır.
 *
 * ⚠️ PENDING SERVİS EDİLMEZ: henüz makbuzu doğrulanmamış bir içerik canlıya
 *    çıkmamalı.
 *
 * ⚠️ 404 NORMAL BİR CEVAP. Worker bunu "bu sayfa için Studio içeriği yok" diye
 *    okur ve orijinal sayfaya DOKUNMAZ. Hata gibi davranmak, içeriği olmayan
 *    her sayfada gereksiz alarm üretirdi.
 */
export async function edgePageHandler(req, res) {
  const { tenantId } = req.params;
  await assertEdgeAccess(req, tenantId);

  const rawPath = typeof req.query.path === 'string' ? req.query.path : '/';
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { url: true } });
  if (!tenant?.url) throw new AppError('Tenant adresi tanımlı değil.', 404);

  /* ⚠️⚠️ YORUM BİR KİLİT VAAT EDİYORDU, KOD ONU YAPMIYORDU (08-17 düzeltmesi).
     `new URL(rawPath, taban)` mutlak bir adres verilirse TABANI TAMAMEN YOK
     SAYIYOR: `new URL('https://baska.com/x', 'https://musteri.com')` sonucu
     `https://baska.com/x`. Protokol-göreli `//baska.com/x` de aynı.
     Gerçek sınır aşağıdaki `where: { tenantId, canonicalUrlKey }` sorgusu olduğu
     için başka müşterinin içeriği SIZMIYORDU; ama Redis'e `edge:page:<tenant>:
     <rastgele-host>/<yol>` biçiminde çöp anahtar yazdırılabiliyordu ve daha
     önemlisi, yorumun tarif ettiği koruma yoktu. Bu depoda "yorum ile kodun
     ayrışması" ölçülmüş bir hata sınıfı: koruma ya yazılmalı ya yorumdan
     silinmeli. Yazıldı. */
  if (!rawPath.startsWith('/') || rawPath.startsWith('//')) {
    throw new AppError('Yol "/" ile başlamalı ve mutlak adres olmamalı.', 400);
  }
  let absoluteUrl;
  try {
    absoluteUrl = new URL(rawPath, tenant.url).toString();
  } catch {
    throw new AppError('Geçersiz yol.', 400);
  }

  const cacheKey = edgePageCacheKey(tenantId, absoluteUrl, rawPath);
  const cached = await cacheGet(cacheKey);
  if (cached) {
    res.setHeader('X-Cache', 'HIT');
    return res.status(cached.found ? 200 : 404).json(cached);
  }

  const resolved = await resolveEdgeContent(tenantId, absoluteUrl);
  const payload = resolved.found
    ? {
      found: true,
      seo: resolved.seo,
      revisionId: resolved.revisionId,
      deploymentId: resolved.deploymentId,
      state: resolved.state,
    }
    : { found: false };

  // ⚠️ Bulunan içerik 5 dakika, bulunamayan 30 saniye. Gerekçe dosyanın
  //    başındaki `EDGE_BULUNAMADI_TTL` notunda (anahtar şişmesi + ters gecikme).
  await cacheSet(cacheKey, payload, payload.found ? EDGE_CACHE_TTL : EDGE_BULUNAMADI_TTL);
  res.setHeader('X-Cache', 'MISS');
  return res.status(payload.found ? 200 : 404).json(payload);
}

/**
 * GET /api/edge/coaching/:tenantId
 * WordPress adminindeki AI Site Copilot için ölçümü aksiyona çeviren JSON.
 */
export async function edgeCoachingHandler(req, res) {
  const { tenantId } = req.params;
  await assertEdgeAccess(req, tenantId);
  const cacheKey = `edge:coaching:${tenantId}`;

  const cached = await cacheGet(cacheKey);
  if (cached) {
    res.setHeader('X-Cache', 'HIT');
    return res.status(200).json(cached);
  }

  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    include: {
      assets: { select: { assetType: true, version: true, updatedAt: true } },
    },
  });
  if (!tenant) {
    throw new AppError(`Tenant bulunamadı: ${tenantId}`, 404);
  }

  const [metricCandidates, competitors] = await Promise.all([
    prisma.citationMetric.findMany({ where: { tenantId }, orderBy: { scannedAt: 'desc' }, take: 100 }),
    prisma.competitor.findMany({ where: { tenantId } }),
  ]);
  const latestMetric = latestCompleteMetric(metricCandidates);

  const scanned = competitors.filter(
    (competitor) => competitor.status === 'SCANNED' && typeof competitor.baselineScore === 'number'
  );
  const clientScore = latestMetric?.score ?? 0;
  const avgCompetitorScore = scanned.length
    ? Math.round((scanned.reduce((sum, competitor) => sum + competitor.baselineScore, 0) / scanned.length) * 100) / 100
    : 0;
  const clientGap = Math.round((clientScore - avgCompetitorScore) * 100) / 100;

  const payload = {
    error: false,
    tenant: {
      id: tenant.id,
      name: tenant.name,
      url: tenant.url,
      businessType: tenant.businessType,
    },
    scannedAt: latestMetric?.scannedAt || null,
    clientScore,
    avgCompetitorScore,
    clientGap,
    coaching: buildCitationCoaching({
      tenant,
      metric: latestMetric,
      competitors: scanned,
      clientScore,
      avgCompetitorScore,
      clientGap,
    }),
  };

  await cacheSet(cacheKey, payload, EDGE_CACHE_TTL);
  res.setHeader('X-Cache', 'MISS');
  return res.status(200).json(payload);
}

/** Yalnız panelde onaylanmış ve henüz yayınlanmamış gerçek içerik taslakları. */
export async function edgeContentDraftsHandler(req, res) {
  const { tenantId } = req.params;
  await assertEdgeAccess(req, tenantId);
  const cacheKey = `edge:content-drafts:${tenantId}`;
  const cached = await cacheGet(cacheKey);
  if (cached) {
    res.setHeader('X-Cache', 'HIT');
    return res.status(200).json(cached);
  }

  const drafts = await listTenantContentDrafts(tenantId, { approvedOnly: true });
  const payload = { error: false, drafts };
  await cacheSet(cacheKey, payload, EDGE_CACHE_TTL);
  res.setHeader('X-Cache', 'MISS');
  return res.status(200).json(payload);
}

/** WordPress başarılı yayından sonra taslağın yaşam döngüsünü kapatır. */
export async function edgeContentDraftPublishedHandler(req, res) {
  const { tenantId, draftId } = req.params;
  await assertEdgeAccess(req, tenantId);
  const draft = await markContentDraftPublished(tenantId, draftId, req.body);
  return res.status(200).json({ error: false, draft });
}

/**
 * POST /api/edge/visit/:tenantId
 * WP eklentisi/edge, AI motorundan gelen bir ziyareti raporlar (beacon).
 * Gövde: { referrer, path }. Motoru SUNUCU, Referer host'undan kendisi belirler
 * (istemci etiketine güvenmez). AI motoru değilse sessizce yok sayılır → 202.
 * Gizlilik: IP/UA/tam referrer URL saklanmaz (yalnız motor + path + host).
 */
export async function edgeVisitHandler(req, res) {
  const { tenantId } = req.params;
  await assertEdgeAccess(req, tenantId);
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const referrer = typeof body.referrer === 'string' ? body.referrer : '';
  const path = typeof body.path === 'string' ? body.path : '/';
  const result = await recordAiReferralHit({ tenantId, referrer, path });
  // F3 — GA4 köprüsü: tenant yapılandırdıysa AI ziyaretini GA4'e ilet (fire-and-forget).
  if (result.recorded) maybeForwardGa4(tenantId, 'ai_referral', { engine: result.engine, page_path: path }).catch(() => {});
  return res.status(202).json({ error: false, recorded: result.recorded, engine: result.engine || null });
}

/**
 * POST /api/edge/crawl/:tenantId
 * WP eklentisi/edge, bir AI tarayıcısının (GPTBot/ClaudeBot…) sayfa çekimini raporlar.
 * Gövde: { userAgent, path }. Botu SUNUCU User-Agent'tan kendisi belirler.
 * AI tarayıcısı değilse sessizce yok sayılır → 202. (User-Agent taklit edilebilir:
 * "beyan", kesin ölçüm değil.)
 */
export async function edgeCrawlHandler(req, res) {
  const { tenantId } = req.params;
  await assertEdgeAccess(req, tenantId);
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const userAgent = typeof body.userAgent === 'string' ? body.userAgent : '';
  const path = typeof body.path === 'string' ? body.path : '/';
  const result = await recordAiCrawlHit({ tenantId, userAgent, path });
  return res.status(202).json({ error: false, recorded: result.recorded, bot: result.bot || null });
}

/**
 * POST /api/edge/conversion/:tenantId
 * WP eklentisi/edge, AI-atıflı bir DÖNÜŞÜMÜ raporlar (form/arama/e-posta/satın alma…).
 * Gövde: { referrer, type, value, currency, path }. Motoru SUNUCU referrer'dan
 * belirler (istemci etiketine güvenmez); referrer AI motoru değilse kaydetmez → 202.
 */
export async function edgeConversionHandler(req, res) {
  const { tenantId } = req.params;
  await assertEdgeAccess(req, tenantId);
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const referrer = typeof body.referrer === 'string' ? body.referrer : '';
  const type = typeof body.type === 'string' ? body.type : '';
  const currency = typeof body.currency === 'string' ? body.currency : '';
  const path = typeof body.path === 'string' ? body.path : '/';
  const result = await recordAiConversion({ tenantId, referrer, type, value: body.value, currency, path });
  // F3 — GA4 köprüsü: AI-atıflı dönüşümü GA4'e ilet (fire-and-forget).
  if (result.recorded) maybeForwardGa4(tenantId, 'ai_conversion', { engine: result.engine, conversion_type: type, value: body.value }).catch(() => {});
  return res.status(202).json({ error: false, recorded: result.recorded, engine: result.engine || null });
}

export default {
  edgeAssetsHandler,
  edgeLlmsTxtHandler,
  edgePageHandler,
  edgeCoachingHandler,
  edgeContentDraftsHandler,
  edgeContentDraftPublishedHandler,
  edgeVisitHandler,
  edgeCrawlHandler,
  edgeConversionHandler,
};

/* ═══════════════════ GÖVDE DEĞİŞİKLİKLERİ (WordPress çekiyor) ═══════════════════ */

/**
 * `GET /api/v1/edge/govde/:tenantId?sayfa=<url>`
 *
 * ⚠️⚠️ BU UÇ MÜŞTERİNİN SAYFASININ GÖVDESİNİ DEĞİŞTİREN LİSTEYİ VERİYOR ve
 *    bugüne kadarki edge uçlarından farklı bir sınıfta: `assets`, `llms-txt`,
 *    `page` hep EKLENEN malzeme veriyordu (JSON-LD, meta, içerik bloğu) ve
 *    yanlış olsalar bile sayfayı bozmuyordu. Buradan dönen her satır var olan
 *    işaretlemenin BİR PARÇASINI DEĞİŞTİRİYOR.
 *
 * ⚠️⚠️ ÇEKME KANALI, İTME DEĞİL. Sunucu yazmıyor; eklenti kendi sayfasını
 *    üretirken bu listeyi çekip uyguluyor. Bunun iki sonucu var:
 *      1. Bir satırı listeden çıkarmak, onu sayfadan KALDIRMAK demek. Yani
 *         hâlâ istenen değişiklikler her istekte geri verilmek zorunda;
 *         yalnız "yeni olanları" vermek, önceki değişikliklerin bir sonraki
 *         sayfa üretiminde sessizce kaybolması demekti.
 *      2. Sunucu bir satırı "uygulandı" ilan EDEMEZ. Uygulayan eklenti ve
 *         uyguladığını sayfaya bıraktığı `<!-- okami: ... -->` işaretiyle
 *         söylüyor; durumu ilerleten şey o işaretin canlıda görülmesi.
 *
 * ⚠️⚠️ ÖNERİ SERVİS EDİLMİYOR. Yalnız ONAYLI/UYGULANDI/DOGRULANDI dönüyor.
 *    `ONERILDI` bir teklif; teklifi servis etmek, hiç kimsenin karar
 *    vermediği bir değişikliği müşterinin canlı sayfasına basmak olurdu.
 *    Kademe 0 ve 1 insan onayı istemiyor ama bu "karar verilmedi" demek
 *    değil: o kademelerde kararı ürün otomatik veriyor ve satırı ONAYLI'ya
 *    taşıyor. Kapı burada değil, `services/coding/degisiklik.js` içinde.
 *
 * ⚠️ YALNIZ `govde` HEDEFİ ve YALNIZ `WORDPRESS` KANALI. `head` yazımı
 *    eklentinin kendi `wp_head` yolundan gidiyor ve iki yoldan birden yazmak
 *    aynı etiketi iki kez basardı. EDGE için üretilmiş bir satırı WordPress'e
 *    vermek de yanlış olurdu: iki kanalın yeniden yazma mekaniği farklı ve
 *    EDGE satırının `oncesi` alanı Worker'ın gördüğü ham HTML'e göre çıkarıldı.
 */
export async function edgeGovdeHandler(req, res) {
  const { tenantId } = req.params;
  await assertEdgeAccess(req, tenantId);

  const ham = typeof req.query.sayfa === 'string' ? req.query.sayfa : '';
  const sayfa = ham.trim();
  if (!sayfa) {
    /* ⚠️ SAYFA ZORUNLU. Sayfasız bir istek "sitenin tamamı" anlamına gelirdi ve
       ana sayfada ölçülmüş bir değişikliği hiç bakmadığımız bir sayfaya basmak
       demekti; ortak başlık/altbilgi işaretlemesi tam metin eşleşmesinden geçer. */
    throw new AppError('Sayfa adresi zorunlu (`sayfa` parametresi).', 400);
  }
  if (sayfa.length > 2048) throw new AppError('Sayfa adresi çok uzun.', 400);

  const sayfaAnahtari = canonicalUrlKey(sayfa);
  const anahtar = `edge:govde:${tenantId}:${sayfaAnahtari}`;
  const onbellekten = await cacheGet(anahtar);
  if (onbellekten) {
    res.setHeader('X-Cache', 'HIT');
    return res.status(200).json(onbellekten);
  }

  /* ⚠️⚠️ ÖNBELLEK ANAHTARI İLE SORGU AYNI ÖLÇÜYÜ KULLANIYOR. Bir tur boyunca
     ayrışıktı: önbellek `canonicalUrlKey(sayfa)` ile normalleştiriyor, sorgu
     ham `sayfaUrl` ile eşleşiyordu. Sonuç, `https://www.x.com/a/` ile
     `https://x.com/a` adreslerinin AYNI önbellek girdisini paylaşıp FARKLI
     doğru yanıtlara sahip olmasıydı. */
  const satirlar = await prisma.sayfaDegisikligi.findMany({
    where: {
      tenantId,
      OR: [
        { sayfaUrl: sayfa },
        ...(sayfaAnahtari ? [{ sayfaUrlKey: sayfaAnahtari }] : []),
      ],
      hedef: 'govde',
      kanal: 'WORDPRESS',
      durum: { in: ['ONAYLI', 'UYGULANDI', 'DOGRULANDI'] },
    },
    /* ⚠️ SIRA SABİT (eskiden yeniye). Değişiklikler birbirinin üstüne
       binebiliyor: ikinci bir değişikliğin `oncesi` alanı, birincisi
       uygulandıktan SONRAKİ metne göre çıkarılmış olabilir. Ters sırada
       uygulamak ikincisini eşleşmez hâle getirirdi. */
    orderBy: { createdAt: 'asc' },
    take: 200,
    select: { id: true, tur: true, kademe: true, oncesi: true, sonrasi: true },
  });

  /* ⚠️⚠️ EKSİK ALANLI SATIR GÖNDERİLMİYOR. `oncesi` ya da `sonrasi` boş olan
     bir satır eklentide zaten uygulanamaz (`eksik_alan` diye elenir); onu
     listeye koymak, eklentinin sessizce atladığı bir satırı bizim "gönderdik"
     saymamız olurdu. */
  const degisiklikler = satirlar
    .filter((s) => s.oncesi && s.sonrasi)
    .map((s) => ({ id: s.id, tur: s.tur, kademe: s.kademe, oncesi: s.oncesi, sonrasi: s.sonrasi }));

  const govde = {
    tenantId,
    sayfa,
    degisiklikSayisi: degisiklikler.length,
    /* ⚠️ ELENEN SAYISI GİZLENMİYOR: sıfır değilse defterdeki bir satır canlıya
       hiç çıkmıyor demektir ve bunu görebilmemiz gerekiyor. */
    elenen: satirlar.length - degisiklikler.length,
    degisiklikler,
  };

  /* ⚠️ BOŞ LİSTE DE ÖNBELLEKLENİYOR ama KISA ÖMÜRLE: sitedeki sayfaların
     çoğunda hiç değişiklik yok ve her sayfa görüntülemesinde Postgres'e
     gitmek sıcak yolu bize bağlardı. Uzun ömür ise yeni onaylanan bir
     değişikliğin görünmesini geciktirirdi. */
  await cacheSet(anahtar, govde, degisiklikler.length ? EDGE_CACHE_TTL : EDGE_BULUNAMADI_TTL);
  res.setHeader('X-Cache', 'MISS');
  return res.status(200).json(govde);
}


/**
 * `POST /api/v1/edge/govde/:tenantId/makbuz`
 *
 * ⚠️⚠️ ÇEKME KANALININ EKSİK HALKASI. Sunucu yazmıyor, eklenti yazıyor; o
 *    yüzden bir satırın gerçekten uygulanıp uygulanmadığını YALNIZ eklenti
 *    bilebiliyor. Eklenti bu sebepleri zaten üretiyordu (`eslesmedi`,
 *    `zaten_var`, ...) ama hiçbir yere göndermiyordu: kullanıcı "uygula"
 *    dedikten sonra sitesinde neden bir şey değişmediğini göremiyordu.
 *
 * ⚠️⚠️ MAKBUZ BİR İDDİA, ÖLÇÜM DEĞİL. "Eklenti uyguladığını söyledi" ile
 *    "canlı sayfada gördük" ayrı; ikincisi `POST /kod-degisikligi/:t/dogrula`
 *    ve `DOGRULANDI` damgası yalnız oradan geliyor.
 *
 * ⚠️ Kardeş edge uçlarıyla aynı kalıp: kapı handler'ın İLK satırında
 *    (`assertEdgeAccess`), yüzey JWT değil tenant-scoped `x-edge-key`.
 */
export async function edgeGovdeMakbuzHandler(req, res) {
  const { tenantId } = req.params;
  await assertEdgeAccess(req, tenantId);

  const g = req.body && typeof req.body === 'object' ? req.body : {};
  const sonuc = await makbuzIsle({
    tenantId,
    sayfaUrl: typeof g.sayfa === 'string' ? g.sayfa : '',
    sonuclar: Array.isArray(g.sonuclar) ? g.sonuclar : [],
  });

  /* ⚠️ Makbuz listeyi değiştirdiği için o sayfanın önbelleği düşüyor; yoksa
     eklenti bir sonraki çekimde artık uygulanmış satırları yeniden alırdı. */
  await cacheSet(`edge:govde:${tenantId}:${canonicalUrlKey(String(g.sayfa || ''))}`, null, 1);

  return res.status(200).json({ error: false, ...sonuc });
}
