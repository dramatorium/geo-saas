/**
 * SAYFA ANALİZ MOTORU — deterministik, ağsız, açıklanabilir.
 *
 * Girdi: bir dokümanın canlı HTML"i (ya da önerilen revision"ı).
 * Çıktı: bulgular + skor + hangi kuralın neden tetiklendiği.
 *
 * ⚠️⚠️ SKOR AÇIKLANABİLİR OLMAK ZORUNDA. Tek bir sayı ("SEO puanınız 68")
 *    kullanıcıya hiçbir şey söylemez ve doğrulanamaz. Bu yüzden skor, ağırlıkları
 *    AÇIKÇA yazılmış kuralların toplamı olarak üretiliyor ve çıktı hangi kuralın
 *    kaç puan götürdüğünü taşıyor. Kural setinin sürümü `ANALYSIS_VERSION`;
 *    kurallar değişince eski koşularla kıyaslama YAPILMAZ.
 *
 * ⚠️ NE ÖLÇMEDİĞİMİZİ DE SÖYLÜYORUZ. `notMeasured` listesi bilerek var: sıralama,
 *    gerçek trafik ve rakip karşılaştırması bu motorun ölçtüğü şeyler DEĞİL.
 *    Sessiz kalmak, kullanıcının skoru "genel başarı" sanmasına yol açardı.
 *
 * ⚠️ LLM YOK. Analiz mekaniktir; aynı HTML her zaman aynı bulguyu verir.
 */

import * as cheerio from 'cheerio';

import { LENGTH_GUIDE, TWITTER_CARD_TYPES } from './seoShape.js';

export const ANALYSIS_VERSION = 1;
export const ANALYZER_ENGINE = 'okami-page-analyzer';

const SEVERITY = Object.freeze({ CRITICAL: 'critical', WARNING: 'warning', INFO: 'info' });

/**
 * Kural kataloğu. `weight` = geçilemediğinde 100 üzerinden kaç puan gider.
 * Toplam ağırlık 100"e eşit olmak ZORUNDA (aşağıda testle kilitli).
 */
export const RULES = Object.freeze([
  { code: 'TITLE_MISSING', weight: 14, severity: SEVERITY.CRITICAL, field: 'title', label: 'Sayfa başlığı yok' },
  { code: 'TITLE_LENGTH', weight: 6, severity: SEVERITY.WARNING, field: 'title', label: 'Başlık uzunluğu rehber dışında' },
  { code: 'META_DESCRIPTION_MISSING', weight: 12, severity: SEVERITY.CRITICAL, field: 'metaDescription', label: 'Meta açıklama yok' },
  { code: 'META_DESCRIPTION_LENGTH', weight: 5, severity: SEVERITY.WARNING, field: 'metaDescription', label: 'Meta açıklama uzunluğu rehber dışında' },
  { code: 'CANONICAL_MISSING', weight: 8, severity: SEVERITY.WARNING, field: 'canonicalUrl', label: 'Kanonik adres yok' },
  { code: 'NOINDEX_SET', weight: 10, severity: SEVERITY.CRITICAL, field: 'robotsIndex', label: 'Sayfa arama motorlarına kapalı' },
  { code: 'H1_MISSING', weight: 8, severity: SEVERITY.WARNING, field: 'bodyHtml', label: 'Ana başlık (H1) yok' },
  { code: 'H1_MULTIPLE', weight: 4, severity: SEVERITY.WARNING, field: 'bodyHtml', label: 'Birden fazla H1 var' },
  { code: 'CONTENT_THIN', weight: 10, severity: SEVERITY.WARNING, field: 'bodyHtml', label: 'İçerik çok kısa' },
  { code: 'IMG_ALT_MISSING', weight: 5, severity: SEVERITY.WARNING, field: 'bodyHtml', label: 'Alternatif metni olmayan görsel var' },
  { code: 'OG_INCOMPLETE', weight: 6, severity: SEVERITY.INFO, field: 'ogTitle', label: 'Sosyal paylaşım alanları eksik' },
  { code: 'TWITTER_CARD_MISSING', weight: 2, severity: SEVERITY.INFO, field: 'twitterCard', label: 'Kart türü seçilmemiş' },
  { code: 'SCHEMA_MISSING', weight: 10, severity: SEVERITY.WARNING, field: 'schemaJson', label: 'Yapılandırılmış veri yok' },
  /* ⚠️⚠️ `ANSWERABLE_MISSING`, `GEO_SHORT_ANSWER` ve `GEO_FAQ` BU LİSTEDEN
     ÇIKARILDI (08-17 hata düzeltmesi). Üçü de katalogda duruyordu ama
     `analyzeSignals` içinde HİÇBİRİ emit edilmiyordu: ağırlıkları 0 olduğu için
     skoru etkilemiyorlardı, ama katalogda olmak "bunu ÖLÇÜYORUZ" demek.
     Bu modülün başlığındaki söz tam tersini vaat ediyor: "NE ÖLÇMEDİĞİMİZİ DE
     SÖYLÜYORUZ". Ölçmediğimiz bir şeyi ölçüyormuş gibi listelemek, o sözü
     sessizce bozuyordu. Üçü de `NOT_MEASURED` listesine taşındı; ölçülmeye
     başlandıklarında buraya geri gelirler. */
]);

