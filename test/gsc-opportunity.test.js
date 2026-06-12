/**
 * CTR-açığı fırsat radarı (#6) — saf skorlama + coaching entegrasyonu.
 *
 * services/gsc/opportunity.js (saf) + services/insights/coaching.js "Google fırsatı"
 * aksiyonu/payload. GSC bağlı değilse tamamen sessiz (aksiyon/blok yok).
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCtrOpportunities, expectedCtrForPosition } from '../services/gsc/opportunity.js';
import { buildCitationCoaching } from '../services/insights/coaching.js';

const sp = (queries) => ({ queries });

test('expectedCtrForPosition: kademeli eğri, sınır ve geçersiz girdi', () => {
  assert.ok(expectedCtrForPosition(1) > expectedCtrForPosition(5));
  assert.ok(expectedCtrForPosition(5) > expectedCtrForPosition(15));
  assert.equal(expectedCtrForPosition(0), 0);
  assert.equal(expectedCtrForPosition('x'), 0);
  // tablo dışı (16+) → taban değere düşer, negatif/NaN üretmez
  assert.ok(expectedCtrForPosition(40) >= 0);
});

test('hızlı kazanımı skorlar: pozisyon ~5-15 + yüksek gösterim + beklenenin altında CTR', () => {
  const { opportunities, summary } = buildCtrOpportunities(sp([
    // pozisyon 7, 1000 gösterim, %0.5 CTR (beklenen ~%3.5 çok altında) → güçlü fırsat
    { query: 'rize çiçekçi', clicks: 5, impressions: 1000, ctr: 0.005, position: 7 },
    // pozisyon 9, 300 gösterim, %1 CTR (beklenen ~%2.6 altında) → orta fırsat
    { query: 'rize çiçek siparişi', clicks: 3, impressions: 300, ctr: 0.01, position: 9 },
  ]));
  assert.equal(opportunities.length, 2);
  assert.equal(opportunities[0].query, 'rize çiçekçi'); // en yüksek potansiyel → ilk
  assert.ok(opportunities[0].potentialClicks > opportunities[1].potentialClicks);
  assert.ok(opportunities[0].ctrGap > 0);
  assert.equal(summary.count, 2);
  assert.ok(summary.totalPotentialClicks > 0);
});

test('sweet-spot dışı pozisyonları eler (1-4 zaten iyi, 16+ önce sıralama gerek)', () => {
  const { opportunities } = buildCtrOpportunities(sp([
    { query: 'zirve', clicks: 50, impressions: 1000, ctr: 0.05, position: 2 }, // <5 → elenir
    { query: 'dip', clicks: 1, impressions: 1000, ctr: 0.001, position: 22 }, // >15 → elenir
  ]));
  assert.equal(opportunities.length, 0);
});

test('düşük gösterimi eler (anlamlı hacim yoksa fırsat değil)', () => {
  const { opportunities } = buildCtrOpportunities(sp([
    { query: 'az gösterim', clicks: 0, impressions: 5, ctr: 0, position: 8 },
  ]));
  assert.equal(opportunities.length, 0);
});

test('CTR zaten beklenenin üstündeyse fırsat saymaz (gap ≤ 0)', () => {
  const { opportunities } = buildCtrOpportunities(sp([
    // pozisyon 8 beklenen ~%3; gerçek %10 → zaten iyi, fırsat değil
    { query: 'iyi tıklanan', clicks: 100, impressions: 1000, ctr: 0.10, position: 8 },
  ]));
  assert.equal(opportunities.length, 0);
});

test('GSC verisi yoksa boş + sessiz (null/undefined/boş)', () => {
  for (const input of [null, undefined, {}, { queries: [] }, { queries: null }]) {
    const res = buildCtrOpportunities(input);
    assert.equal(res.opportunities.length, 0);
    assert.equal(res.summary.count, 0);
    assert.equal(res.summary.totalPotentialClicks, 0);
  }
});

test('coaching: gscSearchPerformance verilince "Google fırsatı" aksiyonu + payload üretir', () => {
  const coaching = buildCitationCoaching({
    tenant: { url: 'https://example.com', businessType: 'florist', trackedQueries: [] },
    metric: null,
    gscSearchPerformance: sp([
      { query: 'rize çiçekçi', clicks: 5, impressions: 1000, ctr: 0.005, position: 7 },
    ]),
  });
  assert.ok(coaching.googleOpportunity.opportunities.length >= 1);
  const action = coaching.actions.find((a) => /Google fırsatı/.test(a.title));
  assert.ok(action, 'Google fırsatı aksiyonu bulunmalı');
  assert.equal(action.priority, 'high');
  assert.ok(action.targetQueries.includes('rize çiçekçi'));
});

test('coaching: GSC bağlı değilse tamamen sessiz (aksiyon yok, payload boş)', () => {
  const coaching = buildCitationCoaching({
    tenant: { url: 'https://example.com', businessType: 'florist', trackedQueries: [] },
    metric: null,
    gscSearchPerformance: null,
  });
  assert.equal(coaching.googleOpportunity.opportunities.length, 0);
  assert.equal(coaching.actions.some((a) => /Google fırsatı/.test(a.title)), false);
});
