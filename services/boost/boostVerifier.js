/**
 * Boost Doğrulama & Etki Ölçüm Motoru.
 *
 * Boost'un GERÇEKTEN işe yarayıp yaramadığını doğrular:
 *   GENERATED → (canlı dağıtım doğrulanır) → DEPLOYED → (7g sonra etki) → VERIFIED
 *
 * 1) verifyBoostDeployment: tenant'ın CANLI sitesini (render fallback'li) çeker,
 *    JSON-LD gerçekten kaynak kodda mı + /llms.txt erişilebilir mi kontrol eder.
 *    Başarılıysa DEPLOYED + deploy anındaki per-sorgu görünürlüğü "önce" olarak
 *    saklar; değilse FAILED + sebep.
 * 2) measureBoostImpact: 7 gün geçen DEPLOYED boost için, deploy SONRASI haftalık
 *    taramadan hedef sorguların per-sorgu görünürlüğünü alır, "önce/sonra" farkını
 *    hesaplar. İyileşme → VERIFIED; kötüleşme → uyarı + rollback önerisi.
 *
 * Saf fonksiyonlar (extract/check/compute) ağsız test edilir; orkestrasyon
 * prisma + fetch bağımlılıklarını enjekte alır.
 */

import prisma from '../db/prisma.js';
import { safeGet, FETCH_LIMITS } from '../ssrfGuard.js';
import { htmlWithRenderFallback } from '../render/renderClient.js';
import { latestCompleteMetric, completeMetrics } from '../citation/measurement.js';
import { wilsonInterval } from '../citation/confidence.js';
import { compareCommonEngines } from '../citation/engineCoverage.js';
import { algilayiciAyni } from '../citation/protokol.js';
import { MAX_BASELINE_AGE_MS } from '../studio/impactService.js';
import { analyzeGeoTechniques } from '../seo/geoTechniques.js';
import logger from '../logger.js';

const VERIFY_AFTER_DAYS = 7;
const IMPACT_THRESHOLD = 0.05; // ±5 puan görünürlük: gürültüden ayır

function normalizeQuery(value) {
  return String(value || '').replace(/\s+/g, ' ').trim().toLocaleLowerCase('tr');
}
function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}
function domainOf(url) {
  try {
    return new URL(/^https?:\/\//.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return '';
  }
}

/** HTML'den tüm <script type="application/ld+json"> bloklarını çıkarır (lazy regex — ReDoS güvenli). */
export function extractJsonLdBlocks(html) {
  const blocks = [];
  const re = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(String(html || ''))) !== null) {
    const raw = m[1].trim();
    let parsed = null;
    try { parsed = JSON.parse(raw); } catch { /* geçersiz JSON */ }
    blocks.push({ raw, parsed });
  }
  return blocks;
}

function collectStrings(value, out = []) {
  if (value == null) return out;
  if (typeof value === 'string') { out.push(value); return out; }
  if (Array.isArray(value)) { for (const v of value) collectStrings(v, out); return out; }
  if (typeof value === 'object') { for (const v of Object.values(value)) collectStrings(v, out); return out; }
  return out;
}

/** Parse edilmiş JSON-LD, tenant'ın domainini veya adını içeriyor mu (GEO şeması tenant'a ait mi). */
export function jsonLdReferencesTenant(parsed, { url, name } = {}) {
  const strings = collectStrings(parsed).map((s) => s.toLowerCase());
  const domain = domainOf(url);
  const nm = String(name || '').trim().toLowerCase();
  return strings.some((s) => (domain && s.includes(domain)) || (nm.length >= 3 && s.includes(nm)));
}

function canonicalJson(value) {
  if (Array.isArray(value)) return value.map(canonicalJson);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value).sort().map((key) => [key, canonicalJson(value[key])])
    );
  }
  return value;
}

function jsonFingerprint(value) {
  return JSON.stringify(canonicalJson(value));
}

/** Bizim JSON_LD asset içeriğinden (scriptBlock veya düz JSON) tüm JSON belgelerini çıkarır. */
export function parseExpectedJsonLdBlocks(assetContent) {
  const text = String(assetContent || '').trim();
  if (!text) return [];
  if (/<script/i.test(text)) {
    return extractJsonLdBlocks(text).map((block) => block.parsed).filter(Boolean);
  }
  try { return [JSON.parse(text)]; } catch { return []; }
}

