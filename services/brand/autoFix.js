/**
 * SINIRLI otomatik düzeltme.
 *
 * ⚠️⚠️ İKİ FARKLI DÜZELTME TÜRÜ VAR VE KARIŞTIRILMAMALI:
 *
 *   1) DETERMİNİSTİK düzeltme (bu dosyanın işi): anlamı DEĞİŞTİRMEDEN yapılan,
 *      sonucu önceden bilinen dönüşümler. Güvensiz işaretlemenin temizlenmesi,
 *      profille EŞLEŞEN düz bir telefonun yer tutucuya çevrilmesi gibi. Bunlar
 *      sınırsız kez koşabilir çünkü sabit noktaya yakınsarlar.
 *
 *   2) AI"a yeniden yazdırma: sonucu bilinmeyen, her turda para ve kota harcayan
 *      bir işlem. ÜST SINIRI VAR (MAX_AI_FIX_ROUNDS) ve sınır aşılınca içerik
 *      İNSANA düşer.
 *
 * ⚠️⚠️ NEDEN SINIR ŞART: "doğrula → başarısız → yeniden yaz → doğrula" döngüsü
 *    doğal bir duruş noktası İÇERMİYOR. Model aynı hatayı ısrarla üretebilir
 *    (kapalı dünyada olmayan bir bilgiyi soruyorsak üretmeye devam eder) ve
 *    döngü kotayı tüketene kadar döner. Sınır bir optimizasyon değil, koruma.
 *
 * ⚠️ OTOMATİK DÜZELTME ASLA "İÇERİĞİ UYDURMA"YI ÇÖZMEZ. Profilde telefon yoksa
 *    hiçbir düzeltme turu telefonu doğru yapamaz; doğru davranış kullanıcıdan
 *    bilgi istemektir. Bu yüzden düzeltilebilir kod listesi DAR tutuldu.
 */

import { sanitizeHtml } from './htmlSanitizer.js';
import { extractEmails, extractPhones, normalizeEmail, normalizePhone } from './factExtractors.js';
import { isLocked } from './placeholders.js';

/** AI"a yeniden yazdırma turlarının üst sınırı. */
export const MAX_AI_FIX_ROUNDS = 2;

/**
 * Deterministik olarak düzeltilebilen bulgu kodları.
 *
 * ⚠️ Liste bilerek DAR. Buraya bir kod eklemek "bu bulgu insan kararı
 *    gerektirmeden, anlam kaymadan düzeltilebilir" iddiasıdır. Örneğin
 *    BRAND_PRICE_MISMATCH BURADA DEĞİL: yanlış fiyatı "düzeltmek" hangi fiyatın
 *    doğru olduğuna karar vermek demektir ve bu bir insan kararıdır.
 */
export const AUTO_FIXABLE = Object.freeze([
  'HTML_UNSAFE_CONTENT',
  'BRAND_LOCKED_FIELD_LITERAL',
]);

/**
 * Anlam korumalı, deterministik düzeltmeleri uygular.
 *
 * @returns {{ changed:boolean, seo:object, bodyHtml:string|null, applied:Array<{code:string,detail:string}> }}
 */
