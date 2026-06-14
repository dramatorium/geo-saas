/**
 * Workspace daveti (C1): token hash + tek-kullanım + rol-indirgeme güvenliği +
 * accept akışı (mevcut workspace'e CLIENT olarak katılma).
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { issueWorkspaceInvite, findValidInvite } from '../services/auth/workspaceInvites.js';
import { createWorkspaceInvite, acceptWorkspaceInvite } from '../controllers/authController.js';
import { mockReq, mockRes } from './helpers/http.js';

beforeEach(() => prisma.__reset());

test('issueWorkspaceInvite + findValidInvite: ham token saklanmaz, geçerli davet bulunur', async () => {
  prisma.__seed('workspace', [{ id: 'ws1', name: 'W', plan: 'AGENCY' }]);
  const { rawToken, id } = await issueWorkspaceInvite({ workspaceId: 'ws1' });
  const row = prisma.workspaceInvite.rows.find((r) => r.id === id);
  assert.notEqual(row.tokenHash, rawToken); // yalnız hash saklanır
  const valid = await findValidInvite(rawToken);
  assert.equal(valid.workspaceId, 'ws1');
  assert.equal(valid.role, 'CLIENT');
  assert.equal(await findValidInvite('yanlis'), null);
});

test('issueWorkspaceInvite: ADMIN rolü CLIENT\'e indirilir (çok-tenant sızıntısı önlenir)', async () => {
  prisma.__seed('workspace', [{ id: 'ws1', name: 'W', plan: 'FREE' }]);
  const { rawToken } = await issueWorkspaceInvite({ workspaceId: 'ws1', role: 'ADMIN' });
  assert.equal((await findValidInvite(rawToken)).role, 'CLIENT');
});

test('createWorkspaceInvite: workspace yoksa 400; varsa /davet linki döner', async () => {
  await assert.rejects(createWorkspaceInvite(mockReq({ user: { sub: 'u1' } }), mockRes()), /workspace gerekli/);
  prisma.__seed('workspace', [{ id: 'ws1', name: 'W', plan: 'AGENCY' }]);
  const res = mockRes();
  await createWorkspaceInvite(mockReq({ user: { sub: 'u1', workspaceId: 'ws1' } }), res);
  assert.ok(res.body.token);
  assert.match(res.body.link, /\/davet\?token=/);
});

test('acceptWorkspaceInvite: geçerli davet → kullanıcı workspace\'e CLIENT olarak katılır + tek-kullanım', async () => {
  prisma.__seed('workspace', [{ id: 'ws1', name: 'W', plan: 'AGENCY' }]);
  const { rawToken, id } = await issueWorkspaceInvite({ workspaceId: 'ws1' });
  const res = mockRes();
  await acceptWorkspaceInvite(mockReq({ body: { token: rawToken, email: 'yeni@x.co', password: 'password123' } }), res);
  assert.equal(res.body.workspaceId, 'ws1');
  assert.ok(res.body.token && res.body.refreshToken);
  const u = prisma.user.rows.find((r) => r.email === 'yeni@x.co');
  assert.equal(u.workspaceId, 'ws1');
  assert.equal(u.role, 'CLIENT');
  assert.ok(prisma.workspaceInvite.rows.find((r) => r.id === id).acceptedAt); // tek-kullanım
  // ikinci kabul reddedilir (accepted)
  await assert.rejects(
    acceptWorkspaceInvite(mockReq({ body: { token: rawToken, email: 'baska@x.co', password: 'password123' } }), mockRes()),
    /geçersiz veya süresi/,
  );
});

test('acceptWorkspaceInvite: geçersiz token → 400; mevcut email → 409', async () => {
  prisma.__seed('workspace', [{ id: 'ws1', name: 'W', plan: 'FREE' }]);
  prisma.__seed('user', [{ id: 'u1', email: 'var@x.co', password: 'x', role: 'CLIENT', workspaceId: 'ws1' }]);
  await assert.rejects(acceptWorkspaceInvite(mockReq({ body: { token: 'yok', email: 'a@x.co', password: 'password123' } }), mockRes()), /geçersiz veya süresi/);
  const { rawToken } = await issueWorkspaceInvite({ workspaceId: 'ws1' });
  await assert.rejects(acceptWorkspaceInvite(mockReq({ body: { token: rawToken, email: 'var@x.co', password: 'password123' } }), mockRes()), /zaten kayıtlı/);
});
