import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  assessJsonLdSchema,
  calculateGeoScore,
} from '../../services/geoScoringEngine.js';

function schemaHtml(nodes) {
  return `<script type="application/ld+json">${JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': nodes,
  })}</script>`;
}

const organization = {
  '@type': 'Organization',
  name: 'Örnek İşletme',
  url: 'https://example.com',
  logo: 'https://example.com/logo.png',
  sameAs: ['https://instagram.com/example'],
};

const website = {
  '@type': 'WebSite',
  name: 'Örnek İşletme',
  url: 'https://example.com',
  publisher: { '@id': 'https://example.com/#organization' },
};

const restaurant = {
  '@type': 'Restaurant',
  name: 'Örnek Restoran',
  url: 'https://example.com',
  address: { '@type': 'PostalAddress', addressLocality: 'Rize' },
  telephone: '+90 464 000 00 00',
  servesCuisine: 'Türk mutfağı',
  openingHoursSpecification: [{ '@type': 'OpeningHoursSpecification', dayOfWeek: 'Monday' }],
  aggregateRating: { '@type': 'AggregateRating', ratingValue: 4.8, reviewCount: 120 },
};

test('restaurant schema is rewarded as the expected sector entity, not as software', () => {
  const html = schemaHtml([organization, website, restaurant]);
  const restaurantAssessment = assessJsonLdSchema(html, 'Restaurant');
  const softwareAssessment = assessJsonLdSchema(html, 'SoftwareApplication');

  assert.equal(restaurantAssessment.expectedType, 'Restaurant');
  assert.equal(restaurantAssessment.matchedType, 'Restaurant');
  assert.equal(restaurantAssessment.matchQuality, 1);
  assert.ok(restaurantAssessment.score > softwareAssessment.score + 30);
});

test('generic LocalBusiness receives partial credit, while exact Restaurant scores higher', () => {
  const localBusiness = {
    ...restaurant,
    '@type': 'LocalBusiness',
  };
  const generic = assessJsonLdSchema(schemaHtml([organization, website, localBusiness]), 'Restaurant');
  const exact = assessJsonLdSchema(schemaHtml([organization, website, restaurant]), 'Restaurant');

  assert.equal(generic.matchedType, 'LocalBusiness');
  assert.equal(generic.matchQuality, 0.8);
  assert.ok(exact.score > generic.score);
});

test('Service is accepted as a meaningful ProfessionalService alternative', () => {
  const service = {
    '@type': 'Service',
    name: 'SEO + AI SEO Paketi Pro',
    url: 'https://example.com/danismanlik',
    provider: { '@id': 'https://example.com/#organization' },
    areaServed: 'Türkiye',
    serviceType: 'Yönetim danışmanlığı',
  };
  const assessment = assessJsonLdSchema(schemaHtml([organization, website, service]), 'ProfessionalService');

  assert.equal(assessment.matchedType, 'Service');
  assert.equal(assessment.matchQuality, 0.8);
  assert.ok(assessment.score >= 70);
});

test('public audit can auto-detect a vertical entity from live JSON-LD', () => {
  const report = calculateGeoScore('https://example.com', schemaHtml([organization, website, restaurant]));

  assert.equal(report.schemaAssessment.expectedSource, 'detected');
  assert.equal(report.schemaAssessment.expectedType, 'Restaurant');
  assert.equal(report.schemaAssessment.matchedType, 'Restaurant');
  assert.equal(report.kpis.jsonLdSchemaDepth, report.schemaAssessment.score);
});

test('LocalBusiness profile recognizes a more specific local business subtype', () => {
  const assessment = assessJsonLdSchema(schemaHtml([organization, website, restaurant]), 'LocalBusiness');

  assert.equal(assessment.matchedType, 'Restaurant');
  assert.equal(assessment.matchQuality, 0.9);
  assert.ok(assessment.score >= 70);
});

test('schema.org family subtypes are recognized as their sector profile', () => {
  const housePainter = {
    '@type': 'HousePainter',
    name: 'Lagant Yapı',
    url: 'https://example.com',
    address: { '@type': 'PostalAddress', addressLocality: 'Rize' },
    telephone: '+90 464 000 00 00',
    areaServed: 'Rize',
  };
  const html = schemaHtml([
    organization,
    website,
    housePainter,
    { '@type': 'Service', name: 'Boya ve dekorasyon hizmeti' },
  ]);
  const provided = assessJsonLdSchema(html, 'ProfessionalService');
  const detected = assessJsonLdSchema(html);

  assert.equal(provided.matchedType, 'HousePainter');
  assert.equal(provided.matchQuality, 0.9);
  assert.equal(detected.expectedType, 'ProfessionalService');
  assert.equal(detected.expectedSource, 'detected');
  assert.equal(detected.matchedType, 'HousePainter');

  const localBusiness = assessJsonLdSchema(html, 'LocalBusiness');
  assert.equal(localBusiness.matchedType, 'HousePainter');
  assert.equal(localBusiness.matchQuality, 0.9);
});
