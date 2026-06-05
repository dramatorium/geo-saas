/**
 * Pilot / Growth layer (#10).
 *   - buildPilotReport : before/after, first-7-day goals, success metrics, top-3 directive (pure).
 *   - renderPilotReportEmail : Turkish HTML/text rendering (pure).
 *   - assemblePilotReport / sendPilotWeeklyEmail : fake-Prisma wrapper (mailer log fallback).
 */

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { buildPilotReport } from '../services/growth/pilotReport.js';
import { renderPilotReportEmail, assemblePilotReport, sendPilotWeeklyEmail } from '../services/growth/pilotEmail.js';

function runs(query, mentioned, n = 2) {
  return Array.from({ length: n }, () => ({ query, mentioned }));
}

const baselineMetric = {
  score: 10,
  scannedAt: new Date('2026-06-01T00:00:00Z'),
  selfMentions: { runs: [...runs('q1', false), ...runs('q2', true)] },
};
const currentMetric = {
  score: 40,
  scannedAt: new Date('2026-06-04T00:00:00Z'),
  selfMentions: { runs: [...runs('q1', true), ...runs('q2', true)] },
};

const coaching = {
  actions: [
    { title: 'Aksiyon 1', how: 'nasıl 1', why: 'neden 1', targetQueries: ['q1'], effort: 'medium' },
    { title: 'Aksiyon 2', how: 'nasıl 2', why: 'neden 2', targetQueries: [], effort: 'low' },
    { title: 'Aksiyon 3', how: 'nasıl 3', why: 'neden 3', targetQueries: [], effort: 'medium' },
    { title: 'Aksiyon 4', how: 'nasıl 4', why: 'neden 4', targetQueries: [], effort: 'high' },
  ],
};

const tenant = {
  name: 'Karanfil Çiçekçilik',
  businessType: 'Florist',
  createdAt: new Date('2026-06-01T00:00:00Z'),
  assets: [{ assetType: 'JSON_LD' }, { assetType: 'LLMS_TXT' }],
};

beforeEach(() => prisma.__reset());

// ───────────── buildPilotReport ─────────────

test('before/after computes baseline, current, and lift', () => {
  const r = buildPilotReport({ tenant, metricsAsc: [baselineMetric, currentMetric], coaching, avgCompetitorScore: 30, clientGap: 10 });
  assert.equal(r.beforeAfter.baseline.score, 10);
  assert.equal(r.beforeAfter.current.score, 40);
  assert.equal(r.beforeAfter.deltaScore, 30);
  assert.equal(r.successMetrics.visibility.lift, 30);
  assert.equal(r.successMetrics.competitorGap.current, 10);
});

test('query wins: a query that crossed from minority to majority is counted', () => {
  const r = buildPilotReport({ tenant, metricsAsc: [baselineMetric, currentMetric], coaching });
  assert.equal(r.successMetrics.queryWins.count, 1);
  assert.equal(r.successMetrics.queryWins.queries[0].query, 'q1');
});

test('query losses: a query still below the win threshold is reported', () => {
  const currentWithLoss = {
    score: 30,
    scannedAt: new Date('2026-06-04T00:00:00Z'),
    selfMentions: { runs: [...runs('q1', true), ...runs('q2', false)] }, // q2 hâlâ kayıp
  };
  const r = buildPilotReport({ tenant, metricsAsc: [baselineMetric, currentWithLoss], coaching });
  assert.equal(r.successMetrics.queryLosses.count, 1);
  assert.equal(r.successMetrics.queryLosses.queries[0].query, 'q2');
  assert.equal(r.successMetrics.queryLosses.queries[0].currentRate, 0);
  // q1 eşiği geçti → kayıp listesinde olmamalı
  assert.ok(!r.successMetrics.queryLosses.queries.some((q) => q.query === 'q1'));
});

test('first-7-day goals reflect scans, assets, and completed actions', () => {
  const r = buildPilotReport({
    tenant, metricsAsc: [baselineMetric, currentMetric], coaching, completedActionCount: 3,
  });
  const byKey = Object.fromEntries(r.firstWeekGoals.map((g) => [g.key, g.status]));
  assert.equal(byKey.first_scan, 'done');
  assert.equal(byKey.injector_live, 'done'); // JSON_LD + LLMS_TXT present
  assert.equal(byKey.content_actions, 'done'); // 3/3
  assert.equal(byKey.second_scan, 'done'); // 2 scans
  assert.equal(byKey.visibility_up, 'done'); // lift > 0
  assert.equal(r.goalProgress.done, 5);
});