/** Geriye uyumluluk: beklenen ilk JSON-LD belgesini döndürür. */
export function parseExpectedJsonLd(assetContent) {
  return parseExpectedJsonLdBlocks(assetContent)[0] ?? null;
}

/** Canlı HTML'de bizim JSON-LD'miz var mı (found) ve güncel sürüm mü (contentMatch). */
export function checkJsonLdDeployed(liveHtml, expectedAssetContent, tenant) {
  const blocks = extractJsonLdBlocks(liveHtml);
  const found = blocks.some((b) => b.parsed && jsonLdReferencesTenant(b.parsed, tenant));
  const expected = parseExpectedJsonLdBlocks(expectedAssetContent);
  const liveFingerprints = new Set(blocks.filter((b) => b.parsed).map((b) => jsonFingerprint(b.parsed)));
  const matchedBlockCount = expected.filter((item) => liveFingerprints.has(jsonFingerprint(item))).length;
  const contentMatch = expected.length > 0 && matchedBlockCount === expected.length;
  return {
    found,
    contentMatch,
    blockCount: blocks.length,
    expectedBlockCount: expected.length,
    matchedBlockCount,
  };
}

/** /llms.txt canlı erişilebilir mi (found) ve güncel içerik mi (contentMatch). */
export function checkLlmsTxtDeployed(body, status, expectedContent) {
  const ok = Number(status) >= 200 && Number(status) < 300;
  const text = typeof body === 'string' ? body : '';
  const found = ok && text.trim().length > 0;
  const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const contentMatch = found && Boolean(expectedContent) && norm(text) === norm(expectedContent);
  return { found, contentMatch };
}

/** Bir CitationMetric'ten verilen sorgular için per-sorgu görünürlük oranı. */
export function perQueryVisibility(metric, queries = []) {
  const runs = Array.isArray(metric?.selfMentions?.runs) ? metric.selfMentions.runs : [];
  const want = new Set(queries.map(normalizeQuery).filter(Boolean));
  const byQuery = new Map();
  for (const run of runs) {
    const key = normalizeQuery(run?.query);
    if (!key || (want.size && !want.has(key))) continue;
    const cur = byQuery.get(key) || { query: run.query, visible: 0, total: 0 };
    cur.total += 1;
    if (run?.visible || run?.mentioned || run?.cited) cur.visible += 1;
    byQuery.set(key, cur);
  }
  const out = {};
  for (const [key, v] of byQuery) {
    out[key] = { query: v.query, visible: v.visible, total: v.total, rate: v.total ? v.visible / v.total : 0 };
  }
  return out;
}

/** Hedef sorgular için önce/sonra per-sorgu etki + genel verdict. */
export function computeQueryImpact(baselineQueries, afterQueries, targetQueries = []) {
  const queries = [];
  let sumDelta = 0;
  let measured = 0;
  let bV = 0; let bT = 0; let aV = 0; let aT = 0; // agregat görünür/toplam (Wilson için)
  for (const q of targetQueries) {
    const key = normalizeQuery(q);
    const before = baselineQueries?.[key];
    const after = afterQueries?.[key];
    // Etki yalnız AYNI sorgunun deploy öncesi ve sonrası ölçümü varsa hesaplanır.
    // Baseline yokken 0 varsaymak yeni bir sorguyu sahte 0→X iyileşmesi yapar ve
    // ölçüm olmadan VERIFIED durumuna taşıyabilir.
    // ⚠️ Kardeş kural: `services/growth/pilotReport.js` `computeQueryWins`
    //    08-28'e kadar TERSİNİ yapıyordu (`before.get(q) ?? 0`); aynı ürünün iki
    //    modülü aynı soruya farklı cevap veriyordu, artık ikisi de bu kuralda.
    if (!before || !after) {
      queries.push({
        query: q,
        before: before ? round2(before.rate) : null,
        after: after ? round2(after.rate) : null,
        delta: null,
        measured: false,
      });
      continue;
    }
    const beforeRate = before.rate;
    const delta = after.rate - beforeRate;
    queries.push({ query: q, before: round2(beforeRate), after: round2(after.rate), delta: round2(delta), measured: true });
    sumDelta += delta;
    measured += 1;
    if (before.total) { bV += before.visible || 0; bT += before.total; }
    aV += after.visible || 0; aT += after.total || 0;
  }
  const avgDelta = measured ? sumDelta / measured : 0;
  const verdict = !measured
    ? 'pending'
    : avgDelta > IMPACT_THRESHOLD ? 'improved'
      : avgDelta < -IMPACT_THRESHOLD ? 'worse'
        : 'flat';
  // İstatistiksel anlamlılık (A1): önce/sonra agregat oranların Wilson %95 CI'ları
  // çakışmıyor VE sonra > önce ise "anlamlı" → gürültüden ayrışır (dürüst ölçüm).
  const beforeCi = wilsonInterval(bV, bT);
  const afterCi = wilsonInterval(aV, aT);
  const aggregate = {
    before: { visible: bV, total: bT, rate: round2(beforeCi.rate), low: Math.round(beforeCi.low * 100), high: Math.round(beforeCi.high * 100) },
    after: { visible: aV, total: aT, rate: round2(afterCi.rate), low: Math.round(afterCi.low * 100), high: Math.round(afterCi.high * 100) },
    significant: bT > 0 && aT > 0 && afterCi.low > beforeCi.high,
  };
  return { queries, measured, avgDelta: round2(avgDelta), improved: verdict === 'improved', verdict, aggregate };
}

