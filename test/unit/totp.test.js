import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as OTPAuth from 'otpauth';
import {
  generateTotpSecret, buildOtpAuthUrl, verifyTotp, generateBackupCodes, consumeBackupCode,
} from '../../services/auth/totp.js';

test('generateTotpSecret + verifyTotp: doğru token geçer, yanlış geçmez', () => {
  const secret = generateTotpSecret();
  assert.ok(secret.length >= 16);
  // Authenticator'ın üreteceği geçerli token'ı taklit et:
  const token = new OTPAuth.TOTP({ issuer: 'GEO SaaS', label: 'a@b.com', algorithm: 'SHA1', digits: 6, period: 30, secret: OTPAuth.Secret.fromBase32(secret) }).generate();
  assert.equal(verifyTotp(secret, token), true);
  assert.equal(verifyTotp(secret, '000000'), false);
  assert.equal(verifyTotp(secret, 'abc'), false);     // format dışı
  assert.equal(verifyTotp(secret, '12 34 56'.replace(/\d/g, '0')), false);
  assert.equal(verifyTotp('', token), false);
  assert.equal(verifyTotp(secret, null), false);
});

test('buildOtpAuthUrl: geçerli otpauth:// URL', () => {
  const url = buildOtpAuthUrl(generateTotpSecret(), 'user@example.com');
  assert.match(url, /^otpauth:\/\/totp\//);
  assert.match(url, /secret=/);
  assert.match(url, /issuer=GEO/);
});

test('generateBackupCodes: n kod + sha256 hash; düz kod hash değil', () => {
  const { codes, hashes } = generateBackupCodes(8);
  assert.equal(codes.length, 8);
  assert.equal(hashes.length, 8);
  assert.ok(codes.every((c) => /^[0-9a-f]{10}$/.test(c)));
  assert.ok(hashes.every((h) => /^[0-9a-f]{64}$/.test(h))); // sha256 hex
  assert.notEqual(codes[0], hashes[0]);
});

test('consumeBackupCode: doğru kod tüketilir (listeden çıkar); yanlış reddedilir; tek-kullanım', () => {
  const { codes, hashes } = generateBackupCodes(3);
  const r = consumeBackupCode(codes[1], hashes);
  assert.equal(r.ok, true);
  assert.equal(r.hashes.length, 2);                 // bir kod tüketildi
  // tüketilen kod artık geçmez:
  const r2 = consumeBackupCode(codes[1], r.hashes);
  assert.equal(r2.ok, false);
  // yanlış kod:
  assert.equal(consumeBackupCode('deadbeef00', hashes).ok, false);
  // boşluk/büyük-küçük harf toleransı:
  assert.equal(consumeBackupCode(` ${codes[0].toUpperCase()} `, hashes).ok, true);
});