test('goals degrade correctly with a single scan and no actions', () => {
  const r = buildPilotReport({ tenant: { ...tenant, assets: [] }, metricsAsc: [baselineMetric], coaching, completedActionCount: 0 });
  const byKey = Object.fromEntries(r.firstWeekGoals.map((g) => [g.key, g.status]));
  assert.equal(byKey.first_scan, 'done');
  assert.equal(byKey.injector_live, 'todo');
  assert.equal(byKey.content_actions, 'todo');
  assert.equal(byKey.second_scan, 'todo');
  assert.equal(byKey.visibility_up, 'todo'); // no second scan yet
  assert.equal(r.successMetrics.queryWins.count, 0); // no comparison possible
});

test('directive surfaces exactly the top 3 not-done coaching actions', () => {
  const r = buildPilotReport({ tenant, metricsAsc: [currentMetric], coaching });
  assert.equal(r.directive.actions.length, 3);
  assert.deepEqual(r.directive.actions.map((a) => a.title), ['Aksiyon 1', 'Aksiyon 2', 'Aksiyon 3']);
  assert.match(r.directive.title, /tekrar tara/);
  assert.ok(r.directive.reScan.cta);
});

test('pilot dayNumber is at least 1', () => {
  const r = buildPilotReport({ tenant, metricsAsc: [currentMetric], coaching, now: new Date('2026-06-04T00:00:00Z') });
  assert.ok(r.pilot.dayNumber >= 1);
});

// ───────────── renderPilotReportEmail ─────────────

test('email renders Turkish subject + HTML with the directive and goals', () => {
  const report = buildPilotReport({ tenant, metricsAsc: [baselineMetric, currentMetric], coaching, avgCompetitorScore: 30, clientGap: 10 });
  const email = renderPilotReportEmail(report, { appUrl: 'https://api.ogrehub.com', tenantId: 'tp1' });
  assert.match(email.subject, /Pilot Rapor/);
  assert.match(email.subject, /Karanfil/);
  assert.match(email.html, /Şu 3 içeriği ekle/);
  assert.match(email.html, /İlk 7 gün hedefleri/);
  assert.match(email.html, /Aksiyon 1/);
  assert.match(email.html, /api\.ogrehub\.com\/app\.html#\/tenant\/tp1/);
  assert.ok(email.text.includes('BAŞARI METRİKLERİ'));
});

// ───────────── wrapper against fake Prisma ─────────────

test('assemblePilotReport returns null for a missing tenant', async () => {
  assert.equal(await assemblePilotReport('ghost'), null);
});

test('sendPilotWeeklyEmail builds the report and targets workspace users', async () => {
  prisma.__seed('workspace', [{ id: 'wsp', name: 'W', plan: 'FREE', credits: 0 }]);
  prisma.__seed('tenant', [{ id: 'tp', name: 'Karanfil', workspaceId: 'wsp', businessType: 'Florist', createdAt: new Date('2026-06-01T00:00:00Z') }]);
  prisma.__seed('citationMetric', [
    { id: 'm1', tenantId: 'tp', score: 10, scannedAt: new Date('2026-06-01T00:00:00Z'), selfMentions: { runs: runs('q1', false) }, competitorMentions: {} },
    { id: 'm2', tenantId: 'tp', score: 40, scannedAt: new Date('2026-06-04T00:00:00Z'), selfMentions: { runs: runs('q1', true) }, competitorMentions: {} },
  ]);
  prisma.__seed('user', [{ id: 'u1', email: 'owner@pilot.co', workspaceId: 'wsp', password: 'x', role: 'CLIENT' }]);

  const result = await sendPilotWeeklyEmail('tp');
  // No SMTP in tests -> mailer log fallback (delivered:false), but recipients are found
  // and the report is built without throwing.
  assert.equal(result.recipients, 1);
  assert.equal(result.sent, 0);
  assert.equal(result.skipped, undefined);
  assert.equal(result.report.beforeAfter.deltaScore, 30);
});
