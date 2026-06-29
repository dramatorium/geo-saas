import { test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { markNotificationsRead } from '../controllers/dashboardController.js';

function mockReq(user){ return { user }; }
function mockRes(){ const r={ statusCode:200, body:null }; r.status=function(c){ r.statusCode=c; return r; }; r.json=function(b){ r.body=b; return r; }; return r; }

test('markNotificationsRead: CLIENT yalnız kendi workspace anomalilerini resolve eder (çapraz-workspace izolasyon)', async () => {
  prisma.__reset();
  prisma.__seed('tenant', [{ id:'tA', workspaceId:'wsA', name:'A' }, { id:'tB', workspaceId:'wsB', name:'B' }]);
  prisma.__seed('anomalyLog', [
    { id:'a1', tenantId:'tA', description:'x', severity:'WARNING', resolved:false },
    { id:'a2', tenantId:'tB', description:'y', severity:'WARNING', resolved:false },
  ]);
  const res = mockRes();
  await markNotificationsRead(mockReq({ role:'CLIENT', workspaceId:'wsA' }), res);
  assert.equal(res.body.updated, 1);
  assert.equal((await prisma.anomalyLog.findUnique({ where:{ id:'a1' } })).resolved, true);   // wsA → resolve
  assert.equal((await prisma.anomalyLog.findUnique({ where:{ id:'a2' } })).resolved, false);  // wsB → dokunulmadı
});

test('markNotificationsRead: ADMIN tüm workspace anomalilerini resolve eder', async () => {
  prisma.__reset();
  prisma.__seed('tenant', [{ id:'tA', workspaceId:'wsA' }, { id:'tB', workspaceId:'wsB' }]);
  prisma.__seed('anomalyLog', [
    { id:'a1', tenantId:'tA', description:'x', severity:'WARNING', resolved:false },
    { id:'a2', tenantId:'tB', description:'y', severity:'CRITICAL', resolved:false },
  ]);
  const res = mockRes();
  await markNotificationsRead(mockReq({ role:'ADMIN' }), res);
  assert.equal(res.body.updated, 2);
});

test('markNotificationsRead: zaten çözülmüş olanları tekrar saymaz', async () => {
  prisma.__reset();
  prisma.__seed('tenant', [{ id:'tA', workspaceId:'wsA' }]);
  prisma.__seed('anomalyLog', [{ id:'a1', tenantId:'tA', description:'x', severity:'INFO', resolved:true }]);
  const res = mockRes();
  await markNotificationsRead(mockReq({ role:'CLIENT', workspaceId:'wsA' }), res);
  assert.equal(res.body.updated, 0);
});

test('markNotificationsRead: tenant yoksa 0 (güvenli)', async () => {
  prisma.__reset();
  const res = mockRes();
  await markNotificationsRead(mockReq({ role:'CLIENT', workspaceId:'wsX' }), res);
  assert.equal(res.body.updated, 0);
});
