/**
 * CANLI ÇIKTI DOĞRULAMASI — "LIVE" durumunun tek meşru kaynağı.
 *
 * ⚠️⚠️ MAKBUZ BURAYA GİRMEZ. Connector"ın "uyguladım" demesi bir BEYANDIR;
 *    bu modül sayfayı BAĞIMSIZ olarak çeker ve alanları KENDİ gözüyle
 *    karşılaştırır. Eklenti içeriği kaydedip önbellek yüzünden hiç
 *    yayınlamamış olabilir, tema alanı basmıyor olabilir, bir başka eklenti
 *    değeri eziyor olabilir. Üçünde de makbuz "başarılı" der ve sayfada
 *    hiçbir şey değişmemiştir.
 *
 * ⚠️ TÜM ALANLARIN EŞLEŞMESİ ŞART DEĞİL, ama hangi alanın eşleşmediği
 *    RAPORLANIR. "Kısmen canlı" gerçek bir durumdur (title uygulanmış, schema
 *    uygulanmamış) ve kullanıcı bunu görmeli. Karar kuralı aşağıda açıkça
 *    yazılı: kritik alanlar eşleşmezse LIVE değil.
 *
 * ⚠️ AĞ GÜVENLİĞİ MEVCUT KATMANDA: `services/ssrfGuard.js`. Bu dosya yeni bir
 *    fetch yolu AÇMIYOR.
 */

import crypto from 'crypto';
import * as cheerio from 'cheerio';

import { safeGet, FETCH_LIMITS } from '../ssrfGuard.js';
import { htmlWithRenderFallback } from '../render/renderClient.js';
import { normalizeSeo } from '../studio/seoShape.js';

/**
 * Doğrulamanın KRİTİK saydığı alanlar.
 *
 * ⚠️ Liste dar: bir sayfanın "canlıya alındı" sayılması için başlığın ve
 *    açıklamanın gerçekten görünmesi yeterli. Sosyal alanları da kritik
 *    saysaydık, tema Open Graph basmayan her müşteride dağıtım sonsuza dek
 *    DELIVERED"da kalırdı; oysa asıl iş yapılmıştır.
 */
export const CRITICAL_FIELDS = Object.freeze(['title', 'metaDescription']);

/** Karşılaştırılan tüm alanlar. */
export const COMPARED_FIELDS = Object.freeze([
  'title', 'metaDescription', 'canonicalUrl', 'robotsIndex', 'robotsFollow',
  'ogTitle', 'ogDescription', 'ogImageUrl', 'twitterCard', 'schemaJson',
]);

function normalizeText(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

/** Canlı HTML"den SEO alanlarını okur. */
export function readLiveSeo(html) {
  const $ = cheerio.load(String(html || ''));
  const meta = (selector) => normalizeText($(selector).attr('content')) || null;
  const robots = (meta('meta[name="robots"]') || '').toLowerCase();

  const jsonLd = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    const raw = $(el).contents().text().trim();
    if (!raw) return;
    try { jsonLd.push(JSON.parse(raw)); } catch { /* bozuk blok sayılmaz */ }
  });

  return {
    title: normalizeText($('title').first().text()) || null,
    metaDescription: meta('meta[name="description"]'),
    canonicalUrl: normalizeText($('link[rel="canonical"]').attr('href')) || null,
    robotsIndex: !robots.includes('noindex'),
    robotsFollow: !robots.includes('nofollow'),
    ogTitle: meta('meta[property="og:title"]'),
    ogDescription: meta('meta[property="og:description"]'),
    ogImageUrl: meta('meta[property="og:image"]'),
    twitterCard: meta('meta[name="twitter:card"]'),
    jsonLdBlocks: jsonLd,
  };
}

/** Beklenen schema canlıdaki bloklardan birinde var mı? */
function schemaMatches(expected, blocks) {
  if (!expected) return true; // beklenti yoksa eşleşme sorusu da yok
  const wanted = JSON.stringify(expected);
  return blocks.some((block) => {
    if (JSON.stringify(block) === wanted) return true;
    // @graph içine gömülmüş olabilir.
    const graph = Array.isArray(block?.['@graph']) ? block['@graph'] : [];
    return graph.some((node) => JSON.stringify(node) === wanted);
  });
}

/**
 * Beklenen revision ile canlı sayfayı karşılaştırır (SAF; ağ yok).
 *
 * @returns {{ passed:boolean, fields:object, matchedCount:number, criticalMismatches:string[] }}
 */
