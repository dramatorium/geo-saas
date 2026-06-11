import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { filterAvoidedStrategyKeywords } from '../../services/queue/processors/assetGenerationProcessor.js';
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