// ───────────────────────── Orkestrasyon ─────────────────────────

/** Canlı site HTML'i (render fallback'li) + /llms.txt gövdesini çeker. */
async function defaultFetchSite(url) {
  const origin = (() => { try { return new URL(url).origin; } catch { return null; } })();
  const out = { html: '', llmsBody: '', llmsStatus: 0 };
  try {
    const res = await safeGet(url, { timeout: 12_000, maxRedirects: 5, responseType: 'text', validateStatus: () => true });
    const raw = typeof res.data === 'string' ? res.data : String(res.data ?? '');
    out.html = await htmlWithRenderFallback(url, raw); // JS-enjekte JSON-LD'yi görmek için render
  } catch (err) {
    out.htmlError = err.message;
  }
  if (origin) {
    try {
      // llms.txt kısa bir Markdown özettir — 8MB emniyet tavanı yerine dar limit.
      const res = await safeGet(`${origin}/llms.txt`, {
        timeout: 8000, maxRedirects: 3, responseType: 'text', validateStatus: () => true,
        maxContentLength: FETCH_LIMITS.LLMS_TXT,
      });
      out.llmsStatus = res.status;
      out.llmsBody = typeof res.data === 'string' ? res.data : String(res.data ?? '');
    } catch (err) {
      out.llmsError = err.message;
    }
  }
  return out;
}

function assetContent(afterAssets, type) {
  return (Array.isArray(afterAssets) ? afterAssets : []).find((a) => a?.assetType === type)?.content || '';
}

/**
 * GENERATED boost'un canlı dağıtımını doğrular → DEPLOYED veya FAILED.
 * @returns {Promise<{status:string, deployment:object}>}
 */
