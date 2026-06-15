import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isValidMeasurementId, buildGa4Payload, forwardEvent, maybeForwardGa4 } from '../../services/attribution/ga4Forward.js';

test('isValidMeasurementId: G-XXXX kabul, UA/boş ret', () => {
  assert.equal(isValidMeasurementId('G-ABC1234'), true);
  assert.equal(isValidMeasurementId('UA-12345-1'), false);
  assert.equal(isValidMeasurementId(''), false);
  assert.equal(isValidMeasurementId('G-'), false);
});

test('buildGa4Payload: client_id + event + boş/null param temizlenir', () => {
  const p = buildGa4Payload('cid-1', 'ai_referral', { engine: 'chatgpt', page_path: '/x', value: null, empty: '' });
  assert.equal(p.client_id, 'cid-1');
  assert.equal(p.events[0].name, 'ai_referral');
  assert.equal(p.events[0].params.engine, 'chatgpt');
  assert.ok(!('value' in p.events[0].params)); // null elendi
  assert.ok(!('empty' in p.events[0].params)); // '' elendi
  assert.ok(buildGa4Payload(null, 'e', {}).client_id); // client_id boşsa üretilir
});

test('forwardEvent: enjekte fetch ile gönderir; yapılandırma yoksa/hata → sent false', async () => {
  let captured = null;
  const okFetch = async (url, body) => { captured = { url, body }; return { status: 204 }; };
  const ok = await forwardEvent({ measurementId: 'G-ABC1234', apiSecret: 'sek', eventName: 'ai_conversion', params: { type: 'form' }, fetchFn: okFetch });
  assert.equal(ok.sent, true);
  assert.match(captured.url, /measurement_id=G-ABC1234/);
  assert.match(captured.url, /api_secret=sek/);
  assert.equal(captured.body.events[0].name, 'ai_conversion');

  assert.equal((await forwardEvent({ measurementId: 'UA-1', apiSecret: 's', eventName: 'e' })).sent, false); // geçersiz id
  assert.equal((await forwardEvent({ measurementId: 'G-ABC1234', apiSecret: '', eventName: 'e' })).sent, false); // secret yok
  const bad = await forwardEvent({ measurementId: 'G-ABC1234', apiSecret: 's', eventName: 'e', fetchFn: async () => { throw new Error('net'); } });
  assert.equal(bad.sent, false); // ağ hatası yutulur
});

test('maybeForwardGa4: tenant yapılandırılmamışsa sent false (fırlatmaz)', async () => {
  const stub = { tenant: { findUnique: async () => ({ ga4MeasurementId: null, ga4ApiSecretEnc: null }) } };
  assert.deepEqual(await maybeForwardGa4('t1', 'ai_referral', {}, { prismaClient: stub }), { sent: false, reason: 'not_configured' });
  const noTenant = { tenant: { findUnique: async () => null } };
  assert.equal((await maybeForwardGa4('t1', 'ai_referral', {}, { prismaClient: noTenant })).sent, false);
});
