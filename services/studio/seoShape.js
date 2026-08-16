/**
 * SEO yapılandırmasının KANONİK ŞEKLİ — tek kaynak.
 *
 * Üç yer aynı şekli kullanır ve birbirinden sapamaz:
 *   ContentRevision.seo          → ÖNERİLEN hal
 *   SeoConfiguration.*           → CANLI hal
 *   connector manifest payload   → TESLİM EDİLEN hal
 *
 * Şekil tek yerde tanımlı olmasaydı "önce/sonra diff" iki farklı şekli
 * karşılaştırır ve sahte fark üretirdi.
 *
 * ⚠️ HASH DETERMİNİSTİK OLMAK ZORUNDA. `contentHash` üç şeyi birden taşıyor:
 *    idempotency anahtarı, manifest bütünlüğü ve canlı çıktı doğrulaması.
 *    Bu yüzden alan sırası SABİT (FIELD_ORDER), JSON.stringify anahtar sırasına
 *    bırakılmıyor ve schemaJson ayrıca kendi içinde derin-sıralanıyor: aynı
 *    anlamdaki iki nesne aynı hash'i vermeli, yoksa hiç değişmemiş bir sayfa
 *    her kayıtta "değişti" görünürdü.
 */

import crypto from 'crypto';

/** Hash'e giren alanlar, SABİT sırada. Yeni alan SONA eklenir (eski hash'ler
 *  bozulmasın diye ortaya sokuşturulmaz) ve SEO_SHAPE_VERSION artırılır. */
export const FIELD_ORDER = Object.freeze([
  'title',
  'metaDescription',
  'canonicalUrl',
  'robotsIndex',
  'robotsFollow',
  'ogTitle',
  'ogDescription',
  'ogImageUrl',
  'twitterCard',
  'schemaJson',
  'llmsTxt',
]);

export const SEO_SHAPE_VERSION = 1;

/** X/Twitter kart türleri (kamuya açık standart). */
export const TWITTER_CARD_TYPES = Object.freeze(['summary', 'summary_large_image', 'app', 'player']);

/**
 * Uzunluk rehberi — SERT SINIR DEĞİL, göstergedir.
 *
 * ⚠️ Uzun başlığı REDDETMİYORUZ, uyarıyoruz. Arama motorlarının kırpma eşiği
 *    piksel tabanlı ve değişken; karakter sayısı yalnız yaklaşık bir vekil.
 *    Bunu doğrulama hatasına çevirmek kullanıcıyı kendi bildiği doğruyu
 *    yazamaz hale getirirdi. Sert sınırlar yalnız DEPOLAMA sınırlarıdır
 *    (MAX_LENGTHS), veri bütünlüğü için.
 */
export const LENGTH_GUIDE = Object.freeze({
  title: { min: 30, max: 60 },
  metaDescription: { min: 70, max: 155 },
  ogTitle: { min: 0, max: 88 },
  ogDescription: { min: 0, max: 200 },
});

/** Depolama sınırları — bunlar SERT. Aşan girdi 400 ile reddedilir. */
export const MAX_LENGTHS = Object.freeze({
  title: 300,
  metaDescription: 1000,
  canonicalUrl: 2048,
  ogTitle: 300,
  ogDescription: 1000,
  ogImageUrl: 2048,
  twitterCard: 40,
  llmsTxt: 100_000,
});

/** schemaJson için serileştirilmiş üst sınır (kanonik JSON, bayt). */
export const MAX_SCHEMA_BYTES = 200_000;

function cleanString(value, max) {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') return null;
  // Kontrol karakterlerini (satır sonu hariç) at: bunlar HTML'e basıldığında
  // görünmez ama hash'i değiştirir → sahte "değişti" farkı üretir.
  const stripped = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  const trimmed = stripped.trim();
  if (!trimmed) return null;
  return typeof max === 'number' ? trimmed.slice(0, max) : trimmed;
}