/** GEO tarafı: kısa cevap + SSS blokları ayrı puanlanır. */
export const GEO_RULES = Object.freeze([
]);

/** Bu motorun ÖLÇMEDİĞİ şeyler — panelde açıkça yazılır. */
export const NOT_MEASURED = Object.freeze([
  'Arama motoru sıralaması',
  'Gerçek ziyaretçi trafiği',
  'Rakip karşılaştırması',
  'Sayfa açılış hızı',
  'Backlink profili',
  // ⚠️ Bu üçü daha önce katalogda "ölçülüyor" gibi duruyordu, oysa hiç emit
  //    edilmiyordu (bkz. yukarıdaki not). Doğru yer burası.
  'Doğrudan cevaplanabilir bölüm varlığı',
  'Kısa cevap paragrafı',
  'SSS bölümü',
]);

const MIN_WORDS = 120;

function textWordCount(text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  return clean ? clean.split(' ').length : 0;
}

/**
 * HTML"den analiz için gereken sinyalleri çıkarır.
 * Ham HTML"i ÇIKTIYA KOYMUYORUZ: analiz kayıtları panelde ve raporlarda
 * gösteriliyor, sayfanın tamamını oraya taşımak gereksiz veri yayılımı olurdu.
 */
export function extractPageSignals(html) {
  const $ = cheerio.load(String(html || ''));

  const jsonLd = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    const raw = $(el).contents().text().trim();
    if (!raw) return;
    try { jsonLd.push(JSON.parse(raw)); } catch { /* bozuk JSON-LD: sayılmaz */ }
  });

  const images = [];
  $('img').each((_, el) => {
    images.push({ hasAlt: Boolean(($(el).attr('alt') || '').trim()) });
  });

  const metaBy = (selector) => ($(selector).attr('content') || '').trim() || null;
  const robots = (metaBy('meta[name="robots"]') || '').toLowerCase();

  return {
    title: ($('title').first().text() || '').trim() || null,
    metaDescription: metaBy('meta[name="description"]'),
    canonicalUrl: ($('link[rel="canonical"]').attr('href') || '').trim() || null,
    robotsIndex: !robots.includes('noindex'),
    robotsFollow: !robots.includes('nofollow'),
    ogTitle: metaBy('meta[property="og:title"]'),
    ogDescription: metaBy('meta[property="og:description"]'),
    ogImageUrl: metaBy('meta[property="og:image"]'),
    twitterCard: metaBy('meta[name="twitter:card"]'),
    h1Count: $('h1').length,
    h2Count: $('h2').length,
    wordCount: textWordCount($('body').text() || $.root().text()),
    images,
    jsonLdCount: jsonLd.length,
    jsonLdTypes: jsonLd.flatMap((block) => {
      const graph = Array.isArray(block?.['@graph']) ? block['@graph'] : [block];
      return graph.map((node) => node?.['@type']).filter(Boolean).flat();
    }),
    internalLinkCount: $('a[href^="/"], a[href*="://"]').length,
  };
}

/**
 * Sinyallerden bulgu üretir.
 *
 * @param {object} signals extractPageSignals çıktısı (ya da revision"dan türetilmiş eşdeğeri)
 * @returns {{score:number, findings:Array, deductions:Array, notMeasured:string[], analysisVersion:number}}
 */
