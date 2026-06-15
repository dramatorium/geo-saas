import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRobotsRules, parseRobotsAiAccess, auditTenantRobots } from '../../services/seo/robotsAudit.js';

test('parseRobotsRules: UA gruplarını + disallow/allow ayrıştırır (yorum/boş temiz)', () => {
  const map = parseRobotsRules('# yorum\nUser-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nDisallow:');
  assert.deepEqual(map.get('gptbot').disallow, ['/']);
  assert.deepEqual(map.get('*').disallow, ['']);
});

test('parseRobotsAiAccess: belirli AI botu tam-blok → kritik uyarı', () => {
  const r = parseRobotsAiAccess('User-agent: GPTBot\nDisallow: /\nUser-agent: PerplexityBot\nDisallow: /');
  assert.equal(r.hasIssue, true);
  assert.equal(r.criticalBlockedCount, 2);
  assert.ok(r.blocked.some((b) => b.bot === 'gptbot'));
  assert.match(r.recommendations[0], /GPTBot|PerplexityBot/);
});

test('parseRobotsAiAccess: * tam-blok → tüm AI botları (wildcard) engelli', () => {
  const r = parseRobotsAiAccess('User-agent: *\nDisallow: /');
  assert.equal(r.wildcardAll, true);
  assert.ok(r.criticalBlockedCount >= 5);
  assert.ok(r.blocked.every((b) => b.viaWildcard));
});

test('parseRobotsAiAccess: Allow:/ override → blok yok; açık robots → sorun yok', () => {
  assert.equal(parseRobotsAiAccess('User-agent: GPTBot\nDisallow: /\nAllow: /').hasIssue, false);
  assert.equal(parseRobotsAiAccess('User-agent: *\nDisallow: /admin').hasIssue, false); // sadece /admin engelli
});

test('auditTenantRobots: enjekte fetch — engelli robots → hasIssue; robots yok → açık', async () => {
  const stub = { tenant: { findUnique: async () => ({ id: 't', url: 'https://x.com' }) } };
  const blocked = await auditTenantRobots('t', { prismaClient: stub, fetchFn: async () => ({ status: 200, data: 'User-agent: GPTBot\nDisallow: /' }) });
  assert.equal(blocked.robotsFound, true);
  assert.equal(blocked.hasIssue, true);

  const none = await auditTenantRobots('t', { prismaClient: stub, fetchFn: async () => ({ status: 404, data: '' }) });
  assert.equal(none.robotsFound, false);
  assert.equal(none.hasIssue, false);
});
