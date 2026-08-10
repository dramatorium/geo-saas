import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildActionScoreObservation } from '../../controllers/insightsController.js';

const completedAt = new Date('2026-06-08T10:00:00.000Z');

test('action score observation uses only the first scan after completion and rejects causal wording', () => {
  const observation = buildActionScoreObservation(
    { completedAt, completedScore: 20, createdScore: 10 },
    [
      { score: 55, scannedAt: new Date('2026-06-08T12:00:00.000Z') },
      { score: 35, scannedAt: new Date('2026-06-08T11:00:00.000Z') },
      { score: 15, scannedAt: new Date('2026-06-08T09:00:00.000Z') },
    ],
  );

  assert.equal(observation.status, 'measured');
  assert.equal(observation.method, 'first_complete_scan_after_completion');
  assert.equal(observation.causal, false);
  assert.equal(observation.beforeScore, 20);
  assert.equal(observation.afterScore, 35);
  assert.equal(observation.delta, 15);
  assert.match(observation.label, /ilk tam taramada skor farkı/i);
  assert.doesNotMatch(observation.label, /bu aksiyon sonrası/i);
  assert.match(observation.disclaimer, /neden olduğunu doğrulamaz/i);
});

test('action score observation clearly reports when the next complete scan is pending', () => {
  const observation = buildActionScoreObservation(
    { completedAt, completedScore: 20 },
    [{ score: 15, scannedAt: new Date('2026-06-08T09:00:00.000Z') }],
  );

  assert.equal(observation.status, 'pending_next_scan');
  assert.equal(observation.causal, false);
  assert.match(observation.label, /ilk tam tarama bekleniyor/i);
});
