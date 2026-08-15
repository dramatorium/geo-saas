/**
 * Website içerik değişikliği monitörü.
 *
 * Ham site içeriğini saklamaz. Sitemap destekli taramadan yalnız sayfa bazlı
 * SHA-256 hash/boyut özeti üretir. İlk tarama baz çizgidir; sonraki taramada
 * değişiklik varsa Boost işi kuyruğa alınır; yeni hash ancak asset worker
 * başarıyla varlık ürettikten sonra Tenant'a yazılır.
 */

import crypto from 'node:crypto';
import prisma from '../db/prisma.js';
import { extractSiteContent } from './semanticExtractor.js';
import { boostPlanKapisi } from './boostQuota.js';
import logger from '../logger.js';

const STATE_VERSION = 2;
const DATE_TOKEN = String.raw`(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{1,2}\s+(?:ocak|şubat|mart|nisan|mayıs|haziran|temmuz|ağustos|eylül|ekim|kasım|aralık|january|february|march|april|may|june|july|august|september|october|november|december)(?:\s+\d{2,4})?)`;
const TIME_TOKEN = String.raw`\d{1,2}:\d{2}(?::\d{2})?`;
const VOLATILE_TIME_PATTERNS = [
  new RegExp(String.raw`(?:bugün|today)\s+${DATE_TOKEN}`, 'giu'),
  new RegExp(String.raw`(?:son güncelleme(?: tarihi)?|güncellendi|last updated)\s*[:=-]?\s*${DATE_TOKEN}(?:\s+${TIME_TOKEN})?`, 'giu'),
  new RegExp(String.raw`(?:şu an|current time)\s*[:=-]?\s*${TIME_TOKEN}`, 'giu'),
];

