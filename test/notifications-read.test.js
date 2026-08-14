/**
 * Zil ("tümünü okundu işaretle"): OKUNDU ile ÇÖZÜLDÜ ayrımı.
 *
 * ⚠️ 08-14'e kadar bu uç `resolved: true` yazıyordu. Aynı `resolved:false` koşulu
 *    portföy uyarı rozetini de besliyor (`getPortfolio` → `hasAlert`), yani
 *    bildirim temizleyen kullanıcı sorun DEVAM EDERKEN portföydeki uyarı
 *    durumunu siliyordu. Aşağıdaki "portföy rozeti KORUNUR" testi eski kodda düşer.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { getNotifications, getPortfolio, markNotificationsRead } from '../controllers/dashboardController.js';

function mockReq(user){ return { user }; }
function mockRes(){ const r={ statusCode:200, body:null }; r.status=function(c){ r.statusCode=c; return r; }; r.json=function(b){ r.body=b; return r; }; return r; }

test('markNotificationsRead: CLIENT yalnız kendi workspace uyarılarını okundu işaretler (çapraz-workspace izolasyon)', async () => {
  prisma.__reset();
  prisma.__seed('tenant', [{ id:'tA', workspaceId:'wsA', name:'A' }, { id:'tB', workspaceId:'wsB', name:'B' }]);
  prisma.__seed('anomalyLog', [
    { id:'a1', tenantId:'tA', description:'x', severity:'WARNING', resolved:false },
    { id:'a2', tenantId:'tB', description:'y', severity:'WARNING', resolved:false },
  ]);
  const res = mockRes();
  await markNotificationsRead(mockReq({ role:'CLIENT', workspaceId:'wsA' }), res);
  assert.equal(res.body.updated, 1);
  const a1 = await prisma.anomalyLog.findUnique({ where:{ id:'a1' } });
  const a2 = await prisma.anomalyLog.findUnique({ where:{ id:'a2' } });
  assert.ok(a1.readAt, 'wsA → okundu damgası basılmalı');
  assert.equal(a1.resolved, false, 'okumak uyarıyı ÇÖZMEZ');
  assert.equal(a2.readAt ?? null, null, 'wsB → dokunulmadı');
});

test('markNotificationsRead: ADMIN tüm workspace uyarılarını okundu işaretler', async () => {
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

test('markNotificationsRead: zaten çözülmüş olanları saymaz (zilde görünmüyorlar)', async () => {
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

test('markNotificationsRead: ikinci çağrı aynı uyarıyı tekrar saymaz (idempotent)', async () => {
  prisma.__reset();
  prisma.__seed('tenant', [{ id:'tA', workspaceId:'wsA' }]);
  prisma.__seed('anomalyLog', [{ id:'a1', tenantId:'tA', description:'x', severity:'WARNING', resolved:false }]);
  const ilk = mockRes(); const ikinci = mockRes();
  await markNotificationsRead(mockReq({ role:'CLIENT', workspaceId:'wsA' }), ilk);
  await markNotificationsRead(mockReq({ role:'CLIENT', workspaceId:'wsA' }), ikinci);
  assert.equal(ilk.body.updated, 1);
  assert.equal(ikinci.body.updated, 0);
});

test('zil okunduktan sonra boşalır ama PORTFÖY UYARI ROZETİ korunur (sorun sürüyor)', async () => {
  prisma.__reset();
  prisma.__seed('tenant', [{ id:'tA', workspaceId:'wsA', name:'A', url:'https://a.example' }]);
  prisma.__seed('anomalyLog', [
    { id:'a1', tenantId:'tA', description:'Rakip sizi geçti', severity:'CRITICAL', resolved:false },
  ]);

  const oncePortfolio = mockRes();
  await getPortfolio(mockReq({ role:'CLIENT', workspaceId:'wsA' }), oncePortfolio);
  assert.equal(oncePortfolio.body.tenants[0].hasAlert, true);

  await markNotificationsRead(mockReq({ role:'CLIENT', workspaceId:'wsA' }), mockRes());

  const zil = mockRes();
  await getNotifications(mockReq({ role:'CLIENT', workspaceId:'wsA' }), zil);
  assert.equal(zil.body.unread, 0, 'okunan uyarı zilde kalmamalı');

  const sonraPortfolio = mockRes();
  await getPortfolio(mockReq({ role:'CLIENT', workspaceId:'wsA' }), sonraPortfolio);
  // ESKİ KODDA BU SATIR DÜŞER: resolved=true yazıldığı için rozet siliniyordu.
  assert.equal(sonraPortfolio.body.tenants[0].hasAlert, true, 'okumak portföy uyarı durumunu silmemeli');
});
