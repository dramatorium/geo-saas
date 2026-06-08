import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeBillingProfile } from '../../services/payments/billingProfile.js';

const valid = {
  contactName: 'Ada Lovelace',
  identityNumber: '12345678901',
  gsmNumber: '+90 (555) 111 22 33',
  address: 'Örnek Mah. Test Sok. No: 1',
  city: 'İstanbul',
  country: 'Turkey',
  zipCode: '34000',
};

test('billing profile normalizes real buyer and invoice fields', () => {
  const profile = normalizeBillingProfile(valid);
  assert.equal(profile.name, 'Ada');
  assert.equal(profile.surname, 'Lovelace');
  assert.equal(profile.gsmNumber, '+905551112233');
  assert.equal(profile.identityNumber, '12345678901');
});

test('billing profile rejects missing or placeholder-quality required fields', () => {
  assert.throws(() => normalizeBillingProfile({}), /ad ve soyad/);
  assert.throws(() => normalizeBillingProfile({ ...valid, identityNumber: '111' }), /TCKN/);
  assert.throws(() => normalizeBillingProfile({ ...valid, gsmNumber: '5551112233' }), /ülke koduyla/);
  assert.throws(() => normalizeBillingProfile({ ...valid, address: '' }), /Fatura adresi/);
});