export function compareLive(expectedSeo, liveSeo) {
  const expected = normalizeSeo(expectedSeo);
  const fields = {};
  const criticalMismatches = [];

  for (const field of COMPARED_FIELDS) {
    const want = expected[field];

    // ⚠️ BEKLENTİSİ OLMAYAN ALAN "eşleşmedi" SAYILMAZ. Revision title
    //    göndermiyorsa canlıdaki başlık neyse odur; onu uyumsuzluk diye
    //    raporlamak kullanıcıyı olmayan bir sorunla uğraştırırdı.
    if (want === null || want === undefined) {
      fields[field] = { expected: null, observed: null, state: 'not_expected' };
      continue;
    }

    let matched;
    let observed;
    if (field === 'schemaJson') {
      observed = liveSeo.jsonLdBlocks?.length || 0;
      matched = schemaMatches(want, liveSeo.jsonLdBlocks || []);
    } else if (field === 'robotsIndex' || field === 'robotsFollow') {
      observed = liveSeo[field];
      matched = Boolean(want) === Boolean(observed);
    } else {
      observed = liveSeo[field] ?? null;
      matched = normalizeText(want) === normalizeText(observed);
    }

    fields[field] = { expected: field === 'schemaJson' ? 'schema' : want, observed, state: matched ? 'match' : 'mismatch' };
    if (!matched && CRITICAL_FIELDS.includes(field)) criticalMismatches.push(field);
  }

  const karsilastirilanAdlar = Object.entries(fields)
    .filter(([, f]) => f.state !== 'not_expected')
    .map(([ad]) => ad);
  const compared = Object.values(fields).filter((f) => f.state !== 'not_expected');
  const matchedCount = compared.filter((f) => f.state === 'match').length;

  /* ⚠️⚠️ YALNIZ ROBOTS KARŞILAŞTIRILDIYSA "CANLI" DENMİYOR (08-17 düzeltmesi).
     `normalizeSeo` eksik alanları `null` ile dolduruyor ve `compareLive` `null`
     beklentiyi `not_expected` sayıp atlıyor; ama `robotsIndex`/`robotsFollow`
     hiçbir zaman null olmuyor (varsayılan true). Sonuç: içerik alanı BOŞ olan
     bir revision (ör. yalnız gövde üreten FAQ görevi) teslim edilince canlıda
     KARŞILAŞTIRILAN TEK ŞEY robots oluyor, kritik uyuşmazlık çıkmıyor ve
     dağıtım LIVE damgalanıyordu. Canlı sayfa hiç değişmemiş olsa bile.
     "Canlıda doğrulandı" demek için en az bir İÇERİK alanı görülmüş olmalı. */
  const ROBOTS_ALANLARI = ['robotsIndex', 'robotsFollow'];
  const icerikAlaniGoruldu = karsilastirilanAdlar.some((ad) => !ROBOTS_ALANLARI.includes(ad));

  return {
    // KARAR KURALI: kritik alanların HEPSİ eşleşmeli. Diğerleri rapor edilir.
    passed: criticalMismatches.length === 0 && compared.length > 0 && icerikAlaniGoruldu,
    comparedFields: karsilastirilanAdlar,
    contentFieldSeen: icerikAlaniGoruldu,
    fields,
    matchedCount,
    comparedCount: compared.length,
    criticalMismatches,
  };
}

/** Gözlenen hâlin özeti (denetim kaydına yazılır). */
export function observedHash(liveSeo) {
  const core = COMPARED_FIELDS
    .filter((f) => f !== 'schemaJson')
    .map((f) => `${f}=${normalizeText(liveSeo[f])}`)
    .join('\n');
  return crypto.createHash('sha256').update(core).digest('hex');
}

/**
 * Canlı sayfayı çekip doğrular.
 *
 * @param {Function} [fetchFn] Test seam"i.
 */
export async function verifyLiveOutput({ document, revision, fetchFn = null, renderFn = null }) {
  /* ⚠️ `FETCH_LIMITS.maxContentLength` diye bir alan YOK (08-17 düzeltmesi).
     Anahtarlar: ROBOTS_TXT, LLMS_TXT, JSON_API, PAGE_HTML. Var olmayan alan
     `undefined` dönüyor, `safeGet` de 8 MB"lık emniyet supabına düşüyordu; yani
     kod "en-az-yetki limiti veriyorum" derken aslında TAVANI veriyordu, üstelik
     sessizce. Alan adı sözleşmeden doğrulanmadan tahmin edilmişti. */
  const getter = fetchFn || ((url) => safeGet(url, { maxContentLength: FETCH_LIMITS.PAGE_HTML }));

  let html;
  try {
    const response = await getter(document.canonicalUrl);
    const staticHtml = typeof response === 'string' ? response : (response?.data ?? '');
    if (!staticHtml) {
      return { passed: false, note: 'Canlı sayfa boş döndü.', observed: null, observedHash: null };
    }
    html = await htmlWithRenderFallback(document.canonicalUrl, staticHtml, renderFn ? { renderFn } : {})
      .catch(() => staticHtml);
  } catch {
    // ⚠️ Sayfa ÇEKİLEMEDİ "doğrulama başarısız" demek DEĞİL, "doğrulanamadı"
    //    demek. İkisi de LIVE"a geçirmiyor ama not farklı: kullanıcı sitesinin
    //    kapalı olduğunu bilmeli, içeriğin uygulanmadığını değil.
    return { passed: false, note: 'Canlı sayfa çekilemedi; doğrulama yapılamadı.', observed: null, observedHash: null };
  }

  const liveSeo = readLiveSeo(html);
  const comparison = compareLive(revision.seo, liveSeo);

  return {
    passed: comparison.passed,
    observed: {
      fields: comparison.fields,
      matchedCount: comparison.matchedCount,
      comparedCount: comparison.comparedCount,
      criticalMismatches: comparison.criticalMismatches,
    },
    observedHash: observedHash(liveSeo),
    note: comparison.passed
      ? `Canlı sayfada ${comparison.matchedCount}/${comparison.comparedCount} alan eşleşti.`
      : `Kritik alanlar canlıda görünmüyor: ${comparison.criticalMismatches.join(', ') || 'karşılaştırılacak alan yok'}.`,
  };
}

export default {
  CRITICAL_FIELDS,
  COMPARED_FIELDS,
  readLiveSeo,
  compareLive,
  observedHash,
  verifyLiveOutput,
};
