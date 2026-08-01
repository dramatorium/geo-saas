/**
 * Regresyon: global errorHandler prod'da BEKLENMEYEN hataların ham mesajını
 * istemciye sızdırmamalı.
 *
 * Bulunduğu hâl (2026-08-01, otomatik vardiya): `buildTrace` prod'da stack'i
 * özenle gizliyordu ("hidden in production") ama yanıt gövdesindeki `message`
 * HAM `err.message` idi. İç ayrıntıyı çoğunlukla stack değil MESAJ taşır:
 * Prisma tablo/kolon/kısıt adları, axios'un iç servis adresleri
 * ("connect ECONNREFUSED 10.0.0.5:6379"), dosya yolları. Yani dosyanın kendi
 * belirttiği "avoid leaking internals" niyeti mesaj kapısından deliniyordu.
 *
 * Kural (clientMessage):
 *   - AppError (isOperational)     → kasıtlı kullanıcı metni, aynen döner
 *   - operasyonel değil + 4xx      → istemcinin kendi isteğiyle ilgili, korunur
 *   - operasyonel değil + 5xx      → prod'da GENEL; geliştirmede gerçek mesaj
 */

import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import {
  AppError,
  errorHandler,
  clientMessage,
  GENERIC_SERVER_MESSAGE,
} from '../middleware/errorHandler.js';
import { mockReq, mockRes } from './helpers/http.js';

// Gerçek bir sızıntı örneği: Prisma/altyapı mesajları iç topolojiyi anlatır.
const LEAKY = 'connect ECONNREFUSED 10.0.0.5:6379 — table "User" constraint "User_email_key"';

function runErrorHandler(err) {
  const res = mockRes();
  // errorHandler bilerek console.error'a yazar; test çıktısını kirletmesin.
  mock.method(console, 'error', () => {});
  try {
    errorHandler(err, mockReq({ method: 'GET', originalUrl: '/api/x' }), res, () => {});
  } finally {
    mock.restoreAll();
  }
  return res;
}

test('clientMessage: AppError mesajı her ortamda korunur (kasıtlı kullanıcı metni)', () => {
  const op = new AppError('Geçersiz edge API anahtarı.', 401);
  assert.equal(clientMessage(op, 401, 'production'), 'Geçersiz edge API anahtarı.');
  assert.equal(clientMessage(op, 401, 'development'), 'Geçersiz edge API anahtarı.');
});

test('clientMessage: operasyonel 5xx (AppError) mesajı da korunur', () => {
  const op = new AppError('Ödeme sağlayıcısı yanıt vermedi.', 503);
  assert.equal(clientMessage(op, 503, 'production'), 'Ödeme sağlayıcısı yanıt vermedi.');
});

test('clientMessage: PROD + operasyonel olmayan 5xx → ham mesaj SIZMAZ', () => {
  const boom = new Error(LEAKY);
  const out = clientMessage(boom, 500, 'production');
  assert.equal(out, GENERIC_SERVER_MESSAGE);
  assert.ok(!out.includes('10.0.0.5'), 'iç IP sızmamalı');
  assert.ok(!out.includes('User_email_key'), 'DB kısıt adı sızmamalı');
  assert.ok(!out.includes('ECONNREFUSED'), 'altyapı hatası sızmamalı');
});

test('clientMessage: GELİŞTİRMEDE operasyonel olmayan 5xx gerçek mesajı verir', () => {
  const boom = new Error(LEAKY);
  assert.equal(clientMessage(boom, 500, 'development'), LEAKY);
  assert.equal(clientMessage(boom, 500, 'test'), LEAKY);
});

test('clientMessage: operasyonel olmayan 4xx korunur (ör. bozuk JSON gövdesi)', () => {
  // body-parser'ın SyntaxError'ı: istemcinin kendi isteğiyle ilgili, sunucu içi bilgi taşımaz.
  const badJson = Object.assign(new SyntaxError('Unexpected token } in JSON at position 12'), { statusCode: 400 });
  assert.equal(clientMessage(badJson, 400, 'production'), 'Unexpected token } in JSON at position 12');
});

test('clientMessage: mesajsız hata da genel mesaja düşer (undefined dönmez)', () => {
  assert.equal(clientMessage(new Error(''), 500, 'production'), GENERIC_SERVER_MESSAGE);
  assert.equal(clientMessage(undefined, 500, 'production'), GENERIC_SERVER_MESSAGE);
  assert.equal(clientMessage(null, 500, 'development'), GENERIC_SERVER_MESSAGE);
});

test('errorHandler: yanıt gövdesi clientMessage sonucunu kullanır (bağlantı testi)', () => {
  const op = new AppError('Kayıt bulunamadı.', 404);
  const res = runErrorHandler(op);
  assert.equal(res.statusCode, 404);
  assert.equal(res.body.message, 'Kayıt bulunamadı.');
  assert.equal(res.body.message, clientMessage(op, 404));
  assert.equal(res.body.error, true);
});

test('errorHandler: statusCode yoksa 500 varsayar ve trace şekli korunur', () => {
  const res = runErrorHandler(new Error('boom'));
  assert.equal(res.statusCode, 500);
  assert.equal(res.body.trace.type, 'unexpected');
  assert.ok(Array.isArray(res.body.trace.stack), 'trace.stack dizi kalmalı');
});