function cleanBool(value, fallback) {
  if (value === true || value === false) return value;
  if (value === 'true') return true;
  if (value === 'false') return false;
  /* ⚠️⚠️ SAYISAL 0/1 DE KABUL EDİLİYOR (08-17 hata düzeltmesi). Eskiden
     `robotsIndex: 0` gönderen bir istemci sessizce `fallback`e (true) düşüyordu,
     yani "dizine alma" talimatı "dizine al"a çevriliyordu. JSON'da 0/1 ile
     boolean ifade etmek yaygın; sessizce TERSİNE çevirmek en kötü cevap.
     Tanınmayan değer hâlâ `fallback`e düşüyor, ama artık 0 ve 1 tanınıyor. */
  if (value === 0 || value === 1) return value === 1;
  return fallback;
}

/**
 * Nesneleri anahtar sırasına göre derin sıralar. JSON-LD'de anahtar sırası
 * anlam taşımaz; sıralamazsak aynı schema iki farklı hash üretir.
 */
export function deepSortValue(value) {
  if (Array.isArray(value)) return value.map(deepSortValue);
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = deepSortValue(value[key]);
    return out;
  }
  return value;
}

/**
 * Serbest girdiyi kanonik SEO nesnesine çevirir. EKSİK ALANLAR null OLARAK
 * DOLDURULUR — "alan yok" ile "alan boş" arasındaki farkı hash'e taşımamak için.
 *
 * @param {object} input
 * @returns {object} FIELD_ORDER sırasında, tam kanonik nesne
 */
export function normalizeSeo(input) {
  const src = input && typeof input === 'object' ? input : {};

  let schemaJson = null;
  if (src.schemaJson !== null && src.schemaJson !== undefined) {
    if (typeof src.schemaJson === 'string') {
      try { schemaJson = JSON.parse(src.schemaJson); } catch { schemaJson = null; }
    } else if (typeof src.schemaJson === 'object') {
      schemaJson = src.schemaJson;
    }
    if (schemaJson !== null) schemaJson = deepSortValue(schemaJson);
  }

  const twitterCardRaw = cleanString(src.twitterCard, MAX_LENGTHS.twitterCard);
  const twitterCard = twitterCardRaw && TWITTER_CARD_TYPES.includes(twitterCardRaw.toLowerCase())
    ? twitterCardRaw.toLowerCase()
    : null;

  // Anahtar sırası FIELD_ORDER ile birebir — hash bu sıraya bağlı.
  return {
    title: cleanString(src.title, MAX_LENGTHS.title),
    metaDescription: cleanString(src.metaDescription, MAX_LENGTHS.metaDescription),
    canonicalUrl: cleanString(src.canonicalUrl, MAX_LENGTHS.canonicalUrl),
    robotsIndex: cleanBool(src.robotsIndex, true),
    robotsFollow: cleanBool(src.robotsFollow, true),
    ogTitle: cleanString(src.ogTitle, MAX_LENGTHS.ogTitle),
    ogDescription: cleanString(src.ogDescription, MAX_LENGTHS.ogDescription),
    ogImageUrl: cleanString(src.ogImageUrl, MAX_LENGTHS.ogImageUrl),
    twitterCard,
    schemaJson,
    llmsTxt: cleanString(src.llmsTxt, MAX_LENGTHS.llmsTxt),
  };
}

/** Kanonik JSON metni — hash ve manifest imzası bunun üstünden hesaplanır. */
export function canonicalSeoJson(seo) {
  const normalized = normalizeSeo(seo);
  const ordered = {};
  for (const field of FIELD_ORDER) ordered[field] = normalized[field] ?? null;
  return JSON.stringify(ordered);
}

/**
 * Revision içerik parmak izi. Gövde HTML'i de hash'e girer: yalnız SEO alanları
 * hash'lenseydi metni değişmiş ama meta'sı aynı kalmış bir revision "aynı" sayılıp
 * teslim atlanırdı.
 */
export function seoContentHash(seo, bodyHtml = null) {
  const body = typeof bodyHtml === 'string' ? bodyHtml : '';
  return crypto
    .createHash('sha256')
    .update(`v${SEO_SHAPE_VERSION}\n`)
    .update(canonicalSeoJson(seo))
    .update('\n')
    .update(body)
    .digest('hex');
}

/**
 * Depolama sınırı / tip ihlallerini bulur (uzunluk REHBERİ değil).
 * @returns {Array<{code:string, field:string, message:string}>}
 */
