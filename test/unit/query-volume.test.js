import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildVolumeIndex, estimateVolume, rankQueriesByRoi } from '../../services/insights/queryVolume.js';

const sp = {
  queries: [
    { query: 'En İyi Çiçekçi', impressions: 1200, clicks: 30, ctr: 0.025, position: 8 },
    { query: 'online çiçek siparişi', impressions: 400, position: 12 },
    { query: 'online çiçek siparişi', impressions: 650 }, // dup → max alınır
    { query: '', impressions: 999 }, // boş → atılır
    { query: 'bozuk', impressions: -5 }, // negatif → atılır
  ],
};

test('buildVolumeIndex: query→impressions, dup max, geçersiz atılır', () => {
  const idx = buildVolumeIndex(sp);
  assert.equal(idx.size, 2);
  assert.equal(idx.get('en iyi çiçekçi'), 1200);
  assert.equal(idx.get('online çiçek siparişi'), 650); // max(400,650)
});

test('estimateVolume: normalize eşleşme (büyük/küçük + boşluk); yoksa null', () => {
  const idx = buildVolumeIndex(sp);
  assert.equal(estimateVolume('  en iyi   çiçekçi ', idx), 1200);
  assert.equal(estimateVolume('bilinmeyen sorgu', idx), null);
  assert.equal(estimateVolume('x', new Map()), null); // boş index
});

test('rankQueriesByRoi: ROI = hacim × boşluk; en yüksek önce', () => {
  const idx = buildVolumeIndex(sp);
  const ranked = rankQueriesByRoi([
    { query: 'en iyi çiçekçi', visibilityRate: 0.0 },        // 1200 × 1.0 = 1200
    { query: 'online çiçek siparişi', visibilityRate: 0.5 }, // 650 × 0.5 = 325
  ], idx);
  assert.equal(ranked[0].query, 'en iyi çiçekçi');
  assert.equal(ranked[0].estVolume, 1200);
  assert.equal(ranked[0].roiScore, 1200);
  assert.equal(ranked[0].volumeSource, 'gsc');
  assert.equal(ranked[1].roiScore, 325);
});

test('rankQueriesByRoi: hacim yoksa roiScore 0 + volumeSource none, en sonda', () => {
  const idx = buildVolumeIndex(sp);
  const ranked = rankQueriesByRoi([
    { query: 'bilinmeyen', visibilityRate: 0.0 },
    { query: 'en iyi çiçekçi', visibilityRate: 0.2 }, // 1200 × 0.8 = 960
  ], idx);
  assert.equal(ranked[0].query, 'en iyi çiçekçi');
  assert.equal(ranked[1].query, 'bilinmeyen');
  assert.equal(ranked[1].estVolume, null);
  assert.equal(ranked[1].roiScore, 0);
  assert.equal(ranked[1].volumeSource, 'none');
});