function normalizeContent(value) {
  let normalized = String(value || '').normalize('NFKC').toLocaleLowerCase('tr');
  for (const pattern of VOLATILE_TIME_PATTERNS) {
    normalized = normalized.replace(pattern, '[dinamik-zaman]');
  }
  return normalized
    .replace(/\s+/g, ' ')
    .trim();
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function normalizedDocuments(content) {
  const documents = Array.isArray(content?.documents) && content.documents.length
    ? content.documents
    : [{
        url: content?.pages?.[0] || '',
        title: content?.title || '',
        description: content?.description || '',
        text: content?.text || '',
      }];
  const byUrl = new Map();
  for (const document of documents) {
    let url;
    try {
      url = new URL(document?.url).toString();
    } catch {
      continue;
    }
    const normalized = normalizeContent([
      document?.title,
      document?.description,
      document?.text,
    ].filter(Boolean).join('\n'));
    if (!normalized) continue;
    byUrl.set(url, {
      url,
      hash: sha256(normalized),
      bytes: Buffer.byteLength(normalized),
    });
  }
  return [...byUrl.values()].sort((a, b) => a.url.localeCompare(b.url));
}

function aggregateHash(pages) {
  return sha256(pages.map((page) => `${page.url}:${page.hash}`).join('\n'));
}

function normalizedUrls(values) {
  const urls = [];
  for (const value of Array.isArray(values) ? values : []) {
    try {
      urls.push(new URL(value).toString());
    } catch {
      // Geçersiz tarama metadata'sı karşılaştırmaya alınmaz.
    }
  }
  return [...new Set(urls)].sort();
}

export function buildSiteContentState(content, scannedAt = new Date()) {
  const pages = normalizedDocuments(content);
  if (!pages.length) throw new Error('content monitor: hash üretilecek website içeriği yok.');
  return {
    version: STATE_VERSION,
    aggregateHash: aggregateHash(pages),
    pages,
    sitemapUrls: (Array.isArray(content?.sitemapUrls) ? content.sitemapUrls : [])
      .filter((url) => typeof url === 'string')
      .slice(0, 12),
    failedPages: normalizedUrls(content?.failedPages),
    scannedAt: scannedAt.toISOString(),
  };
}

function buildComparableState(content, previousState, scannedAt) {
  const state = buildSiteContentState(content, scannedAt);
  if (
    !state.failedPages.length
    || previousState?.version !== STATE_VERSION
    || !Array.isArray(previousState?.pages)
  ) return state;

  const failed = new Set(state.failedPages);
  const pagesByUrl = new Map(state.pages.map((page) => [page.url, page]));
  for (const page of previousState.pages) {
    if (failed.has(page?.url) && page?.hash && !pagesByUrl.has(page.url)) {
      pagesByUrl.set(page.url, page);
    }
  }
  const pages = [...pagesByUrl.values()].sort((a, b) => a.url.localeCompare(b.url));
  return { ...state, pages, aggregateHash: aggregateHash(pages) };
}

function previousPages(state) {
  return new Map(
    (Array.isArray(state?.pages) ? state.pages : [])
      .filter((page) => page?.url && page?.hash)
      .map((page) => [page.url, page.hash])
  );
}

/* ───────── "değişti ama işlenmedi" kaydı (panelin okuduğu tek yer) ─────────
   ⚠️ NEDEN VAR (08-14 kapanış denetimi): plan Boost üretimini kapsamıyorsa monitör
      kararı YALNIZ `logger.info`a yazıyordu. Panel Boost/Kurulum kartına "son
      değişiklik planın kapsamadığı için işlenmedi" satırını koyacak ama okuyacağı
      veri hiçbir uçta yoktu.
   ⚠️⚠️ `JobQueueTracker.errorLog`a YAZILMIYOR: o alan panelde KIRMIZI HATA olarak
      basılıyor (`controllers/dashboardController.js` → `hasError`/`shortError`) ve
      plan kararı bir arıza değil, satılmamış bir özelliğin kapalı olması.
   ⚠️⚠️ Kayıt TEK BİR `Json?` kolonu DEĞİL, dört nullable skaler (gerekçe
      `prisma/schema.prisma`da): temizleme yolu `null` yazıyor ve Prisma `Json?`
      alanlarda düz `null`u reddediyor (DbNull/JsonNull sentineli ister, yoksa
      500). Bu depoda aynı tuzağa bir kez düşüldü (`controllers/authController.js`
      → notificationPrefs) ve sahte Prisma onu YAKALAMIYOR. */
export const BLOK_KODU_PLAN = 'PLAN_BLOCKED';

/** Bekleyen "işlenmedi" durumunu silen yama (dört kolon birden). */
export const BLOK_TEMIZ = Object.freeze({
  siteContentBlockReason: null,
  siteContentBlockDetail: null,
  siteContentBlockAt: null,
  siteContentBlockHash: null,
});

/**
 * Plan kapalı kaydını üretir. Dönen nesne DOĞRUDAN `prisma.tenant.update` data'sına
 * konabilir (anahtarlar kolon adlarıyla birebir; ikinci bir sözlük yok).
 * ⚠️ `siteContentBlockAt` AYNI değişiklikte TAZELENMEZ: bloklanan içerik hash'i
 *    değişmediyse ilk tespit zamanı korunur (panel "3 haftadır bekliyor" diyebilsin
 *    ve JSON-LD tazelik damgası şişmesin).
 */
export function planBloklamaKaydi({ tenant, sebep, hash, scannedAt }) {
  const ayniDegisiklik = Boolean(tenant?.siteContentBlockHash)
    && tenant.siteContentBlockHash === hash;
  const oncekiTespit = ayniDegisiklik && tenant?.siteContentBlockAt
    ? new Date(tenant.siteContentBlockAt)
    : null;
  return {
    // Makine-okur kod (panel buna göre dallanır); metin değişse bile sabit kalır.
    siteContentBlockReason: BLOK_KODU_PLAN,
    // İnsan-okur sebep, sunucunun kendi cümlesi (plan kapısından geliyor).
    siteContentBlockDetail: String(sebep || 'plan Boost üretimini kapsamıyor').slice(0, 240),
    // Bozuk/eksik damga bugünkü taramayla onarılır (kolon elle de düzenlenebilir).
    siteContentBlockAt: oncekiTespit && Number.isFinite(oncekiTespit.getTime())
      ? oncekiTespit
      : scannedAt,
    // Hangi içerik sürümü bloklandı: tekrar damgalamayı önleyen tek ayırt edici alan.
    siteContentBlockHash: hash,
  };
}

/* Hangi plan limiti yüzünden bloklandı (panel "planını yükselt" bağlantısını buna
   göre kuracak). Bugün tek sebep var; yeni bir kod eklenirse KARŞILIĞINI da buraya
   yaz, yoksa panel `limit: null` görür ve genel cümleye düşer. */
const BLOK_LIMITLERI = Object.freeze({ [BLOK_KODU_PLAN]: 'boostRuns' });

/**
 * Tenant satırındaki dört kolonu API yüzeyinin okuyacağı TEK nesneye çevirir.
 * Bekleyen durum yoksa `null`.
 *
 * ⚠️ NEDEN AYRI FONKSİYON: kolonlar dört tane ama panel sözleşmesi tek alan
 *    (`contentBlock`). Her uç kendi eşlemesini yazsaydı alan adları uçtan uca
 *    ayrışırdı; tek eşleyici var ve `controllers/insightsController.js` onu
 *    kullanıyor. `GET /api/tenants/:id` ise tenant satırını olduğu gibi yaydığı
 *    için HAM kolonları da taşımaya devam ediyor (ikisi de ölçüldü, testli).
 * ⚠️ `detectedAt` ISO DİZE olarak veriliyor: HTTP'de zaten JSON'a dönüşecek,
 *    panelin iki farklı tip (Date/dize) görmemesi için burada sabitlendi.
 */
export function tenantIcerikBloku(tenant) {
  const reason = tenant?.siteContentBlockReason || null;
  if (!reason) return null;
  const at = tenant?.siteContentBlockAt ? new Date(tenant.siteContentBlockAt) : null;
  return {
    reason,
    detail: tenant?.siteContentBlockDetail || null,
    detectedAt: at && Number.isFinite(at.getTime()) ? at.toISOString() : null,
    limit: BLOK_LIMITLERI[reason] || null,
    contentHash: tenant?.siteContentBlockHash || null,
  };
}

export function diffSiteContent(previousState, currentState) {
  const before = previousPages(previousState);
  const after = previousPages(currentState);
  const addedPages = [];
  const changedPages = [];
  const removedPages = [];

  for (const [url, hash] of after) {
    if (!before.has(url)) addedPages.push(url);
    else if (before.get(url) !== hash) changedPages.push(url);
  }
  for (const url of before.keys()) {
    if (!after.has(url)) removedPages.push(url);
  }
  return {
    changed: previousState?.aggregateHash !== currentState.aggregateHash,
    addedPages,
    changedPages,
    removedPages,
  };
}

export async function saveTenantContentState(tenantId, content, {
  scannedAt = new Date(),
  markChanged = false,
} = {}) {
  if (content?.discoveryError) {
    throw new Error(`content monitor: sitemap keşfi eksik (${content.discoveryError})`);
  }
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { siteContentState: true },
  });
  const state = buildComparableState(content, tenant?.siteContentState, scannedAt);
  if (tenant?.siteContentState?.version !== STATE_VERSION && state.failedPages.length) {
    throw new Error('content monitor: hash sürümü yükseltmesi için tam tarama gerekli');
  }
  await prisma.tenant.update({
    where: { id: tenantId },
    data: {
      siteContentHash: state.aggregateHash,
      siteContentState: state,
      siteContentScannedAt: scannedAt,
      // Baz çizgi ilerledi = bekleyen değişiklik İŞLENDİ. Kayıt burada
      // temizlenmezse panel, üretim bittikten sonra da "işlenmedi" satırını
      // göstermeye devam ederdi (kayıt artık baz çizginin kendisini işaret eder).
      ...BLOK_TEMIZ,
      ...(markChanged ? { siteContentChangedAt: scannedAt } : {}),
    },
  });
  return state;
}