export async function verifyBoostDeployment(boostRunId, {
  prismaClient = prisma,
  fetchSite = defaultFetchSite,
} = {}) {
  const run = await prismaClient.boostRun.findUnique({ where: { id: boostRunId } });
  if (!run) throw new Error(`boostVerifier: boost bulunamadı (${boostRunId})`);
  const tenant = await prismaClient.tenant.findUnique({ where: { id: run.tenantId } });
  if (!tenant?.url) throw new Error('boostVerifier: tenant URL yok');

  const site = await fetchSite(tenant.url);
  const jsonLd = checkJsonLdDeployed(site.html, assetContent(run.afterAssets, 'JSON_LD'), tenant);
  const llmsTxt = checkLlmsTxtDeployed(site.llmsBody, site.llmsStatus, assetContent(run.afterAssets, 'LLMS_TXT'));
  // GEO içerik teknikleri (T1.3): canlı HTML zaten elimizde → kaynak/istatistik/alıntı/SSS
  // sinyallerini ölç + dağıtım kaydına yaz (panel + rapor + düzeltme köprüsü bunu okur).
  const geoTechniques = analyzeGeoTechniques(site.html);
  const deployment = { jsonLd, llmsTxt, geoTechniques, liveUrl: tenant.url, checkedAt: new Date().toISOString() };

  // /llms.txt güncel = bizim BENZERSİZ (bastırılamayan) varlığımız canlı → enjektör
  // çalışıyor. JSON-LD'de TAM eşleşme şart değil: SEO eklentisi (Rank Math/Yoast)
  // uyum modunda Organization/WebSite/FAQPage'i bastırır → bizim JSON-LD birleşik/
  // alt-küme gelir. Bu yüzden JSON-LD için "tenant'a referans veren JSON-LD mevcut"
  // (found) yeterli; tam eşleşme yoksa compat notuyla yine DEPLOYED.
  const deployed = llmsTxt.contentMatch && (jsonLd.contentMatch || jsonLd.found);
  // Deploy anı "önce" görünürlüğü: en güncel tam metrikten hedef sorgular.
  const metrics = await prismaClient.citationMetric.findMany({
    where: { tenantId: run.tenantId }, orderBy: { scannedAt: 'desc' }, take: 60,
  });
  const baseMetricHam = latestCompleteMetric(metrics);
  /* ⚠️⚠️ TABANIN YAŞI DENETLENİYOR (08-17 hata düzeltmesi). `latestCompleteMetric`
     "son tamamlanmış tarama, NE ZAMAN OLURSA" demek; burada ise "deploy anındaki
     fotoğraf" olarak kullanılıyordu. Tenant 45 gündür taranmamışsa 45 günlük
     metrik taban yazılıyor, 7 gün sonra 52 GÜNLÜK sürüklenme bu Boost'un
     hanesine geçiyordu.
     ⚠️ Aynı hata 08-17'de `services/studio/impactService.js`te düzeltilmişti;
        eşik oradan İTHAL EDİLİYOR, ikinci bir sabit yazılmıyor: tek kuralın iki
        yerde yazılıp ayrışması bu depoda tekrarlayan bir sınıf.
     ⚠️ Bu yol `impactService`ten DAHA yüksek bahisli: çıktısı doğrudan
        "Doğrulanmış sonuç" kartına ve para-iade garantisine gidiyor.
     ⚠️ Taban yoksa `computeQueryImpact` zaten dürüstçe `pending` veriyor;
        uydurma bir taban yazmıyoruz. */
  const tabanYasi = baseMetricHam ? Date.now() - new Date(baseMetricHam.scannedAt).getTime() : Infinity;
  const baseMetric = Number.isFinite(tabanYasi) && tabanYasi <= MAX_BASELINE_AGE_MS ? baseMetricHam : null;
  if (baseMetricHam && !baseMetric) {
    logger.warn('[boost-verify] taban ölçüm çok eski, baseline yazılmadı', {
      boostRunId, gun: Math.round(tabanYasi / 86_400_000),
    });
  }
  const baselineQueries = baseMetric ? perQueryVisibility(baseMetric, run.targetQueries) : null;

  const data = deployed
    ? {
        status: 'DEPLOYED',
        deployment,
        deployedAt: new Date(),
        baselineQueries,
        verifyNote: jsonLd.contentMatch
          ? null
          : 'JSON-LD bir SEO eklentisiyle (Rank Math/Yoast) birleşik sunuluyor; /llms.txt güncel — dağıtım doğrulandı.',
      }
    : {
        status: 'FAILED',
        deployment,
        verifyNote: (!jsonLd.found && !llmsTxt.found)
          ? 'Injector canlıda görünmüyor (JSON-LD ve /llms.txt yok) — eklenti kurulu/etkin mi, cache temiz mi?'
          : !llmsTxt.found
            ? '/llms.txt canlıda erişilemedi — injector llms.txt sunmuyor.'
            : !llmsTxt.contentMatch
              ? '/llms.txt, bu Boost tarafından üretilen güncel içerikle eşleşmiyor (cache temizleyin).'
              : 'Canlı sitede JSON-LD bulunamadı — injector JSON-LD basıyor mu?',
      };
  await prismaClient.boostRun.update({ where: { id: run.id }, data });
  logger.info('[boost-verify] dağıtım kontrolü', {
    boostRunId,
    status: data.status,
    jsonLd: jsonLd.contentMatch,
    llmsTxt: llmsTxt.contentMatch,
  });
  return { status: data.status, deployment };
}

