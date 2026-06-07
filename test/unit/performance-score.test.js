import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AI_PERFORMANCE_WEIGHTS,
  calculateAiPerformanceScore,
  calculateTrustSignalScore,
} from '../../services/insights/performanceScore.js';

test('AI performance score uses the published 70/20/10 formula', () => {
  assert.deepEqual(AI_PERFORMANCE_WEIGHTS, {
    visibility: 0.7,
    readiness: 0.2,
    trust: 0.1,
  });
  assert.equal(calculateAiPerformanceScore({
    visibilityScore: 13,
    readinessScore: 70,
    trustScore: 40,
  }), 27.1);
});

test('AI performance score is not published without visibility and readiness', () => {
  assert.equal(calculateAiPerformanceScore({ readinessScore: 70, trustScore: 40 }), null);
  assert.equal(calculateAiPerformanceScore({ visibilityScore: 13, trustScore: 40 }), null);
});

test('trust score rewards review evidence and linked entity profiles', () => {
  assert.equal(calculateTrustSignalScore({
    googleRating: 5,
    googleReviewCount: 20,
    sameAsLinks: ['https://example.com/a', 'https://example.com/b', 'https://example.com/c'],
  }), 100);
  assert.equal(calculateTrustSignalScore({}), 0);
});
