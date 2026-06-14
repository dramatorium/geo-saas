import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeDeployNudge } from '../../services/boost/deployStatus.js';

const NOW = Date.UTC(2026, 5, 14);
const daysAgo = (d) => new Date(NOW - d * 86400000);

test('DEPLOYED/VERIFIED varsa nudge yok (injektör canlı)', () => {
  assert.equal(computeDeployNudge([{ status: 'DEPLOYED', createdAt: daysAgo(3) }], { now: NOW }).needed, false);
  assert.equal(computeDeployNudge([{ status: 'VERIFIED', createdAt: daysAgo(9) }], { now: NOW }).status, 'live');
});

test('hiç boost yok → no_assets, nudge yok', () => {
  assert.deepEqual(computeDeployNudge([], { now: NOW }), { needed: false, status: 'no_assets', reason: null });
});

test('FAILED dağıtım → nudge (sebep verifyNote)', () => {
  const r = computeDeployNudge([{ status: 'FAILED', createdAt: daysAgo(2), verifyNote: 'llms.txt yok' }], { now: NOW });
  assert.equal(r.needed, true);
  assert.equal(r.status, 'deploy_failed');
  assert.match(r.reason, /llms\.txt/);
});

test('GENERATED + eşik aşıldı → not_deployed nudge', () => {
  const r = computeDeployNudge([{ status: 'GENERATED', createdAt: daysAgo(3) }], { now: NOW });
  assert.equal(r.needed, true);
  assert.equal(r.status, 'not_deployed');
  assert.equal(r.ageDays, 3);
});

test('GENERATED ama çok yeni (eşik altı) → nudge yok (pending_install)', () => {
  const r = computeDeployNudge([{ status: 'GENERATED', createdAt: daysAgo(0) }], { now: NOW });
  assert.equal(r.needed, false);
  assert.equal(r.status, 'pending_install');
});