/**
 * 7 gün geçen DEPLOYED boost'un etkisini ölçer → VERIFIED veya kötüleşme uyarısı.
 * "Sonra" verisi: deploy'dan ≥7g SONRA alınan haftalık tam metrikten hedef sorgular.
 * @returns {Promise<{status:string, impact?:object, reason?:string}>}
 */
export async function measureBoostImpact(boostRunId, {
  prismaClient = prisma,
  now = () => new Date(),
} = {}) {
  const run = await prismaClient.boostRun.findUnique({ where: { id: boostRunId } });
  if (!run) throw new Error(`boostVerifier: boost bulunamadı (${boostRunId})`);
  if (run.status !== 'DEPLOYED' || !run.deployedAt) return { status: run.status, reason: 'not_deployed' };

  const measuredAt = now();
  const ageDays = (measuredAt.getTime() - new Date(run.deployedAt).getTime()) / 86_400_000;
  if (ageDays < VERIFY_AFTER_DAYS) return { status: run.status, reason: 'too_early' };
  if (!Array.isArray(run.targetQueries) || !run.targetQueries.length) return { status: run.status, reason: 'no_target_queries' };

  const metrics = await prismaClient.citationMetric.findMany({
    where: { tenantId: run.tenantId }, orderBy: { scannedAt: 'desc' }, take: 90,
  });
  const deployedTime = new Date(run.deployedAt).getTime();
  const afterMetric = completeMetrics(metrics).find((m) => new Date(m.scannedAt).getTime() >= deployedTime + VERIFY_AFTER_DAYS * 86_400_000);
  if (!afterMetric) return { status: run.status, reason: 'no_post_scan_yet' };

  const afterQueries = perQueryVisibility(afterMetric, run.targetQueries);
  const impact = {
    ...computeQueryImpact(run.baselineQueries, afterQueries, run.targetQueries),
    measuredAt: measuredAt.toISOString(),
  };

  // Ölçüm bütünlüğü: deploy anındaki taramanın motor seti ile sonraki taramanınki
  // farklıysa (yeni motor eklendi / biri kota-hatasıyla düştü), per-sorgu "düşüş"
  // ölçüm-kompozisyonu olabilir → yanlış 'worse' ile rollback ÖNERME.
  const baselineMetric = metrics
    .filter((m) => m?.selfMentions?.byEngine && new Date(m.scannedAt).getTime() <= deployedTime + 86_400_000)
    .reduce((best, m) => {
      const dist = Math.abs(new Date(m.scannedAt).getTime() - deployedTime);
      return !best || dist < best.dist ? { m, dist } : best;
    }, null)?.m || null;
  const coverage = compareCommonEngines(baselineMetric, afterMetric);
  impact.engineCoverage = coverage;
  const engineSetChanged = Boolean(coverage && coverage.engineSetChanged);
  /* ⚠️⚠️ "ÖLÇEMEDİM" ARTIK "DEĞİŞMEMİŞ" DEĞİL (08-28 bulgusu). `baselineMetric`
     bulunamayınca `compareCommonEngines(null, after)` boş nesne döndürüyor ve
     içindeki `engineSetChanged:false` "motor seti değişmedi" gibi okunuyordu:
     kapı açık kalıyor, verdict 'improved' ise VERIFIED veriliyordu. Oysa taban
     taramasının motor kırılımı elimizde yokken kompozisyon değişimini
     ÖLÇEMİYORUZ. Bu, hemen üstteki bloğun kendi yorumunda yazan kuralın
     ("aynı belirsizlik iki yönde de aynı cevabı gerektirir, ölçemedim")
     uygulanmadığı tek yoldu.
     ⚠️ `baselineMetric` iki nedenle boş kalabiliyor: (a) deploy anına yakın
        metrik saklama politikasıyla silinmiş / `take: 90` penceresinin dışında,
        (b) satır `selfMentions.byEngine` taşımıyor (protokol öncesi kayıt).
        İkisinde de `run.baselineQueries` DOLU olabildiği için per-sorgu etki
        hesaplanıyor, yani sessizce VERIFIED üretiliyordu.
     ⚠️ Simetri: belirsizlik VERIFIED'i nasıl engelliyorsa rollback önerisini de
        engelliyor; tek yönlü uygulamak hatanın kendisiydi. */
  const kapsamBilinmiyor = !coverage || (!coverage.comparable && !engineSetChanged);

  /* ⚠️⚠️ ALGILAYICI SÜRÜMÜ DE KIYASLANABİLİRLİĞİN PARÇASI (2026-08-28 gerileme
     bulgusu). `ALGILAYICI_SURUMU` aynı gün v1'den v2'ye çıktı ve bu sınır TERS
     YÖNDE ısırıyordu: düzeltme skor ŞİŞMESİNİ durdurmak içindi, sürüm sınırı
     ise sahte DÜŞÜŞ üretiyordu.
     Zincir: `run.baselineQueries` v1 ile yazıldı, takip taraması v2 ile koştu ->
     çok kelimeli kısa adlı markada `mentioned` false'a döndü -> `perQueryVisibility`
     tam o alanı okuyor -> oran düştü -> verdict 'worse' -> müşteriye "görünürlük
     düştü, bu boost'u geri almayı değerlendir" yazıldı. SİTE HİÇ DEĞİŞMEMİŞKEN.
     ⚠️ AYNI KAPIYA BAĞLANDI, yeni bir dal açılmadı: belirsizliğin KAYNAĞI farklı
        (motor kırılımı yok / algılayıcı değişti) ama SONUCU aynı, yani iki sayı
        aynı şeyi ölçmüyor. İki ayrı dal, aynı kuralın iki kez ve zamanla
        ayrışarak yazılması olurdu.
     ⚠️ Not metni SEBEBİ söylüyor: operatör "hangi kapsam" sorusunu sormadan
        ne yapacağını bilmeli. */
  const algilayici = algilayiciAyni(baselineMetric?.protokol, afterMetric?.protokol);
  const algilayiciDegisti = !algilayici.ayni;
  impact.detectorChanged = algilayiciDegisti;
  impact.detectorNote = algilayici.sebep;

  const coverageUnknown = kapsamBilinmiyor || algilayiciDegisti;
  impact.coverageUnknown = coverageUnknown;

  let data;
  if (coverageUnknown && (impact.verdict === 'improved' || impact.verdict === 'worse')) {
    const yon = impact.verdict === 'improved' ? 'artış' : 'düşüş';
    const sebep = algilayiciDegisti
      ? `${algilayici.sebep}; taban ile takip taraması aynı algılayıcıyla ölçülmemiş`
      : 'deploy anındaki taramanın motor kırılımı elde yok, motor seti değişmiş olabilir';
    data = {
      status: 'DEPLOYED',
      impact,
      verifyNote: `Ölçüm kapsamı doğrulanamadı: ${sebep}. `
        + `Görünen ${yon} doğrulanmış sayılmaz; rollback de önerilmez. `
        + `Aynı kapsamla yeni bir tarama gerekiyor.`,
    };
  } else if (engineSetChanged && impact.verdict === 'improved') {
    /* ⚠️⚠️ İYİLEŞME DALI DA KORUNUYOR (08-17 hata düzeltmesi). Motor-seti
       kontrolü YALNIZ `worse` dalındaydı ve yukarıdaki yorum da yalnız "yanlış
       düşüşle rollback önerme" diyordu. Ama kompozisyon değişimi düşüşü nasıl
       uyduruyorsa YÜKSELİŞİ de aynı kolaylıkla uyduruyor, üstelik bu yön çok
       daha pahalı:
         bir motorun kotası biter → o motorun koşuları paydadan düşer →
         görünürlük oranı kendiliğinden yükselir → verdict 'improved' →
         status VERIFIED → panelde "✓ Doğrulanmış sonuç" → vaka çalışması
         linki → `assessGuarantee` "garanti karşılandı, iade hakkı yok".
       Ölçüldü: Gemini HİÇ DEĞİŞMEZKEN, AI Overviews kota hatasıyla düşünce
       %50 → %100 (+50 puan) raporlanıyor; `compareCommonEngines` aynı veride
       gerçek değişimi 0 diyor. Yani gerçekten iade hakkı doğmuş bir müşteriye
       "garanti karşılandı" deniyordu.
       ⚠️ Asimetri hatanın kendisiydi: aynı belirsizlik iki yönde de aynı
          cevabı gerektirir, "ölçemedim". */
    const onCommon = coverage.comparable ? ` Ortak motorlarda ${coverage.baselineScore}→${coverage.currentScore}.` : '';
    const dropList = coverage.dropped.length ? ` Düşen motor(lar): ${coverage.dropped.map((d) => d.label).join(', ')}.` : '';
    const addList = coverage.added?.length ? ` Eklenen motor(lar): ${coverage.added.map((d) => d.label).join(', ')}.` : '';
    data = {
      status: 'DEPLOYED',
      impact,
      verifyNote: `Motor seti değişti — ölçüm kapsamı farklı; görünen artış kompozisyon kaynaklı olabilir, doğrulanmış sonuç sayılmaz.${dropList}${addList}${onCommon}`,
    };
  } else if (impact.verdict === 'improved') {
    data = { status: 'VERIFIED', impact, verifiedAt: measuredAt, verifyNote: null };
  } else if (impact.verdict === 'worse' && engineSetChanged) {
    const onCommon = coverage.comparable ? ` Ortak motorlarda ${coverage.baselineScore}→${coverage.currentScore}.` : '';
    const dropList = coverage.dropped.length ? ` Düşen motor(lar): ${coverage.dropped.map((d) => d.label).join(', ')}.` : '';
    data = { status: 'DEPLOYED', impact, verifyNote: `Motor seti değişti — ölçüm kapsamı farklı; "düşüş" kompozisyon kaynaklı olabilir, rollback önerilmez.${dropList}${onCommon}` };
  } else if (impact.verdict === 'worse') {
    data = { status: 'DEPLOYED', impact, verifyNote: `Görünürlük düştü (ort. ${impact.avgDelta}). Bu boost'u geri almayı (rollback) değerlendir.` };
  } else {
    data = { status: 'DEPLOYED', impact, verifyNote: impact.verdict === 'pending' ? 'Hedef sorgular sonraki taramada ölçülemedi.' : 'Anlamlı değişiklik yok (flat).' };
  }
  await prismaClient.boostRun.update({ where: { id: run.id }, data });
  logger.info('[boost-verify] etki ölçümü', { boostRunId, verdict: impact.verdict, avgDelta: impact.avgDelta, status: data.status });
  return { status: data.status, impact };
}