/**
 * @returns {Promise<{status:string,changed:boolean,hash?:string,diff?:object,error?:string}>}
 */
/**
 * ⚠️ `planKapisiFn`: değişiklik bulunduğunda Boost'un plan tarafından kabul
 *    edileceğini ÖNCEDEN sorar. Rezervasyon YAPMAZ; asıl kapı üretenin içinde
 *    (`assetGenerationProcessor` → `boostUretimKapisi`). Buradaki kontrolün tek
 *    işi, nasılsa reddedilecek bir Boost için `refreshSignals`ın harcadığı LLM
 *    parasını (ölçüm: `refreshTenantFaqs` = 1 `generate` çağrısı) baştan
 *    yakmamak ve gereksiz kuyruk işi + izleyici satırı açmamak.
 */
export async function monitorTenantContent(tenantId, {
  extractFn = extractSiteContent,
  refreshSignals,
  enqueueBoost,
  planKapisiFn = boostPlanKapisi,
  now = () => new Date(),
} = {}) {
  try {
    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: {
        id: true,
        url: true,
        workspaceId: true,
        siteContentHash: true,
        siteContentState: true,
        // ⚠️ Üçü de plan-blocked dalı için: aynı değişikliği her hafta "yeni
        //    değişiklik" gibi damgalamamak için gerekli (aşağıdaki not).
        siteContentChangedAt: true,
        siteContentBlockAt: true,
        siteContentBlockHash: true,
      },
    });
    if (!tenant?.url) return { status: 'skipped', changed: false };

    const scannedAt = now();
    const content = await extractFn(tenant.url);
    if (content?.discoveryError) {
      throw new Error(`content monitor: sitemap keşfi eksik (${content.discoveryError})`);
    }
    const state = buildComparableState(content, tenant.siteContentState, scannedAt);
    const previousHash = tenant.siteContentHash || tenant.siteContentState?.aggregateHash || null;
    if (previousHash && tenant.siteContentState?.version !== STATE_VERSION && state.failedPages.length) {
      throw new Error('content monitor: hash sürümü yükseltmesi için tam tarama gerekli');
    }
    if (
      previousHash
      && Array.isArray(tenant.siteContentState?.sitemapUrls)
      && tenant.siteContentState.sitemapUrls.length
      && !state.sitemapUrls.length
    ) {
      throw new Error('content monitor: önceki sitemap bu taramada doğrulanamadı');
    }
    const diff = diffSiteContent(tenant.siteContentState, state);

    if (!previousHash || tenant.siteContentState?.version !== STATE_VERSION) {
      await prisma.tenant.update({
        where: { id: tenant.id },
        data: {
          siteContentHash: state.aggregateHash,
          siteContentState: state,
          siteContentScannedAt: scannedAt,
          // Yeni baz çizgi: bekleyen "işlenmedi" kaydı artık geçersiz.
          ...BLOK_TEMIZ,
        },
      });
      logger.info('[content-monitor] baz çizgi kaydedildi', {
        tenantId,
        pages: state.pages.length,
        upgraded: Boolean(previousHash),
      });
      return { status: 'baseline', changed: false, hash: state.aggregateHash, diff };
    }

    if (previousHash === state.aggregateHash) {
      await prisma.tenant.update({
        where: { id: tenant.id },
        data: {
          siteContentState: state,
          siteContentScannedAt: scannedAt,
          /* İçerik baz çizgiye eşit: bloklanmış değişiklik ya işlendi ya da site
             eski hâline döndü. İki hâlde de "işlenmedi" satırı yanlış olur. */
          ...BLOK_TEMIZ,
        },
      });
      return { status: 'unchanged', changed: false, hash: state.aggregateHash, diff };
    }

    if (typeof enqueueBoost !== 'function') {
      throw new Error('content monitor: değişiklik için enqueueBoost gerekli.');
    }

    /* Plan Boost üretimini kapsamıyorsa: sinyal tazeleme (LLM) ve kuyruk işi YOK.
       ⚠️ Hash İLERLETİLMİYOR (mevcut davranışla aynı): müşteri yükseltirse aynı
          değişiklik bir sonraki nöbette Boost'u tetiklesin. Bedeli, plan kapalı
          kaldığı sürece haftada bir kez tekrarlanan sayfa taraması; o tarama
          zaten LLM'siz ve değişikliği tespit etmenin tek yolu. */
    const planKapisi = await planKapisiFn(tenantId);
    if (!planKapisi.izinli) {
      logger.info('[content-monitor] website değişti fakat plan Boost üretimini kapsamıyor', {
        tenantId, sebep: planKapisi.sebep,
      });
      /* ⚠️⚠️ `siteContentChangedAt` HER HAFTA İLERLETİLMİYOR (08-14 kapanış
         denetimi). Bu dalda hash bilerek ilerlemiyor, yani AYNI değişiklik plan
         kapalı kaldığı sürece her nöbette yeniden görülüyor; eski kod her seferinde
         `siteContentChangedAt = scannedAt` yazdığı için site bir kez değişip
         sabitlense bile damga haftalık taze görünüyordu. Tüketicisi
         `services/queue/processors/assetGenerationProcessor.js` → JSON-LD
         `dateModified`: müşteri sonradan yükseltince ilk Boost, gerçek değişiklik
         tarihini değil son TARAMA tarihini motorlara tazelik sinyali olarak
         veriyordu, yani ölçmediğimiz bir şeyi iddia ediyorduk.
         Kural: aynı içerik hash'i tekrar görülüyorsa damgaya DOKUNMA; içerik
         gerçekten yeniden değiştiyse (hash farklı) ilk tespit olarak yaz. */
      const blokKaydi = planBloklamaKaydi({
        tenant,
        sebep: planKapisi.sebep,
        hash: state.aggregateHash,
        scannedAt,
      });
      /* "Aynı değişiklik mi" kararı TEK YERDE (`planBloklamaKaydi`): kayıt önceki
         tespit zamanını koruduysa bu hafta yeni bir şey olmamıştır, damga da
         durmalı. İki ayrı yerde hesaplasaydık ikisi zamanla ayrışırdı. */
      const yeniTespit = blokKaydi.siteContentBlockAt.getTime() === scannedAt.getTime();
      const damgaGerekli = yeniTespit || !tenant.siteContentChangedAt;
      // Tarama gerçekten yapıldı; "en son kontrol" zamanı ilerlesin (hash ilerlemez).
      await prisma.tenant
        .update({
          where: { id: tenant.id },
          data: {
            siteContentScannedAt: scannedAt,
            ...(damgaGerekli ? { siteContentChangedAt: scannedAt } : {}),
            // Panelin okuyacağı yer (sözleşme: prisma/schema.prisma → siteContentBlock*).
            ...blokKaydi,
          },
        })
        .catch((err) => {
          logger.warn('[content-monitor] plan kapalı, tarama zamanı yazılamadı', {
            tenantId, error: err.message,
          });
        });
      return {
        // ⚠️ `changed` bu sözleşmede "Boost kuyruğa alındı mı" demek (çağıran onu
        //    `suppressReboost` için okuyor), "site değişti mi" değil. Sitenin
        //    değiştiği ayrı alanda duruyor ki rapor/panel yanlış okumasın.
        status: 'plan-blocked',
        changed: false,
        contentChanged: true,
        hash: state.aggregateHash,
        diff,
        skipped: planKapisi.sebep,
        // Tenant'a yazılan kaydın aynısı: çağıran (nöbet/DLQ) tekrar okumak
        // zorunda kalmasın, test de yazılanı doğrudan doğrulayabilsin.
        block: blokKaydi,
      };
    }

    let signalRefresh = null;
    if (typeof refreshSignals === 'function') {
      try {
        signalRefresh = await refreshSignals({ tenantId: tenant.id, content, diff });
      } catch (err) {
        signalRefresh = { error: String(err?.message || err).slice(0, 240) };
        logger.warn('[content-monitor] website değişti fakat bağlı sinyaller tam yenilenemedi', {
          tenantId,
          error: err.message,
        });
      }
    }
    await enqueueBoost({
      tenantId: tenant.id,
      workspaceId: tenant.workspaceId,
      source: 'CONTENT_CHANGE',
      context: {
        reason: 'website-content-changed',
        previousContentHash: previousHash,
        siteContentHash: state.aggregateHash,
        addedPages: diff.addedPages,
        changedPages: diff.changedPages,
        removedPages: diff.removedPages,
        ...(signalRefresh ? { signalRefresh } : {}),
      },
    });

    // Yeni hash burada ilerletilmez. Asset worker başarıyla tamamlandığında
    // saveTenantContentState() baz çizgiyi günceller; worker başarısızsa sonraki
    // heartbeat aynı değişikliği yeniden deneyebilir.
    // ⚠️ Bu dalda `siteContentChangedAt = scannedAt` DOĞRU: değişiklik bu taramada
    //    tespit edildi ve işlenmek üzere kuyruğa alındı (plan-blocked dalındaki
    //    haftalık tazeleme sorunu burada yok, dal her değişiklik için bir kez koşar).
    await prisma.tenant
      .update({
        where: { id: tenant.id },
        data: {
          siteContentScannedAt: scannedAt,
          siteContentChangedAt: scannedAt,
          // Plan açıldı ve değişiklik işleniyor: "işlenmedi" kaydı kalkar.
          ...BLOK_TEMIZ,
        },
      })
      .catch((err) => {
        logger.warn('[content-monitor] Boost kuyruğa alındı fakat tarama zamanı yazılamadı', {
          tenantId,
          error: err.message,
        });
      });
    logger.info('[content-monitor] website değişti -> Boost kuyruğa alındı', {
      tenantId,
      added: diff.addedPages.length,
      changed: diff.changedPages.length,
      removed: diff.removedPages.length,
    });
    return { status: 'boost-enqueued', changed: true, hash: state.aggregateHash, diff };
  } catch (err) {
    logger.warn('[content-monitor] tarama/değişiklik kontrolü atlandı', { tenantId, error: err.message });
    return { status: 'failed', changed: false, error: err.message };
  }
}

export default {
  BLOK_KODU_PLAN,
  BLOK_TEMIZ,
  buildSiteContentState,
  diffSiteContent,
  planBloklamaKaydi,
  tenantIcerikBloku,
  saveTenantContentState,
  monitorTenantContent,
};
