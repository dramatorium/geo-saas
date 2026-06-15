import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeCommerceReadiness } from '../../services/seo/commerceReadiness.js';

test('analyzeCommerceReadiness: ticaret sayfası değil → applicable:false', () => {
  const r = analyzeCommerceReadiness('<html><body><h1>Hizmetlerimiz</h1><p>danışmanlık</p></body></html>');
  assert.equal(r.applicable, false);
});

test('analyzeCommerceReadiness: WooCommerce + eksik şema → applicable + öneriler', () => {
  const html = '<html><body class="woocommerce"><a class="add_to_cart_button">Sepete ekle</a><span>250 TL</span></body></html>';
  const r = analyzeCommerceReadiness(html);
  assert.equal(r.applicable, true);
  assert.equal(r.signals.productSchema, false);
  assert.ok(r.recommendations.some((x) => /Product şeması/.test(x)));
  assert.ok(r.score < 60);
});

test('analyzeCommerceReadiness: tam şema → yüksek skor', () => {
  const html = `<html><body class="woocommerce">
    <script type="application/ld+json">{"@type":"Product","name":"X","sku":"AB1",
      "offers":{"@type":"Offer","price":"250","priceCurrency":"TRY","availability":"https://schema.org/InStock"},
      "aggregateRating":{"@type":"AggregateRating","ratingValue":"4.6","reviewCount":"40"}}</script>
    <button>Sepete ekle</button>
  </body></html>`;
  const r = analyzeCommerceReadiness(html);
  assert.equal(r.applicable, true);
  assert.equal(r.signals.productSchema, true);
  assert.equal(r.signals.offerWithPrice, true);
  assert.equal(r.signals.availability, true);
  assert.equal(r.signals.aggregateRating, true);
  assert.equal(r.signals.identifier, true);
  assert.equal(r.grade, 'good');
  assert.ok(r.score >= 60);
});
