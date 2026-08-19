import { AppError } from '../../middleware/errorHandler.js';
import { telefonuE164eCevir } from './telefon.js';

function clean(value, max = 240) {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '';
}

export function normalizeBillingProfile(input = {}) {
  const contactName = clean(input.contactName, 120);
  const identityNumber = clean(input.identityNumber, 20);
  /* ⚠️⚠️ KULLANICI `0555…` YAZIYOR, İYZİCO `+90555…` İSTİYOR: dönüşüm BURADA.
     Eskiden sunucu doğrudan E.164 dayatıyordu ve istemci kullanıcının değerini
     onun gözü önünde `+90`lıya çeviriyordu. Türkiye'de kimse telefonunu ülke
     koduyla yazmıyor; alanı kullanıcı adına değiştirmek de yazdığı şeyin kabul
     edilmediği izlenimi veriyordu. Gerekçenin tamamı `telefon.js` başlığında. */
  const gsmNumber = telefonuE164eCevir(clean(input.gsmNumber, 24));
  const address = clean(input.address, 300);
  const city = clean(input.city, 80);
  const country = clean(input.country, 80);
  const zipCode = clean(input.zipCode, 20);

  if (contactName.split(' ').filter(Boolean).length < 2) {
    throw new AppError('Fatura bilgileri için ad ve soyad gerekli.', 400);
  }
  if (!/^\d{10,11}$/.test(identityNumber)) {
    throw new AppError('Geçerli bir TCKN (11 hane) veya VKN (10 hane) gerekli.', 400);
  }
  /* Boş dize = çözülemedi. `telefonuE164eCevir` uydurma yapmıyor: tanımadığı
     bir ulusal yazıma +90 EKLEMİYOR, çünkü o yol yabancı numaraları Türk
     numarasına çevirip 3-D Secure SMS'ini başkasına gönderiyordu (ölçüldü). */
  if (!gsmNumber) {
    throw new AppError('Geçerli bir telefon numarası gerekli (ör. 05551112233). Yurt dışı numarasını ülke koduyla yaz: +447911123456.', 400);
  }
  if (!address || !city || !country || !zipCode) {
    throw new AppError('Fatura adresi, şehir, ülke ve posta kodu gerekli.', 400);
  }

  const parts = contactName.split(' ').filter(Boolean);
  return {
    contactName,
    name: parts[0],
    surname: parts.slice(1).join(' '),
    identityNumber,
    gsmNumber,
    address,
    city,
    country,
    zipCode,
  };
}

export default { normalizeBillingProfile };
