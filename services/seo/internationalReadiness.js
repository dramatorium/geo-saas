/**
 * i18n / hreflang uluslararası hazırlık denetimi (F4).
 *
 * AI motorları içeriğin dilini/pazarını dil sinyallerinden anlar. TR-öncelikli ama
 * EN/AR pazarına açılan markalar için: `<html lang>`, hreflang alternates, og:locale.
 *
 * DÜRÜST: tek-pazar (yalnız TR) site için hreflang GEREKMEZ — eksikliği "hata" değildir;
 * yalnız çok-pazar hedefi varsa önerilir. SAF: ağsız, DB'siz → kolay test.
 */

import * as cheerio from 'cheerio';

/** @param {string} html @returns {{htmlLang,hreflangLangs,multiLocale,hasHtmlLang,hasHreflang,grade,recommendations,source}} */
export function analyzeInternationalReadiness(html) {
  const $ = cheerio.load(String(html || ''));
  const htmlLang = ($('html').attr('lang') || '').trim().toLowerCase();
  const hreflangLangs = [...new Set(
    $('link[rel="alternate"][hreflang]')
      .map((_, el) => String($(el).attr('hreflang') || '').toLowerCase().trim())
      .get()
      .filter(Boolean),
  )];
  const ogLocaleAlt = $('meta[property="og:locale:alternate"]').length;

  const hasHtmlLang = Boolean(htmlLang);
  const hasHreflang = hreflangLangs.length > 0;
  const multiLocale = hreflangLangs.length > 1 || ogLocaleAlt > 0;

  const recommendations = [];
  if (!hasHtmlLang) {
    recommendations.push('<html lang="tr"> ekleyin — AI içeriğin dilini/pazarını netleştirir (temel sinyal).');
  }
  if (!hasHreflang) {
    recommendations.push('Birden fazla dil/pazar (örn. EN/AR) hedefliyorsan dil-başına URL + hreflang alternates ekleyin; yalnız TR pazarındaysan GEREKMEZ.');
  } else if (!multiLocale) {
    recommendations.push('hreflang var ama tek dil; ikinci pazara açılırken alternatif dil sayfaları + hreflang ekle.');
  }

  const grade = !hasHtmlLang ? 'warning' : (multiLocale ? 'good' : 'info');
  return {
    htmlLang: htmlLang || null,
    hreflangLangs,
    multiLocale,
    hasHtmlLang,
    hasHreflang,
    grade,
    recommendations,
    source: 'i18n-readiness-2026',
  };
}

export default { analyzeInternationalReadiness };