/**
 * Bir tenant'ın bekleyen boost'larını doğrular: GENERATED'leri dağıtım için,
 * DEPLOYED'leri (7g+ kendi içinde kontrol eder) etki için. ASLA fırlatmaz
 * (haftalık ajan + manuel tetik ortak kullanır).
 */
export async function runTenantBoostVerification(tenantId, { prismaClient = prisma } = {}) {
  const summary = { deployed: 0, failed: 0, verified: 0, results: [] };
  try {
    const pending = await prismaClient.boostRun.findMany({
      where: { tenantId, status: 'GENERATED' }, orderBy: { createdAt: 'desc' }, take: 3,
    });
    for (const run of pending) {
      try {
        const r = await verifyBoostDeployment(run.id, { prismaClient });
        if (r.status === 'DEPLOYED') summary.deployed += 1; else summary.failed += 1;
        summary.results.push({ id: run.id, status: r.status });
      } catch (err) {
        logger.warn('[boost-verify] dağıtım kontrolü hata', { boostRunId: run.id, error: err.message });
      }
    }
    const deployed = await prismaClient.boostRun.findMany({
      where: { tenantId, status: 'DEPLOYED' }, orderBy: { deployedAt: 'asc' }, take: 10,
    });
    for (const run of deployed) {
      try {
        const r = await measureBoostImpact(run.id, { prismaClient });
        if (r.status === 'VERIFIED') summary.verified += 1;
        if (r.impact) summary.results.push({ id: run.id, verdict: r.impact.verdict });
      } catch (err) {
        logger.warn('[boost-verify] etki ölçümü hata', { boostRunId: run.id, error: err.message });
      }
    }
  } catch (err) {
    logger.warn('[boost-verify] tenant doğrulama atlandı', { tenantId, error: err.message });
  }
  return summary;
}

