import { test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { updateMe, updateMyWorkspaceBrand } from '../controllers/authController.js';

function mockReq(userId, body){ return { user:{ sub:userId }, body, ip:'127.0.0.1' }; }
function mockRes(){ const r={ statusCode:200, body:null }; r.status=function(c){ r.statusCode=c; return r; }; r.json=function(b){ r.body=b; return r; }; return r; }

// ───────── avatarUrl (profil görseli; URL tabanlı) ─────────
test('updateMe: geçerli http(s) avatarUrl kaydedilir', async () => {
  prisma.__reset();
  prisma.__seed('user', [{ id:'u1', email:'a@b.com', password:'x', role:'CLIENT' }]);
  const res = mockRes();
  await updateMe(mockReq('u1', { avatarUrl:'  https://cdn.example.com/me.png  ' }), res);
  assert.equal(res.body.user.avatarUrl, 'https://cdn.example.com/me.png'); // trim
});

test('updateMe: http(s) olmayan avatarUrl → 400', async () => {
  prisma.__reset();
  prisma.__seed('user', [{ id:'u1', email:'a@b.com', password:'x', role:'CLIENT' }]);
  await assert.rejects(updateMe(mockReq('u1', { avatarUrl:'javascript:alert(1)' }), mockRes()), (e)=> e.statusCode===400);
  await assert.rejects(updateMe(mockReq('u1', { avatarUrl:'ftp://x/y.png' }), mockRes()), (e)=> e.statusCode===400);
});

test('updateMe: boş avatarUrl → null (görseli kaldırır)', async () => {
  prisma.__reset();
  prisma.__seed('user', [{ id:'u1', email:'a@b.com', password:'x', role:'CLIENT', avatarUrl:'https://x/y.png' }]);
  const res = mockRes();
  await updateMe(mockReq('u1', { avatarUrl:'' }), res);
  assert.equal(res.body.user.avatarUrl, null);
});

// ───────── notificationPrefs ─────────
test('updateMe: notificationPrefs normalize — productUpdates vars. KAPALI, diğerleri AÇIK', async () => {
  prisma.__reset();
  prisma.__seed('user', [{ id:'u1', email:'a@b.com', password:'x', role:'CLIENT' }]);
  const res = mockRes();
  await updateMe(mockReq('u1', { notificationPrefs:{ weeklyReport:false } }), res);
  const p = res.body.user.notificationPrefs;
  assert.equal(p.weeklyReport, false);    // açıkça kapatıldı
  assert.equal(p.anomalyAlerts, true);    // gönderilmedi → varsayılan açık
  assert.equal(p.boostVerified, true);
  assert.equal(p.productUpdates, false);  // ürün-güncelleme varsayılan kapalı
});

test('updateMe: notificationPrefs productUpdates yalnız açıkça true ise açılır', async () => {
  prisma.__reset();
  prisma.__seed('user', [{ id:'u1', email:'a@b.com', password:'x', role:'CLIENT' }]);
  const res = mockRes();
  await updateMe(mockReq('u1', { notificationPrefs:{ productUpdates:true } }), res);
  assert.equal(res.body.user.notificationPrefs.productUpdates, true);
});

test('updateMe: notificationPrefs nesne değilse → 400', async () => {
  prisma.__reset();
  prisma.__seed('user', [{ id:'u1', email:'a@b.com', password:'x', role:'CLIENT' }]);
  await assert.rejects(updateMe(mockReq('u1', { notificationPrefs:'hepsi' }), mockRes()), (e)=> e.statusCode===400);
});

// ───────── updateMyWorkspaceBrand (white-label self-servis) ─────────
test('updateMyWorkspaceBrand: AGENCY → brandName + brandLogoUrl kaydeder', async () => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id:'w1', name:'WS', plan:'AGENCY' }]);
  prisma.__seed('user', [{ id:'u1', email:'a@b.com', password:'x', role:'ADMIN', workspaceId:'w1' }]);
  const res = mockRes();
  await updateMyWorkspaceBrand(mockReq('u1', { brandName:'  Lagant Dijital  ', brandLogoUrl:'https://cdn.x/logo.png' }), res);
  assert.equal(res.body.brandName, 'Lagant Dijital');
  assert.equal(res.body.brandLogoUrl, 'https://cdn.x/logo.png');
  const ws = await prisma.workspace.findUnique({ where:{ id:'w1' } });
  assert.equal(ws.brandName, 'Lagant Dijital');
});

test('updateMyWorkspaceBrand: AGENCY olmayan plan → 403', async () => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id:'w1', name:'WS', plan:'PRO' }]);
  prisma.__seed('user', [{ id:'u1', email:'a@b.com', password:'x', role:'ADMIN', workspaceId:'w1' }]);
  await assert.rejects(updateMyWorkspaceBrand(mockReq('u1', { brandName:'X' }), mockRes()), (e)=> e.statusCode===403);
});

test('updateMyWorkspaceBrand: workspace yok → 404', async () => {
  prisma.__reset();
  prisma.__seed('user', [{ id:'u1', email:'a@b.com', password:'x', role:'CLIENT', workspaceId:null }]);
  await assert.rejects(updateMyWorkspaceBrand(mockReq('u1', { brandName:'X' }), mockRes()), (e)=> e.statusCode===404);
});

test('updateMyWorkspaceBrand: geçersiz logo URL → 400', async () => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id:'w1', name:'WS', plan:'AGENCY' }]);
  prisma.__seed('user', [{ id:'u1', email:'a@b.com', password:'x', role:'ADMIN', workspaceId:'w1' }]);
  await assert.rejects(updateMyWorkspaceBrand(mockReq('u1', { brandLogoUrl:'data:image/png;base64,xxx' }), mockRes()), (e)=> e.statusCode===400);
});