export function applyDeterministicFixes({ profile = null, seo = {}, bodyHtml = null, issues = [] } = {}) {
  const applied = [];
  let nextSeo = { ...seo };
  let nextBody = bodyHtml;
  let changed = false;

  const codes = new Set((Array.isArray(issues) ? issues : []).map((i) => i.code));

  // 1) Güvensiz işaretleme: temizlenmiş hali zaten üretiliyor, onu benimse.
  if (codes.has('HTML_UNSAFE_CONTENT') && typeof nextBody === 'string' && nextBody.trim()) {
    const { html } = sanitizeHtml(nextBody);
    if (html !== nextBody) {
      nextBody = html;
      changed = true;
      applied.push({ code: 'HTML_UNSAFE_CONTENT', detail: 'Güvensiz işaretleme temizlendi.' });
    }
  }

  // 2) Kilitli alanın DÜZ değeri, profildekiyle AYNIYSA yer tutucuya çevrilir.
  //    ⚠️ Yalnız EŞLEŞİYORSA. Farklı bir numarayı yer tutucuya çevirmek, yanlış
  //    bilgiyi doğruya dönüştürüp ihlali GİZLEMEK olurdu; o durumda bulgu
  //    olduğu gibi kalır ve insana düşer.
  if (codes.has('BRAND_LOCKED_FIELD_LITERAL') && profile) {
    const swaps = [];
    if (isLocked(profile, 'phone')) {
      const target = normalizePhone(profile.phone);
      if (target) swaps.push({ token: '[TELEFON]', extract: extractPhones, normalize: normalizePhone, target });
    }
    if (isLocked(profile, 'email')) {
      const target = normalizeEmail(profile.email);
      if (target) swaps.push({ token: '[EPOSTA]', extract: extractEmails, normalize: normalizeEmail, target });
    }

    for (const swap of swaps) {
      for (const field of ['title', 'metaDescription', 'ogTitle', 'ogDescription']) {
        const value = nextSeo[field];
        if (typeof value !== 'string' || !value) continue;
        const replaced = replaceMatching(value, swap);
        if (replaced !== value) {
          nextSeo[field] = replaced;
          changed = true;
          applied.push({ code: 'BRAND_LOCKED_FIELD_LITERAL', detail: `${field} → ${swap.token}` });
        }
      }
      if (typeof nextBody === 'string' && nextBody) {
        const replaced = replaceMatching(nextBody, swap);
        if (replaced !== nextBody) {
          nextBody = replaced;
          changed = true;
          applied.push({ code: 'BRAND_LOCKED_FIELD_LITERAL', detail: `bodyHtml → ${swap.token}` });
        }
      }
    }
  }

  return { changed, seo: nextSeo, bodyHtml: nextBody, applied };
}

/** Profille EŞLEŞEN değerleri yer tutucuya çevirir; eşleşmeyene DOKUNMAZ. */
function replaceMatching(text, { token, extract, normalize, target }) {
  let output = text;
  for (const hit of extract(text)) {
    if (normalize(hit.raw) !== target) continue; // farklı değer: ihlal gizlenmesin
    output = output.split(hit.raw).join(token);
  }
  return output;
}

/**
 * AI"a bir düzeltme turu daha istenebilir mi?
 *
 * @param {object} revision  ContentRevision satırı (autoFixRounds okunur)
 * @param {object} validation validateDraft sonucu
 */
export function canRequestAiFix(revision, validation) {
  const rounds = Number.isInteger(revision?.autoFixRounds) ? revision.autoFixRounds : 0;
  if (rounds >= MAX_AI_FIX_ROUNDS) {
    return {
      allowed: false,
      reason: `Otomatik düzeltme sınırına ulaşıldı (${MAX_AI_FIX_ROUNDS} tur). İçerik incelemeye alındı.`,
    };
  }
  if (!validation || validation.passed) {
    return { allowed: false, reason: 'Doğrulama geçti; düzeltmeye gerek yok.' };
  }

  // Yalnız MODELİN düzeltebileceği bulgular için tur harcanır.
  // ⚠️ Kapalı dünya eksikliği (profilde bilgi YOK) modele sorulacak bir şey
  //    değildir: kaç tur dönersek dönelim model o bilgiyi bilmiyor. Bu tür
  //    bulgularda doğru davranış kullanıcıdan bilgi istemektir.
  const insanaAit = new Set([
    'BRAND_PLACEHOLDER_UNRESOLVED',
    'BRAND_PHONE_UNSUPPORTED',
    'BRAND_EMAIL_UNSUPPORTED',
    'BRAND_PRICE_UNSUPPORTED',
    'BRAND_FOUNDING_YEAR_UNSUPPORTED',
    'BRAND_GUARANTEE_UNSUPPORTED',
  ]);
  const blocking = validation.issues.filter((i) => i.severity === 'error');
  if (blocking.length && blocking.every((i) => insanaAit.has(i.code))) {
    return {
      allowed: false,
      reason: 'Eksik olan bilgi Marka Profili"nde yok. Yeniden yazmak çözmez; profili tamamlayın.',
      needsProfileInput: true,
    };
  }

  return { allowed: true, reason: null, roundsLeft: MAX_AI_FIX_ROUNDS - rounds };
}

export default {
  MAX_AI_FIX_ROUNDS,
  AUTO_FIXABLE,
  applyDeterministicFixes,
  canRequestAiFix,
};