export function analyzeSignals(signals = {}) {
  const findings = [];
  const failed = new Set();

  const fail = (code, message, suggestion) => {
    const rule = RULES.find((r) => r.code === code) || GEO_RULES.find((r) => r.code === code);
    failed.add(code);
    findings.push({
      code,
      severity: rule?.severity || SEVERITY.INFO,
      field: rule?.field || null,
      message,
      suggestion: suggestion || null,
      weight: rule?.weight ?? 0,
    });
  };

  // ── Arama görünümü ─────────────────────────────────────────────────
  if (!signals.title) {
    fail('TITLE_MISSING', 'Sayfanın arama başlığı yok.', 'Sayfayı özetleyen 30-60 karakterlik bir başlık yazın.');
  } else {
    const len = [...signals.title].length;
    if (len < LENGTH_GUIDE.title.min || len > LENGTH_GUIDE.title.max) {
      fail('TITLE_LENGTH',
        `Başlık ${len} karakter; rehber ${LENGTH_GUIDE.title.min}-${LENGTH_GUIDE.title.max} arası.`,
        'Arama sonucunda kırpılmaması için başlığı rehber aralığına çekin.');
    }
  }

  if (!signals.metaDescription) {
    fail('META_DESCRIPTION_MISSING', 'Meta açıklama yok.', 'Sayfayı özetleyen 70-155 karakterlik bir açıklama yazın.');
  } else {
    const len = [...signals.metaDescription].length;
    if (len < LENGTH_GUIDE.metaDescription.min || len > LENGTH_GUIDE.metaDescription.max) {
      fail('META_DESCRIPTION_LENGTH',
        `Meta açıklama ${len} karakter; rehber ${LENGTH_GUIDE.metaDescription.min}-${LENGTH_GUIDE.metaDescription.max} arası.`,
        'Açıklamayı rehber aralığına çekin.');
    }
  }

  if (!signals.canonicalUrl) {
    fail('CANONICAL_MISSING', 'Kanonik adres tanımlı değil.', 'Aynı içeriğin farklı adreslerde çoğalmasını önlemek için kanonik adres verin.');
  }

  if (signals.robotsIndex === false) {
    fail('NOINDEX_SET', 'Bu sayfa arama motorlarına kapalı (noindex).', 'Sayfa arama sonuçlarında çıkacaksa noindex kaldırılmalı.');
  }

  // ── İçerik yapısı ──────────────────────────────────────────────────
  if (!signals.h1Count) {
    fail('H1_MISSING', 'Sayfada ana başlık (H1) yok.', 'Sayfanın konusunu veren tek bir H1 ekleyin.');
  } else if (signals.h1Count > 1) {
    fail('H1_MULTIPLE', `Sayfada ${signals.h1Count} adet H1 var.`, 'Tek bir H1 bırakın, diğerlerini H2 yapın.');
  }

  if ((signals.wordCount || 0) < MIN_WORDS) {
    fail('CONTENT_THIN',
      `İçerik ${signals.wordCount || 0} kelime; ${MIN_WORDS} kelimenin altında.`,
      'Sayfayı kullanıcının sorusunu gerçekten yanıtlayacak kadar genişletin.');
  }

  const images = Array.isArray(signals.images) ? signals.images : [];
  const altsiz = images.filter((img) => !img.hasAlt).length;
  if (altsiz > 0) {
    fail('IMG_ALT_MISSING', `${altsiz} görselde alternatif metin yok.`, 'Her görsele içeriği anlatan bir alt metni ekleyin.');
  }

  // ── Sosyal ─────────────────────────────────────────────────────────
  if (!signals.ogTitle || !signals.ogDescription || !signals.ogImageUrl) {
    fail('OG_INCOMPLETE', 'Sosyal paylaşım alanları eksik.', 'Paylaşım başlığı, açıklaması ve görselini doldurun.');
  }
  if (!signals.twitterCard || !TWITTER_CARD_TYPES.includes(String(signals.twitterCard).toLowerCase())) {
    fail('TWITTER_CARD_MISSING', 'Geçerli bir kart türü seçilmemiş.', 'summary ya da summary_large_image seçin.');
  }

  // ── Yapılandırılmış veri ───────────────────────────────────────────
  if (!signals.jsonLdCount) {
    fail('SCHEMA_MISSING', 'Sayfada yapılandırılmış veri (JSON-LD) yok.', 'Sayfa türüne uygun bir schema ekleyin.');
  }

  const totalWeight = RULES.reduce((sum, r) => sum + r.weight, 0);
  const lost = findings.reduce((sum, f) => sum + (f.weight || 0), 0);
  const score = Math.max(0, Math.round(((totalWeight - lost) / totalWeight) * 100));

  return {
    score,
    findings,
    deductions: findings
      .filter((f) => f.weight > 0)
      .map((f) => ({ code: f.code, weight: f.weight })),
    notMeasured: [...NOT_MEASURED],
    analysisVersion: ANALYSIS_VERSION,
    engine: ANALYZER_ENGINE,
    signals: {
      wordCount: signals.wordCount || 0,
      h1Count: signals.h1Count || 0,
      h2Count: signals.h2Count || 0,
      imageCount: images.length,
      jsonLdCount: signals.jsonLdCount || 0,
      jsonLdTypes: [...new Set(signals.jsonLdTypes || [])].slice(0, 20),
      internalLinkCount: signals.internalLinkCount || 0,
    },
  };
}