export function checkSeoShape(input) {
  const issues = [];
  const src = input && typeof input === 'object' ? input : {};

  for (const [field, max] of Object.entries(MAX_LENGTHS)) {
    const value = src[field];
    if (typeof value === 'string' && value.length > max) {
      issues.push({
        code: 'SEO_FIELD_TOO_LONG',
        field,
        message: `${field} alanı ${max} karakteri aşamaz (gelen: ${value.length}).`,
      });
    }
  }

  if (src.twitterCard != null && typeof src.twitterCard === 'string' && src.twitterCard.trim()) {
    if (!TWITTER_CARD_TYPES.includes(src.twitterCard.trim().toLowerCase())) {
      issues.push({
        code: 'SEO_TWITTER_CARD_INVALID',
        field: 'twitterCard',
        message: `Geçersiz kart türü. İzin verilenler: ${TWITTER_CARD_TYPES.join(', ')}.`,
      });
    }
  }

  for (const field of ['canonicalUrl', 'ogImageUrl']) {
    const value = src[field];
    if (typeof value === 'string' && value.trim()) {
      try {
        const url = new URL(value.trim());
        if (url.protocol !== 'http:' && url.protocol !== 'https:') {
          issues.push({ code: 'SEO_URL_SCHEME_INVALID', field, message: `${field} yalnız http/https olabilir.` });
        }
      } catch {
        issues.push({ code: 'SEO_URL_INVALID', field, message: `${field} geçerli bir adres değil.` });
      }
    }
  }

  if (src.schemaJson !== null && src.schemaJson !== undefined) {
    let parsed = src.schemaJson;
    if (typeof parsed === 'string') {
      try { parsed = JSON.parse(parsed); } catch {
        issues.push({ code: 'SEO_SCHEMA_NOT_JSON', field: 'schemaJson', message: 'Schema geçerli JSON değil.' });
        parsed = undefined;
      }
    }
    if (parsed !== undefined && parsed !== null) {
      if (typeof parsed !== 'object') {
        issues.push({ code: 'SEO_SCHEMA_NOT_OBJECT', field: 'schemaJson', message: 'Schema bir nesne ya da dizi olmalı.' });
      } else {
        const bytes = Buffer.byteLength(JSON.stringify(parsed));
        if (bytes > MAX_SCHEMA_BYTES) {
          issues.push({
            code: 'SEO_SCHEMA_TOO_LARGE',
            field: 'schemaJson',
            message: `Schema ${MAX_SCHEMA_BYTES} baytı aşamaz (gelen: ${bytes}).`,
          });
        }
      }
    }
  }

  return issues;
}

/**
 * Panel için karakter sayacı verisi. `state` üç değerden biri:
 *   'short' (rehberin altında) · 'ok' · 'long' (rehberin üstünde)
 * Hiçbiri onayı ENGELLEMEZ.
 */
export function lengthReport(seo) {
  const normalized = normalizeSeo(seo);
  const report = {};
  for (const [field, guide] of Object.entries(LENGTH_GUIDE)) {
    const value = normalized[field] || '';
    const length = [...value].length; // kod noktası: Türkçe karakterler 1 sayılsın
    let state = 'ok';
    if (length === 0) state = 'empty';
    else if (length < guide.min) state = 'short';
    else if (length > guide.max) state = 'long';
    report[field] = { length, min: guide.min, max: guide.max, state };
  }
  return report;
}

/** İki SEO nesnesi arasındaki alan bazlı fark (önce/sonra görünümü için). */
export function diffSeo(before, after) {
  const a = normalizeSeo(before);
  const b = normalizeSeo(after);
  const changes = [];
  for (const field of FIELD_ORDER) {
    const beforeValue = a[field] ?? null;
    const afterValue = b[field] ?? null;
    const same = field === 'schemaJson'
      ? JSON.stringify(beforeValue) === JSON.stringify(afterValue)
      : beforeValue === afterValue;
    if (!same) changes.push({ field, before: beforeValue, after: afterValue });
  }
  return changes;
}

export default {
  FIELD_ORDER,
  SEO_SHAPE_VERSION,
  TWITTER_CARD_TYPES,
  LENGTH_GUIDE,
  MAX_LENGTHS,
  MAX_SCHEMA_BYTES,
  deepSortValue,
  normalizeSeo,
  canonicalSeoJson,
  seoContentHash,
  checkSeoShape,
  lengthReport,
  diffSeo,
};
