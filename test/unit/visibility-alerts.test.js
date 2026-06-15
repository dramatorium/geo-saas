import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectVisibilityDrop, topCompetitorOvertake, buildVisibilityAlerts } from '../../services/citation/visibilityAlerts.js';

test('detectVisibilityDrop: eşik üstü düşüş yakalanır, küçük değişim değil', () => {
  assert.equal(detectVisibilityDrop(40, 60).dropped, true);   // -20
  assert.equal(detectVisibilityDrop(55, 60).dropped, false);  // -5 (eşik 10)
  assert.equal(detectVisibilityDrop(70, 60).dropped, false);  // artış
  assert.equal(detectVisibilityDrop(40, 60).deltaPct, -20);
});

test('topCompetitorOvertake: görünürlüğü aşan baskın rakip', () => {
  // total 10, tenant görünürlük 0.3; Globex 5/10=0.5 > 0.3, count>=2
  const c = topCompetitorOvertake({ Globex: 5, Initech: 1 }, 10, 0.3);
  assert.equal(c.name, 'Globex');
  // hiçbir rakip aşmıyorsa null
  assert.equal(topCompetitorOvertake({ Globex: 2 }, 10, 0.9), null);
});

test('buildVisibilityAlerts: düşüş + rakip-geçiş + halüsinasyon üretir', () => {
  const alerts = buildVisibilityAlerts({
    latest: { score: 35, visibilityRate: 0.35, totalRuns: 12, competitorMentions: { Globex: 6 } },
    previous: { score: 60 },
    factuality: { flaggedRuns: 2 },
  });
  const types = alerts.map((a) => a.type);
  assert.ok(types.includes('visibility_drop'));
  assert.ok(types.includes('competitor_overtake'));
  assert.ok(types.includes('hallucination'));
  assert.equal(alerts.find((a) => a.type === 'visibility_drop').severity, 'CRITICAL'); // -25 >= 20
});

test('buildVisibilityAlerts: düşük örneklemde düşüş/geçiş alarmı yok (gürültü)', () => {
  const alerts = buildVisibilityAlerts({
    latest: { score: 10, visibilityRate: 0.1, totalRuns: 3, competitorMentions: { Globex: 3 } },
    previous: { score: 60 },
    factuality: { flaggedRuns: 0 },
  });
  assert.equal(alerts.length, 0); // minRuns=8 altı → sessiz
});

test('buildVisibilityAlerts: önceki metrik yoksa düşüş alarmı atlanır', () => {
  const alerts = buildVisibilityAlerts({
    latest: { score: 30, visibilityRate: 0.3, totalRuns: 12, competitorMentions: {} },
    previous: null,
    factuality: { flaggedRuns: 0 },
  });
  assert.ok(!alerts.some((a) => a.type === 'visibility_drop'));
});
