/**
 * GET /api/dashboard/operations scoping:
 *   ADMIN sees every job; CLIENT sees only its own workspace's jobs.
 */

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { operations } from '../controllers/dashboardController.js';
import { mockReq, mockRes } from './helpers/http.js';

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('jobQueueTracker', [
    { id: 'j1', jobType: 'ONBOARDING', status: 'COMPLETED', workspaceId: 'wsA', tenantId: 't1' },
    { id: 'j2', jobType: 'CITATION_SCAN', status: 'ACTIVE', workspaceId: 'wsA', tenantId: 't1' },
    { id: 'j3', jobType: 'COMPARISON', status: 'FAILED', workspaceId: 'wsB', tenantId: 't2' },
  ]);
});

test('ADMIN sees all operations across workspaces', async () => {
  const res = mockRes();
  await operations(mockReq({ user: { role: 'ADMIN' }, method: 'GET' }), res);
  assert.equal(res.body.operations.length, 3);
});

test('CLIENT sees only its own workspace operations', async () => {
  const res = mockRes();
  await operations(mockReq({ user: { role: 'CLIENT', workspaceId: 'wsA' }, method: 'GET' }), res);
  const ids = res.body.operations.map((o) => o.id).sort();
  assert.deepEqual(ids, ['j1', 'j2']);
  assert.ok(res.body.operations.every((o) => o.jobType));
});

test('CLIENT without a workspace sees nothing (no leak)', async () => {
  const res = mockRes();
  await operations(mockReq({ user: { role: 'CLIENT' }, method: 'GET' }), res);
  assert.equal(res.body.operations.length, 0);
});

test('failed jobs expose a short first-line error reason (not the full stack)', async () => {
  prisma.__reset();
  prisma.__seed('jobQueueTracker', [{
    id: 'jf',
    jobType: 'CITATION_SCAN',
    status: 'FAILED',
    workspaceId: 'wsA',
    errorLog: 'citation: tüm motorlar ölçüm yapamadı (Request failed with status code 429)\n    at process (file.js:1)\n    at more',
  }]);
  const res = mockRes();
  await operations(mockReq({ user: { role: 'ADMIN' }, method: 'GET' }), res);
  const op = res.body.operations.find((o) => o.id === 'jf');
  assert.equal(op.hasError, true);
  assert.equal(op.error, 'citation: tüm motorlar ölçüm yapamadı (Request failed with status code 429)');
  assert.ok(!op.error.includes('at process')); // stack stripped
});
