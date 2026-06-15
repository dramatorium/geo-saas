import { test } from 'node:test';
import assert from 'node:assert/strict';
import { requiredRunsForLift, minDetectableLift, assessPower } from '../../services/citation/power.js';

test('requiredRunsForLift: büyük fark az koşu, küçük fark çok koşu; lift 0 → Infinity', () => {
  const big = requiredRunsForLift(0.3, 0.4);   // +40 puan
  const small = requiredRunsForLift(0.3, 0.05); // +5 puan
  assert.ok(big > 0 && small > big);            // küçük fark daha çok koşu ister
  assert.equal(requiredRunsForLift(0.3, 0), Infinity);
});

test('minDetectableLift: n arttıkça MDE düşer; n=0 → null', () => {
  const mdeSmall = minDetectableLift(0.3, 12);
  const mdeBig = minDetectableLift(0.3, 200);
  assert.ok(mdeBig < mdeSmall);                 // daha çok koşu → daha küçük saptanabilir fark
  assert.equal(minDetectableLift(0.3, 0), null);
});

test('assessPower: özet alanları + yeterlilik', () => {
  const low = assessPower(30, 12, 15);          // n=12 küçük
  assert.equal(low.currentN, 12);
  assert.equal(low.baseRatePct, 30);
  assert.equal(low.targetLiftPct, 15);
  assert.ok(low.requiredN > 12);
  assert.equal(low.sufficient, false);
  assert.ok(low.mdePct > 15);                   // 12 koşuda 15 puanı saptayamaz → MDE>15

  const high = assessPower(30, 500, 15);
  assert.equal(high.sufficient, true);          // 500 koşu yeterli
});

test('assessPower: n=0 → mde null, sufficient false', () => {
  const r = assessPower(30, 0, 15);
  assert.equal(r.mdePct, null);
  assert.equal(r.sufficient, false);
});