/** HTML"den uçtan uca analiz. */
export function analyzeHtml(html) {
  return analyzeSignals(extractPageSignals(html));
}

/**
 * Bir REVISION"ın (önerilen hâlin) analizi — "bu değişikliği yaparsam skorum ne
 * olur" sorusunu yanıtlar.
 *
 * ⚠️ Revision"da yalnız SEO alanları olabilir (gövde HTML"i olmayabilir). O
 *    durumda gövdeye bağlı kurallar CANLI sayfadan alınan sinyallerle
 *    tamamlanıyor; yoksa "içerik çok kısa" gibi bulgular, hiç içerik
 *    değiştirilmediği hâlde yanlışlıkla tetiklenirdi.
 */
export function analyzeRevision(revision, liveSignals = null) {
  const seo = revision?.seo || {};
  const base = liveSignals || {};

  const bodySignals = revision?.bodyHtml
    ? extractPageSignals(`<html><body>${revision.bodyHtml}</body></html>`)
    : null;

  return analyzeSignals({
    ...base,
    title: seo.title ?? base.title ?? null,
    metaDescription: seo.metaDescription ?? base.metaDescription ?? null,
    canonicalUrl: seo.canonicalUrl ?? base.canonicalUrl ?? null,
    robotsIndex: seo.robotsIndex ?? base.robotsIndex ?? true,
    robotsFollow: seo.robotsFollow ?? base.robotsFollow ?? true,
    ogTitle: seo.ogTitle ?? base.ogTitle ?? null,
    ogDescription: seo.ogDescription ?? base.ogDescription ?? null,
    ogImageUrl: seo.ogImageUrl ?? base.ogImageUrl ?? null,
    twitterCard: seo.twitterCard ?? base.twitterCard ?? null,
    jsonLdCount: seo.schemaJson ? 1 : (base.jsonLdCount || 0),
    jsonLdTypes: seo.schemaJson ? collectSchemaTypes(seo.schemaJson) : (base.jsonLdTypes || []),
    // Gövde verilmişse ONDAN, verilmemişse canlı sayfadan.
    h1Count: bodySignals ? bodySignals.h1Count : (base.h1Count || 0),
    h2Count: bodySignals ? bodySignals.h2Count : (base.h2Count || 0),
    wordCount: bodySignals ? bodySignals.wordCount : (base.wordCount || 0),
    images: bodySignals ? bodySignals.images : (base.images || []),
    internalLinkCount: bodySignals ? bodySignals.internalLinkCount : (base.internalLinkCount || 0),
  });
}

function collectSchemaTypes(schemaJson) {
  const graph = Array.isArray(schemaJson?.['@graph']) ? schemaJson['@graph'] : [schemaJson];
  return graph.map((node) => node?.['@type']).filter(Boolean).flat();
}

/**
 * İki analiz arasındaki fark — "bu revision neyi düzeltiyor, neyi bozuyor".
 * ⚠️ Bozulanları da RAPORLUYORUZ: yalnız iyileşmeyi göstermek, bir alanı
 *    düzeltirken başka bir alanı bozan öneriyi güzel gösterirdi.
 */
export function compareAnalyses(before, after) {
  const beforeCodes = new Set((before?.findings || []).map((f) => f.code));
  const afterCodes = new Set((after?.findings || []).map((f) => f.code));

  return {
    scoreBefore: before?.score ?? null,
    scoreAfter: after?.score ?? null,
    scoreDelta: (after?.score ?? 0) - (before?.score ?? 0),
    resolved: [...beforeCodes].filter((code) => !afterCodes.has(code)),
    introduced: [...afterCodes].filter((code) => !beforeCodes.has(code)),
    unchanged: [...beforeCodes].filter((code) => afterCodes.has(code)),
  };
}

export default {
  ANALYSIS_VERSION,
  ANALYZER_ENGINE,
  RULES,
  GEO_RULES,
  NOT_MEASURED,
  extractPageSignals,
  analyzeSignals,
  analyzeHtml,
  analyzeRevision,
  compareAnalyses,
};
