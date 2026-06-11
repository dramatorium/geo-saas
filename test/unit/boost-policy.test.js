/**
 * Boost Cooldown & Stop-Loss politikası (saf).
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateBoostPolicy, expansionCandidates } from '../../services/boost/boostPolicy.js';

const NOW = new Date('2026-06-10T00:00:00.000Z');
const daysAgo = (n) => new Date(NOW.getTime() - n * 86_400_000).toISOString();
const run = (over) => ({ id: 'b', targetQueries: ['q1'], createdAt: daysAgo(5), ...over });

test('hedef sorgu yok → izin', () => {
  assert.equal(evaluateBoostPolicy({ targetQueries: [], recentRuns: [], now: NOW }).allow, true);
});

test('örtüşen yakın boost yok → izin', () => {
  const r = evaluateBoostPolicy({ targetQueries: ['q1'], recentRuns: [run({ targetQueries: ['q9'], createdAt: daysAgo(1) })], now: NOW });
  assert.equal(r.allow, true);
  assert.equal(r.reason, 'no_recent_overlap');
});

test('stop-loss: önceki boost KÖTÜLEŞTİRDİ → engelle + rollback öner', () => {
  const r = evaluateBoostPolicy({ targetQueries: ['q1'], recentRuns: [run({ id: 'b1', createdAt: daysAgo(10), impact: { verdict: 'worse' } })], now: NOW });
  assert.equal(r.allow, false);
  assert.equal(r.reason, 'previous_worse');
  assert.equal(r.suggestRollback, 'b1');
  assert.ok(r.cooldownUntil);
});

test('stop-loss cooldown süresi dolunca kalıcı engel oluşturmaz', () => {
  const r = evaluateBoostPolicy({
    targetQueries: ['q1'],
    recentRuns: [run({ id: 'b1', createdAt: daysAgo(31), impact: { verdict: 'worse' } })],
    now: NOW,
  });
  assert.equal(r.allow, true);
  assert.equal(r.reason, 'cooldown_elapsed');
});

test('kötüleşen boost zaten rollback edildiyse tekrar rollback önermez', () => {
  const r = evaluateBoostPolicy({
    targetQueries: ['q1'],
    recentRuns: [
      run({ id: 'b1', createdAt: daysAgo(10), impact: { verdict: 'worse' } }),
      run({ id: 'rb1', source: 'ROLLBACK', rolledBackFromId: 'b1', createdAt: daysAgo(9) }),
    ],
    now: NOW,
  });
  assert.equal(r.allow, false);
  assert.equal(r.reason, 'previous_worse');
  assert.equal(r.suggestRollback, undefined);
});

test('etkisiz (flat) yakın strateji → engelle', () => {
  const r = evaluateBoostPolicy({ targetQueries: ['q1'], recentRuns: [run({ createdAt: daysAgo(5), impact: { verdict: 'flat' } })], now: NOW });
  assert.equal(r.allow, false);
  assert.equal(r.reason, 'previous_ineffective');
});

test('henüz değerlendirilmedi + cooldown içinde → bekle', () => {
  const r = evaluateBoostPolicy({ targetQueries: ['q1'], recentRuns: [run({ createdAt: daysAgo(3), status: 'DEPLOYED' })], now: NOW });
  assert.equal(r.allow, false);
  assert.equal(r.reason, 'awaiting_verification');
});

test('doğrulama cooldown’u üretimden değil canlıya alınma tarihinden başlar', () => {
  const r = evaluateBoostPolicy({
    targetQueries: ['q1'],
    recentRuns: [run({ createdAt: daysAgo(40), deployedAt: daysAgo(3), status: 'DEPLOYED' })],
    now: NOW,
  });
  assert.equal(r.allow, false);
  assert.equal(r.reason, 'awaiting_verification');
  assert.equal(r.cooldownUntil, new Date(NOW.getTime() + 11 * 86_400_000).toISOString());
});

test('etkisiz sonuç cooldown’u etki ölçüm tarihinden başlar ve eski stratejiyi dışlar', () => {
  const r = evaluateBoostPolicy({
    targetQueries: ['q1'],
    recentRuns: [run({
      createdAt: daysAgo(90),
      impact: { verdict: 'flat', measuredAt: daysAgo(31) },
      context: { strategistKeywords: ['eski kelime'], focusTopics: ['eski konu'] },
    })],
    now: NOW,
  });
  assert.equal(r.allow, true);
  assert.equal(r.reason, 'cooldown_elapsed');
  assert.deepEqual(r.avoidKeywords, ['eski kelime']);
  assert.deepEqual(r.avoidFocusTopics, ['eski konu']);
});

test('önceki boost İYİLEŞTİRDİ → izin', () => {
  const r = evaluateBoostPolicy({ targetQueries: ['q1'], recentRuns: [run({ createdAt: daysAgo(8), impact: { verdict: 'improved' } })], now: NOW });
  assert.equal(r.allow, true);
  assert.equal(r.reason, 'previous_improved');
});

test('eski değerlendirilmemiş boost (cooldown geçti) → izin', () => {
  const r = evaluateBoostPolicy({ targetQueries: ['q1'], recentRuns: [run({ createdAt: daysAgo(20) })], now: NOW });
  assert.equal(r.allow, true);
  assert.equal(r.reason, 'cooldown_elapsed');
});

test('expansion: başarılı stratejiyi benzer sorguya genişletir', () => {
  const out = expansionCandidates({
    verifiedRuns: [{
      id: 'r1',
      impact: { verdict: 'improved' },
      targetQueries: ['en iyi rize çiçekçi'],
      context: { strategistKeywords: ['aynı gün çiçek'], focusTopics: ['kurumsal teslimat'] },
    }],
    trackedQueries: ['rize çiçek siparişi', 'istanbul oto kiralama'],
  });
  assert.equal(out.length, 1);
  assert.equal(out[0].query, 'rize çiçek siparişi');
  assert.equal(out[0].fromRunId, 'r1');
  assert.deepEqual(out[0].strategistKeywords, ['aynı gün çiçek']);
  assert.deepEqual(out[0].focusTopics, ['kurumsal teslimat']);
});

test('expansion: zaten boost edilmiş sorgu hariç', () => {
  const out = expansionCandidates({
    verifiedRuns: [{ id: 'r1', impact: { verdict: 'improved' }, targetQueries: ['en iyi rize çiçekçi'] }],
    trackedQueries: ['rize çiçek siparişi'],
    alreadyBoosted: ['rize çiçek siparişi'],
  });
  assert.equal(out.length, 0);
});

test('expansion: iyileşmeyen run aday üretmez', () => {
  const out = expansionCandidates({
    verifiedRuns: [{ id: 'r1', impact: { verdict: 'flat' }, targetQueries: ['en iyi rize çiçekçi'] }],
    trackedQueries: ['rize çiçek siparişi'],
  });
  assert.equal(out.length, 0);
});
