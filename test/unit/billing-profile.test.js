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
  assert.throws(() => normalizeBillingProfile({ ...valid, address: '' }), /Fatura adresi/);
});

/* ─────────── TELEFON: KULLANICI 0 İLE YAZAR, İYZİCO +90 ALIR ───────────
   ⚠️⚠️ SÖZLEŞME 08-19'DA DEĞİŞTİ (kullanıcının açık isteği): `+90` artık
      ZORUNLU DEĞİL. Bu blok eskiden `5551112233`ün REDDEDİLDİĞİNİ sınıyordu;
      o kural Türkiye'de kimsenin telefonunu ülke koduyla yazmadığı ölçümüyle
      düştü. Dönüşüm kaldırılmadı, YERİ değişti: iyzico `gsmNumber`ı ülke
      koduyla istiyor, çeviriyi sunucu sınırda yapıyor. */

test('⚠️⚠️ 0 ile yazılan TÜRK numarası kabul ediliyor ve E.164`e çevriliyor', () => {
  for (const [ham, beklenen] of Object.entries({
    '05551112233': '+905551112233',
    '0555 111 22 33': '+905551112233',
    '(0555) 111-22-33': '+905551112233',
    '5551112233': '+905551112233',      // baştaki 0 unutulmuş
    '905551112233': '+905551112233',
    '00905551112233': '+905551112233',  // uluslararası 00 öneki
    '+905551112233': '+905551112233',
    '0212 555 12 34': '+902125551234',  // sabit hat
    '0850 123 45 67': '+908501234567',  // kurumsal
  })) {
    assert.equal(normalizeBillingProfile({ ...valid, gsmNumber: ham }).gsmNumber, beklenen, `"${ham}" yanlış çevrildi`);
  }
});

test('yurt dışı numarası ülke koduyla geçiyor, dokunulmuyor', () => {
  assert.equal(normalizeBillingProfile({ ...valid, gsmNumber: '+447911123456' }).gsmNumber, '+447911123456');
});

test('⚠️⚠️ yabancı ULUSAL yazıma uydurma +90 EKLENMİYOR, reddediliyor', () => {
  /* Ölçülmüş gerekçe: gevşek bir "10 hane" kuralı `2025550123` (US),
     `07911123456` (UK) ve `01701234567` (DE) değerlerini +90 alıp GERÇEKTEN
     var olabilecek Türk numaralarına çeviriyordu. Bedeli yalnız yanlış fatura
     değil, 3-D Secure SMS'inin BAŞKASINA gitmesi. */
  for (const ham of ['2025550123', '07911 123456', '0170 1234567', '8 916 123 45 67', '06 12 34 56 78', '3331234567']) {
    assert.throws(
      () => normalizeBillingProfile({ ...valid, gsmNumber: ham }),
      /Geçerli bir telefon/,
      `"${ham}" kabul edildi: uydurma ülke kodu yanlış numara üretir`,
    );
  }
  assert.throws(() => normalizeBillingProfile({ ...valid, gsmNumber: '' }), /Geçerli bir telefon/);
  assert.throws(() => normalizeBillingProfile({ ...valid, gsmNumber: 'abc' }), /Geçerli bir telefon/);
});

test('hata mesajı 0 ile yazımı ÖRNEKLİYOR (kullanıcı ne yazacağını görsün)', () => {
  /* Mesaj "ülke koduyla gir" derse kullanıcı yine +90 yazar; sözleşmenin
     değiştiğini söyleyen tek yer bu cümle. */
  try {
    normalizeBillingProfile({ ...valid, gsmNumber: 'abc' });
    assert.fail('hata fırlatılmadı');
  } catch (err) {
    assert.match(err.message, /05551112233/, 'hata mesajı 0 ile yazımı örneklemiyor');
  }
});
