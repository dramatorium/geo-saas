import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { filterAvoidedStrategyKeywords, resolveTargetQueries } from '../../services/queue/processors/assetGenerationProcessor.js';
import { cacheConnection, connection } from '../../services/queue/connection.js';

after(() => {
  connection.disconnect();
  cacheConnection.disconnect();
});

test('asset worker etkisiz strateji terimlerini AI ve fallback varyasyonlarından eler', () => {
  const filtered = filterAvoidedStrategyKeywords(
    ['Aynı Gün Çiçek', 'yeni kelime', 'yeni kelime'],
    { boostPolicy: { avoidedKeywords: ['aynı gün çiçek'] } },
  );
  assert.deepEqual(filtered, ['yeni kelime']);
});

test('resolveTargetQueries: açık hedef sorgular korunur (AUTO_REBOOST/strateji alt-kümesi)', () => {
  const explicit = ['rize boyacı', 'rize duvar kağıdı'];
  assert.deepEqual(resolveTargetQueries(explicit, ['takip-1', 'takip-2']), explicit);
});

test('resolveTargetQueries: hedef sorgu boşsa tenant takip sorgularına düşer (onboarding ölçülebilir kalır)', () => {
  const tracked = ['takip-1', 'takip-2'];
  assert.deepEqual(resolveTargetQueries([], tracked), tracked);
  assert.deepEqual(resolveTargetQueries(undefined, tracked), tracked);
});

test('resolveTargetQueries: ikisi de boşsa güvenli biçimde [] döner', () => {
  assert.deepEqual(resolveTargetQueries(undefined, undefined), []);
  assert.deepEqual(resolveTargetQueries([], null), []);
});
