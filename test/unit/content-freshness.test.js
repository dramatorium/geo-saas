import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildFreshnessAlerts } from '../../services/content/freshness.js';
import { buildTechnicalFixSuggestions } from '../../services/content/technicalFix.js';

const now = Date.UTC(2026, 5, 14);
const daysAgo = (n) => new Date(now - n * 86_400_000).toISOString();
const drafts = [
  { id: 'a', status: 'PUBLISHED', title: 'Eski sayfa', wpUrl: 'https://s.com/eski', publishedAt: daysAgo(200) },
  { id: 'b', status: 'PUBLISHED', title: 'Orta', publishedAt: daysAgo(95) },
  { id: 'c', status: 'PUBLISHED', title: 'Taze', publishedAt: daysAgo(10) },   // < 90 → hariç
  { id: 'd', status: 'DRAFT', title: 'Taslak', publishedAt: daysAgo(300) },     // PUBLISHED değil → hariç
  { id: 'e', status: 'PUBLISHED', title: 'Tarihsiz', publishedAt: null },        // tarih yok → hariç
];

test('buildFreshnessAlerts: yalnız bayatlamış PUBLISHED sayfalar, yaşa göre azalan', () => {
  const r = buildFreshnessAlerts({ contentDrafts: drafts, now });
  assert.equal(r.staleDays, 90);
  assert.equal(r.staleCount, 2);
  assert.equal(r.items[0].id, 'a');      // 200 gün → en eski önce
  assert.equal(r.items[0].ageDays, 200);
  assert.equal(r.items[1].id, 'b');
  assert.equal(r.oldestAgeDays, 200);
});

test('buildFreshnessAlerts: özel staleDays eşiği', () => {
  const r = buildFreshnessAlerts({ contentDrafts: drafts, now, staleDays: 150 });
  assert.equal(r.staleCount, 1);
  assert.equal(r.items[0].id, 'a');
});

test('buildFreshnessAlerts: bayat yoksa boş', () => {
  const r = buildFreshnessAlerts({ contentDrafts: [{ status: 'PUBLISHED', publishedAt: daysAgo(5) }], now });
  assert.equal(r.staleCount, 0);
  assert.equal(r.oldestAgeDays, null);
});

test('buildTechnicalFixSuggestions: freshness → "yenile" görevi üretir', () => {
  const freshness = buildFreshnessAlerts({ contentDrafts: drafts, now });
  const out = buildTechnicalFixSuggestions({ freshness });
  const task = out.find((x) => x.type === 'freshness');
  assert.ok(task);
  assert.match(task.title, /2 sayfa/);
  assert.equal(task.severity, 'warning');
  assert.equal(task.items.length, 2);
  assert.match(task.items[0], /200 gün/);
});

test('buildTechnicalFixSuggestions: freshness yoksa görev yok', () => {
  assert.equal(buildTechnicalFixSuggestions({}).find((x) => x.type === 'freshness'), undefined);
});
