import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSourceGapAnalysis,
  normalizeSource,
  sanitizeSources,
} from '../../services/citation/sourceGap.js';
import { buildCitationCoaching } from '../../services/insights/coaching.js';

const tenant = {
  name: 'Acme',
  url: 'https://acme.com',
  businessType: 'ProfessionalService',
  assets: [{ assetType: 'JSON_LD' }, { assetType: 'LLMS_TXT' }],
  faqItems: [{}, {}, {}, {}, {}, {}],
  sameAsLinks: ['a', 'b', 'c'],
  googleRating: 4.8,
};
const competitors = [{ name: 'Beta', url: 'https://beta.com', baselineScore: 70 }];
const metric = {
  selfMentions: {
    runs: [
      {
        engine: 'ai_overview',
        engineLabel: 'Google AI Overviews',
        query: 'en iyi danışmanlık şirketi',
        visible: false,
        mentioned: false,
        cited: false,
        sources: [
          { uri: 'https://beta.com/hizmet?utm_source=google', title: 'Beta' },
          { uri: 'https://sektordizini.com/danismanlik#liste', title: 'Danışmanlık şirketleri' },
        ],
      },
      {
        engine: 'ai_overview',
        engineLabel: 'Google AI Overviews',
        query: 'en iyi danışmanlık şirketi',
        visible: false,
        sources: [{ uri: 'https://sektordizini.com/danismanlik', title: 'Danışmanlık şirketleri' }],
      },
      {
        engine: 'openai',
        engineLabel: 'ChatGPT',
        query: 'danışmanlık öner',
        visible: true,
        cited: true,
        sources: [{ uri: 'https://acme.com/hizmet', title: 'Acme' }],
      },
    ],
  },
};

test('normalizeSource takip parametreleri, hash ve geçersiz protokolleri temizler', () => {
  assert.deepEqual(normalizeSource({
    uri: 'https://Example.com/path?utm_source=x&id=7#frag',
    title: '  Başlık   ',
  }), {
    uri: 'https://example.com/path?id=7',
    title: 'Başlık',
    domain: 'example.com',
  });
  assert.equal(normalizeSource({ uri: 'javascript:alert(1)' }), null);
  assert.equal(sanitizeSources([{ uri: 'https://x.com' }, { uri: 'https://x.com/' }]).length, 1);
});

test('kaynak boşluğu rakip ve bağımsız otoriteyi sorgu bazında ayırır', () => {
  const analysis = buildSourceGapAnalysis({ metric, tenant, competitors });

  assert.equal(analysis.gaps.length, 1);
  assert.match(analysis.gaps[0].message, /Google AI Overviews/);
  assert.match(analysis.gaps[0].message, /Beta/);
  assert.match(analysis.gaps[0].message, /sektordizini\.com/);
  assert.equal(analysis.sourceDomains.find((item) => item.domain === 'beta.com').type, 'competitor');
  assert.equal(analysis.opportunities[0].domain, 'sektordizini.com');
  assert.equal(analysis.summary.gapRuns, 1);
});

test('koçluk kaynak boşluğunu somut otorite aksiyonuna çevirir', () => {
  const coaching = buildCitationCoaching({
    tenant,
    metric,
    competitors,
    clientScore: 0,
    avgCompetitorScore: 70,
    clientGap: -70,
  });

  assert.equal(coaching.sourceGap.gaps.length, 1);
  assert.equal(coaching.diagnosis.reasons.some((reason) => reason.code === 'source_gap'), true);
  assert.equal(coaching.actions.some((action) => /otorite ve dizin kaynaklarında/.test(action.title)), true);
});
