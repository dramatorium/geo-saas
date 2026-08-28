import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as OTPAuth from 'otpauth';
import { createHash } from 'node:crypto';
import {
  generateTotpSecret, buildOtpAuthUrl, verifyTotp, generateBackupCodes, consumeBackupCode,
} from '../../services/auth/totp.js';

test('generateTotpSecret + verifyTotp: doğru token geçer, yanlış geçmez', () => {
  const secret = generateTotpSecret();
  assert.ok(secret.length >= 16);
  // Authenticator'ın üreteceği geçerli token'ı taklit et:
  const token = new OTPAuth.TOTP({ issuer: 'Okami', label: 'a@b.com', algorithm: 'SHA1', digits: 6, period: 30, secret: OTPAuth.Secret.fromBase32(secret) }).generate();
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
  assert.match(url, /issuer=Okami/);
});

test('⚠️⚠️ generateBackupCodes: 80 BİT entropi, sha256 hash, düz kod hash değil', () => {
  const { codes, hashes } = generateBackupCodes(8);
  assert.equal(codes.length, 8);
  assert.equal(hashes.length, 8);
  /* ⚠️⚠️ ENTROPİ İDDİASI, BİÇİM İDDİASI DEĞİL. Eski kod 10 hex karakterdi,
     yani 2^40; bu depoda her yerde kabul edilen tehdit modeli (veritabanı
     sızıntısı) altında o uzay tam olarak taranabiliyordu ve hash TUZSUZ
     olduğu için tek tarama TÜM kullanıcıların kodlarını çözüyordu. Ölçüm:
     tek çekirdek node ile ~117 saat, GPU mertebesinde saniyeler.
     Aynı tabloda refresh token 32 bayt, davet jetonu 24 bayt; yedek kod en
     zayıf sırdı. 20 hex = 80 bit.
     ⚠️ Bu sayıyı DÜŞÜRME. Tireler yalnız okunabilirlik için; entropi
        hexlerin sayısından geliyor. */
  for (const c of codes) {
    const hex = c.replace(/-/g, '');
    assert.match(hex, /^[0-9a-f]{20}$/, `yedek kod 20 hex karakter değil: ${c}`);
    assert.match(c, /^[0-9a-f]{5}(-[0-9a-f]{5}){3}$/, `yedek kod beşerli gruplanmamış: ${c}`);
  }
  assert.equal(new Set(codes).size, 8, 'kodlar benzersiz değil');
  assert.ok(hashes.every((h) => /^[0-9a-f]{64}$/.test(h))); // sha256 hex
  assert.notEqual(codes[0], hashes[0]);
});

test('⚠️ yedek kod: tire, boşluk ve BÜYÜK HARF kabul ediliyor', () => {
  /* Kullanıcı kodu elle yazıyor. Gösterim tireli olduğu için tiresiz de
     tireli de çalışmak zorunda; aksi hâlde 2FA'sını kaybeden kullanıcı
     doğru kodu yazıp reddediliyor. */
  const { codes, hashes } = generateBackupCodes(3);
  assert.equal(consumeBackupCode(codes[0], hashes).ok, true);
  assert.equal(consumeBackupCode(codes[1].replace(/-/g, ''), hashes).ok, true);
  assert.equal(consumeBackupCode(codes[2].toUpperCase(), hashes).ok, true);
  assert.equal(consumeBackupCode(` ${codes[0]} `, hashes).ok, true);
});

test('⚠️⚠️ ESKİ (08-28 öncesi) 10 hex kodlar hâlâ tüketilebiliyor', () => {
  /* Depoda duran hash'ler eski biçimde üretilmişti. Normalleştirme kuralı
     değişirken onları geçersizleştirmek, 2FA'sı açık kullanıcıyı yedeksiz
     bırakırdı. Eski kodlar zorla iptal edilecekse bu ÜRÜN KARARI ve ayrı
     bir iş; sessizce olmamalı. */
  const eskiKod = '463ca7fa4f';
  const eskiHash = createHash('sha256').update(eskiKod).digest('hex');
  assert.equal(consumeBackupCode(eskiKod, [eskiHash]).ok, true);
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
