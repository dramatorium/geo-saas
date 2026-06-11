import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boostReadyTargetPages } from '../../services/analytics/aiStrategist.js';

test('AI stratejisti yalnız başarısız sorgunun Boost-uygun indexli rotasını kullanır', () => {
  const routes = boostReadyTargetPages([
    {
      query: 'rize çiçekçi',
      targetPage: 'https://example.com/cicek',
      boostEligible: true,
      recommendedAction: 'boost',
    },
    {
      query: 'rize kurumsal çiçek',
      targetPage: 'https://example.com/index-disi',
      boostEligible: false,
      recommendedAction: 'fix_index',
    },
    {
      query: 'başarılı sorgu',
      targetPage: 'https://example.com/basarili',
      boostEligible: true,
    },
  ], ['rize çiçekçi', 'rize kurumsal çiçek']);

  assert.deepEqual(routes.map((route) => route.targetPage), ['https://example.com/cicek']);
});
