/**
 * AI-shopping / commerce readiness audit (E2).
 *
 * 2026: AI alışveriş ajanları (ChatGPT Shopping, Google AI Mode, Perplexity) ürünleri
 * MAKİNE-OKUNUR veriden önerir; zero-click ticaret yükseliyor (AI trafiği klasikten
 * ~%42 iyi dönüşür). Bu modül bir sayfanın AI-shopping hazırlığını ÖLÇER: Product/Offer/
 * fiyat/stok/AggregateRating şeması var mı → skor + öneri.
 *
 * DÜRÜST: şema BASMAZ (WooCommerce/Yoast zaten basar → duplicate-şema riski/cezası).
 * Yalnız DENETLER + önerir. Ticaret sayfası değilse applicable:false (hizmet sitesi atlar).
 * SAF: ağsız, DB'siz → kolay test.
 */

import * as cheerio from 'cheerio';

const WEIGHTS = { productSchema: 0.35, offerWithPrice: 0.25, availability: 0.15, aggregateRating: 0.15, identifier: 0.10 };

/** @param {string} html @returns {{applicable, score?, grade?, signals?, recommendations?, source}} */
export function analyzeCommerceReadiness(html) {
  const raw = String(html || '');
  const $ = cheerio.load(raw);
  const lower = raw.toLowerCase();

  // Ticaret bağlamı: WooCommerce/sepet/fiyat işaretleri veya Product şeması.
  const wooMarker = /woocommerce|add[-_]to[-_]cart|wc-block|product_cat|wp-content\/plugins\/woocommerce/i.test(raw)
    || $('.woocommerce, .add_to_cart_button, .product').length > 0;
  const cartText = /sepete ekle|satın al|add to cart|buy now/i.test(lower);
  const priceVisible = /(?:₺|tl|usd|eur|\$|€)\s?\d|[\d.,]{2,}\s?(?:₺|tl)\b/i.test(lower);
  const productSchema = /"@type"\s*:\s*"product"/i.test(raw);

  const applicable = wooMarker || productSchema || (priceVisible && cartText);
  if (!applicable) return { applicable: false, source: 'commerce-readiness-2026' };

  const signals = {
    productSchema,
    offerWithPrice: /"@type"\s*:\s*"offer"/i.test(raw) && /"price"\s*:/i.test(raw),
    availability: /"availability"\s*:|instock|outofstock|stokta|tükendi/i.test(raw),
    aggregateRating: /"aggregaterating"|"@type"\s*:\s*"aggregaterating"/i.test(raw),
    identifier: /"sku"\s*:|"gtin|"mpn"\s*:/i.test(raw),
    priceVisible,
  };

  const recommendations = [];
  if (!signals.productSchema) {
    recommendations.push('Ürün sayfalarına Product şeması ekleyin (WooCommerce/Yoast/Rank Math) — AI alışveriş ajanları makine-okunur ürün verisini önerir (zero-click ticaret).');
  }
  if (!signals.offerWithPrice) {
    recommendations.push('Offer + price/priceCurrency ekleyin — AI fiyatı okuyup karşılaştırmaya katar.');
  }
  if (!signals.availability) {
    recommendations.push('availability (InStock/OutOfStock) ekleyin — AI stok durumunu yanıta yansıtır.');
  }
  if (!signals.aggregateRating) {
    recommendations.push('AggregateRating (GERÇEK puan/yorum sayısı) ekleyin — AI önerilerinde sosyal sinyal (uydurma puan yok).');
  }
  if (!signals.identifier) {
    recommendations.push('GTIN/SKU/MPN ekleyin — ürün eşleştirme + alışveriş yüzeylerinde görünürlük.');
  }

  const score = Math.round(Object.entries(WEIGHTS).reduce((s, [k, w]) => s + (signals[k] ? w : 0), 0) * 100);
  return {
    applicable: true,
    score,
    grade: score >= 60 ? 'good' : score >= 30 ? 'warning' : 'critical',
    signals,
    recommendations,
    source: 'commerce-readiness-2026',
  };
}

export default { analyzeCommerceReadiness };
