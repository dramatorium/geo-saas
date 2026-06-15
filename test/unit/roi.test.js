import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeAiRoi } from '../../services/attribution/roi.js';

const conversions = {
  byType: [{ type: 'form', count: 4 }, { type: 'call', count: 2 }, { type: 'purchase', count: 1 }],
  totalValue: 1000, // gerçek sipariş değeri
};

test('computeAiRoi: varsayım birim × parasal-olmayan + gerçek sipariş = tahmini değer', () => {
  const r = computeAiRoi(conversions, { windowDays: 30 });
  // form 4×500 + call 2×500 = 3000 (varsayım) + 1000 (gerçek) = 4000
  assert.equal(r.assumedValue, 3000);
  assert.equal(r.realPurchaseValue, 1000);
  assert.equal(r.estimatedValue, 4000);
  assert.equal(r.monthlyProjection, 4000); // 30 gün penceresi
  assert.equal(r.hasData, true);
  // satın alma türü varsayım uygulamaz (unitValue 0)
  assert.equal(r.lines.find((l) => l.type === 'purchase').unitValue, 0);
});

test('computeAiRoi: kısa pencere → aylık projeksiyon ölçeklenir', () => {
  const r = computeAiRoi(conversions, { windowDays: 15 });
  assert.equal(r.estimatedValue, 4000);
  assert.equal(r.monthlyProjection, 8000); // 4000/15*30
});

test('computeAiRoi: valuePerType override edilir', () => {
  const r = computeAiRoi(conversions, { valuePerType: { form: 1000 }, windowDays: 30 });
  // form 4×1000 + call 2×500 = 5000 + 1000 = 6000
  assert.equal(r.estimatedValue, 6000);
});

test('computeAiRoi: veri yoksa hasData false, 0', () => {
  const r = computeAiRoi({ byType: [], totalValue: 0 });
  assert.equal(r.hasData, false);
  assert.equal(r.estimatedValue, 0);
  assert.equal(r.monthlyProjection, 0);
});
