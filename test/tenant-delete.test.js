import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { deleteTenant } from '../controllers/tenantController.js';
import { connection, cacheConnection } from '../services/queue/connection.js';

// tenantController → queue → Redis bağlantısı açar; test sonunda kapat (yoksa
// node --test alt-süreci asılı kalır — CI-hang tuzağı, admin-delete-user deseni).
after(() => { connection.disconnect(); cacheConnection.disconnect(); });

function mockReq(id, user){ return { params:{ id }, user: user||{ sub:'u1' }, ip:'127.0.0.1' }; }
function mockRes(){ const r={ statusCode:200, body:null }; r.status=function(c){ r.statusCode=c; return r; }; r.json=function(b){ r.body=b; return r; }; return r; }

test('deleteTenant: tenant siler + {deleted} döner', async () => {
  prisma.__reset();
  prisma.__seed('tenant', [{ id:'t1', name:'Lagant', url:'https://lagantyapi.com', workspaceId:'wsA' }]);
  const res = mockRes();
  await deleteTenant(mockReq('t1'), res);
  assert.equal(res.body.deleted, 't1');
  assert.equal(await prisma.tenant.findUnique({ where:{ id:'t1' } }), null);
});

test('deleteTenant: olmayan tenant → 404', async () => {
  prisma.__reset();
  await assert.rejects(deleteTenant(mockReq('yok'), mockRes()), (e)=> e.statusCode===404);
});

test('deleteTenant: duplicate senaryosu — yalnız hedef silinir, diğeri kalır', async () => {
  prisma.__reset();
  prisma.__seed('tenant', [
    { id:'t1', name:'Lagant', url:'https://lagantyapi.com', workspaceId:'wsA' },
    { id:'t2', name:'Lagant', url:'https://lagantyapi.com', workspaceId:'wsA' }, // aynı site duplicate
  ]);
  await deleteTenant(mockReq('t1'), mockRes());
  assert.equal(await prisma.tenant.findUnique({ where:{ id:'t1' } }), null);     // silindi
  assert.ok(await prisma.tenant.findUnique({ where:{ id:'t2' } }));               // duplicate korundu
});