/**
 * VERIFIED boost'un impact'inden satış-dostu SONUÇ ÖZETİ (#7). VERIFIED yalnız
 * verdict 'improved' iken set edilir → sonuç daima pozitif. null = sonuç yok.
 * Oranlar 0-1 → yüzdeye çevrilir; gün = deploy→verify aralığı.
 */
export function summarizeBoostResult(run) {
  if (!run || run.status !== 'VERIFIED' || !run.impact) return null;
  const measured = (Array.isArray(run.impact.queries) ? run.impact.queries : [])
    .filter((q) => q && q.measured && typeof q.before === 'number' && typeof q.after === 'number');
  if (!measured.length) return null;
  const beforeAvg = measured.reduce((a, q) => a + q.before, 0) / measured.length;
  const afterAvg = measured.reduce((a, q) => a + q.after, 0) / measured.length;
  const days = (run.deployedAt && run.verifiedAt)
    ? Math.round((new Date(run.verifiedAt).getTime() - new Date(run.deployedAt).getTime()) / 86_400_000)
    : null;
  const agg = run.impact.aggregate || null;
  return {
    verdict: run.impact.verdict,
    beforePct: Math.round(beforeAvg * 100),
    afterPct: Math.round(afterAvg * 100),
    deltaPct: Math.round((afterAvg - beforeAvg) * 100),
    measuredQueries: measured.length,
    days,
    verifiedAt: run.verifiedAt || null,
    // İstatistiksel anlamlılık (A1): Wilson CI'lar çakışmıyorsa true; örneklem = sonra koşu sayısı.
    significant: agg ? Boolean(agg.significant) : null,
    sampleRuns: agg ? (agg.after?.total ?? null) : null,
    /* ⚠️⚠️ MOTOR-SETİ BAYRAĞI AŞAĞI TAŞINIYOR (08-17). `assessGuarantee` bu
       özetten başka hiçbir şey görmüyor; bayrak taşınmazsa garanti katmanı
       kompozisyon değişimini fark edemez. Bu ÖNEMLİ çünkü düzeltmeden ÖNCE
       oluşmuş VERIFIED kayıtlar veritabanında durabilir; onları da korumanın
       tek yolu bu alan. */
    engineSetChanged: Boolean(run.impact.engineCoverage?.engineSetChanged),
    /* ⚠️⚠️ "ÖLÇEMEDİM" BAYRAĞI DA TAŞINIYOR (08-28). `measureBoostImpact` artık
       kapsamı ölçemediği koşuya VERIFIED vermiyor, ama DÜZELTMEDEN ÖNCE
       oluşmuş VERIFIED kayıtlar veritabanında duruyor; onları koruyan tek yol
       bu alan (aynı gerekçe `engineSetChanged` için de yazılmıştı).
       ⚠️ Alan YOKSA `engineCoverage`ten TÜRETİLİYOR: karşılaştırma da yapılamamış
          ve motor seti de değişmemiş görünüyorsa, bu "değişmedi" değil
          "kıyaslayamadım" demektir (`compareCommonEngines` boş nesnesi).
       ⚠️ `engineCoverage` HİÇ YOKSA (08-17 öncesi kayıt) geriye dönük "belirsiz"
          İLAN EDİLMİYOR: o kayıtlarda hiçbir kompozisyon verisi yok ve varsayım
          üretmek, düzeltmeye çalıştığımız sınıfın ta kendisi olurdu. Kaynakta
          kapatıldı; eski kayıtlar için doğru yol yeniden ölçüm. */
    coverageUnknown: run.impact.coverageUnknown === true
      || Boolean(run.impact.engineCoverage
        && !run.impact.engineCoverage.comparable
        && !run.impact.engineCoverage.engineSetChanged),
  };
}

export default {
  runTenantBoostVerification,
  summarizeBoostResult,
  extractJsonLdBlocks,
  jsonLdReferencesTenant,
  parseExpectedJsonLdBlocks,
  parseExpectedJsonLd,
  checkJsonLdDeployed,
  checkLlmsTxtDeployed,
  perQueryVisibility,
  computeQueryImpact,
  verifyBoostDeployment,
  measureBoostImpact,
};
