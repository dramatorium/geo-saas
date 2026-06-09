/**
 * secretBox (AES-256-GCM) — GSC refresh token'larını DB'de şifreli saklamak için.
 * Anahtar parametreli olduğundan env'siz test edilir.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encryptSecret, decryptSecret, isEncryptionConfigured } from '../../services/crypto/secretBox.js';

const KEY = 'unit-test-encryption-key-please-change';

test('encrypt → decrypt round-trip aynı düz metni verir', () => {
  const plain = '1//refresh-token-ABCdef.0123456789';
  const packed = encryptSecret(plain, KEY);
  assert.match(packed, /^v1:/);
  assert.equal(decryptSecret(packed, KEY), plain);
});

test('aynı düz metin her seferinde farklı ciphertext (rastgele IV)', () => {
  const a = encryptSecret('same', KEY);
  const b = encryptSecret('same', KEY);
  assert.notEqual(a, b);
  assert.equal(decryptSecret(a, KEY), 'same');
  assert.equal(decryptSecret(b, KEY), 'same');
});

test('oynanmış paket çözülürken hata verir (GCM auth tag)', () => {
  const packed = encryptSecret('secret', KEY);
  const parts = packed.split(':');
  // ciphertext'in son baytını boz
  const ct = Buffer.from(parts[3], 'base64');
  ct[ct.length - 1] ^= 0xff;
  const tampered = [parts[0], parts[1], parts[2], ct.toString('base64')].join(':');
  assert.throws(() => decryptSecret(tampered, KEY));
});

test('yanlış anahtar çözemez', () => {
  const packed = encryptSecret('secret', KEY);
  assert.throws(() => decryptSecret(packed, 'baska-anahtar'));
});

test('geçersiz paket biçimi reddedilir', () => {
  assert.throws(() => decryptSecret('not-a-packet', KEY), /geçersiz paket/);
  assert.throws(() => decryptSecret('', KEY), /geçersiz paket/);
});

test('anahtar yoksa şifreleme hata verir', () => {
  assert.throws(() => encryptSecret('x', ''), /anahtar/);
});

test('isEncryptionConfigured testte false (GSC_TOKEN_ENC_KEY ayarlı değil)', () => {
  assert.equal(isEncryptionConfigured(), false);
});
