/**
 * `gscConnect` state çerezini gerçekten yazıyor mu? (mutlu yol)
 *
 * ⚠️⚠️ AYRI DOSYA, ÇÜNKÜ ORTAM FARKLI. `gscConnect`in bu dalı yalnız OAuth
 *    anahtarları VARKEN çalışıyor; aynı anahtarlar açıkken
 *    `test/oauth-state-tarayici-bagi.test.js`teki callback testi 503 yerine
 *    gerçek Google token ucuna gitmeye çalışırdı (ağ). İki ortam bir dosyada
 *    yaşayamıyor.
 * ⚠️ Anahtarlar `test/setup.js`e KONMUYOR: beş GSC testi "testte
 *    yapılandırılmamış" olmasına dayanıyor, global açmak onları sahte-kırmızıya
 *    çevirirdi (ölçüldü).
 * ⚠️ `await import` STATİK import'la karıştırılamaz: statik olanlar hoist
 *    edilip aşağıdaki iki satırdan önce koşar, `config/env.js` bir kez okunup
 *    donduruluyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

process.env.GOOGLE_OAUTH_CLIENT_ID = 'test-google-client-id';
process.env.GOOGLE_OAUTH_CLIENT_SECRET = 'test-google-client-secret';

const { default: env } = await import('../config/env.js');
const { gscConnect } = await import('../controllers/gscController.js');
const { nonceOzeti } = await import('../services/auth/oauthState.js');

test('⚠️⚠️ `connect` çerezi YAZIYOR ve state`teki ÖZET onunla eşleşiyor', async () => {
  /* Bu iddia bağın diğer ucu: callback tarafı doğru çalışsa bile `connect`
     çerezi yazmazsa hiçbir bağlantı kurulamaz (her deneme reddedilir). */
  const res = {
    cerezler: [], body: null,
    status() { return this; },
    json(b) { this.body = b; return this; },
    append(_a, d) { this.cerezler.push(d); },
  };
  await gscConnect({ params: { tenantId: 't1' }, user: { sub: 'u1' } }, res);

  /* ⚠️ Ad artık state'in `jti`siyle sonekli (`okami_gsc_state_<jti>`): iki
     sekmede aynı anda başlatılan iki bağlantı birbirinin çerezini ezmesin
     (gerekçe `services/auth/oauthState.js` → `cerezAdi`). */
  const satir = res.cerezler.find((c) => c.startsWith('okami_gsc_state'));
  assert.ok(satir, 'state çerezi yazılmadı: bağlantı akışı hiç tamamlanamazdı');
  assert.match(satir, /Path=\/api\/v1\/gsc\/oauth\/callback/);
  assert.match(satir, /HttpOnly/);
  assert.match(satir, /SameSite=Lax/);

  const nonce = decodeURIComponent(satir.split(';')[0].split('=')[1]);
  const state = new URL(res.body.consentUrl).searchParams.get('state');
  const claims = jwt.verify(state, env.JWT_SECRET);
  assert.ok(claims.jti, 'state `jti` taşımıyor: çerez adı türetilemez');
  assert.ok(satir.startsWith(`okami_gsc_state_${claims.jti}=`), `çerez adı state ile eşleşmiyor: ${satir.split(';')[0]}`);
  assert.equal(claims.nonce, nonceOzeti(nonce), 'state`teki özet çerezle eşleşmiyor');
  assert.notEqual(claims.nonce, nonce, '⚠️ ham nonce state`e girmiş: bağ tek yönlü kırılır');
  assert.equal(claims.purpose, 'gsc-oauth');
  assert.equal(claims.tenantId, 't1');
});

test('her `connect` YENİ nonce üretiyor (state tekrar oynatılamıyor)', async () => {
  const yaz = async () => {
    const res = { cerezler: [], status() { return this; }, json(b) { this.body = b; return this; }, append(_a, d) { this.cerezler.push(d); } };
    await gscConnect({ params: { tenantId: 't1' }, user: { sub: 'u1' } }, res);
    return res.cerezler[0];
  };
  assert.notEqual(await yaz(), await yaz());
});
