import { test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { updateMe } from '../controllers/authController.js';

function mockReq(userId, body){ return { user:{ sub:userId }, body, ip:'127.0.0.1' }; }
function mockRes(){ const r={ statusCode:200, body:null }; r.status=function(c){ r.statusCode=c; return r; }; r.json=function(b){ r.body=b; return r; }; return r; }

test('updateMe: name/username/bio günceller (normalize + lowercase)', async () => {
  prisma.__reset();
  prisma.__seed('user', [{ id:'u1', email:'a@b.com', password:'x', role:'CLIENT', name:'Eski Ad' }]);
  const res = mockRes();
  await updateMe(mockReq('u1', { name:'  Yeni   Ad ', username:'YeniHandle', bio:' merhaba ' }), res);
  assert.equal(res.body.user.name, 'Yeni Ad');        // boşluk normalize + trim
  assert.equal(res.body.user.username, 'yenihandle'); // lowercase
  assert.equal(res.body.user.bio, 'merhaba');         // trim
});

test('updateMe: kısmi güncelleme — yalnız gönderilen alan değişir', async () => {
  prisma.__reset();
  prisma.__seed('user', [{ id:'u1', email:'a@b.com', password:'x', role:'CLIENT', name:'Ad', username:'eski', bio:'eskibio' }]);
  const res = mockRes();
  await updateMe(mockReq('u1', { bio:'yenibio' }), res);
  assert.equal(res.body.user.bio, 'yenibio');
  assert.equal(res.body.user.name, 'Ad');       // dokunulmadı
  assert.equal(res.body.user.username, 'eski');  // dokunulmadı
});

test('updateMe: alınmış username → 409', async () => {
  prisma.__reset();
  prisma.__seed('user', [
    { id:'u1', email:'a@b.com', password:'x', role:'CLIENT' },
    { id:'u2', email:'c@d.com', password:'x', role:'CLIENT', username:'taken' },
  ]);
  await assert.rejects(updateMe(mockReq('u1', { username:'taken' }), mockRes()), (e)=> e.statusCode===409);
});

test('updateMe: kendi mevcut handle\'ını tekrar set edebilir (409 değil)', async () => {
  prisma.__reset();
  prisma.__seed('user', [{ id:'u1', email:'a@b.com', password:'x', role:'CLIENT', username:'benim' }]);
  const res = mockRes();
  await updateMe(mockReq('u1', { username:'benim', bio:'x' }), res);
  assert.equal(res.body.user.username, 'benim');
});

test('updateMe: geçersiz handle (kısa / boşluklu) → 400', async () => {
  prisma.__reset();
  prisma.__seed('user', [{ id:'u1', email:'a@b.com', password:'x', role:'CLIENT' }]);
  await assert.rejects(updateMe(mockReq('u1', { username:'ab' }), mockRes()), (e)=> e.statusCode===400);
  await assert.rejects(updateMe(mockReq('u1', { username:'has space' }), mockRes()), (e)=> e.statusCode===400);
});

test('updateMe: boş username → null (handle kaldırılır)', async () => {
  prisma.__reset();
  prisma.__seed('user', [{ id:'u1', email:'a@b.com', password:'x', role:'CLIENT', username:'old' }]);
  const res = mockRes();
  await updateMe(mockReq('u1', { username:'' }), res);
  assert.equal(res.body.user.username, null);
});

test('updateMe: bio 160 karakter üstü → 400', async () => {
  prisma.__reset();
  prisma.__seed('user', [{ id:'u1', email:'a@b.com', password:'x', role:'CLIENT' }]);
  await assert.rejects(updateMe(mockReq('u1', { bio:'x'.repeat(161) }), mockRes()), (e)=> e.statusCode===400);
});

test('updateMe: hiç alan gönderilmedi → 400', async () => {
  prisma.__reset();
  prisma.__seed('user', [{ id:'u1', email:'a@b.com', password:'x', role:'CLIENT' }]);
  await assert.rejects(updateMe(mockReq('u1', {}), mockRes()), (e)=> e.statusCode===400);
});
