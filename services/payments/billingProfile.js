import { AppError } from '../../middleware/errorHandler.js';

function clean(value, max = 240) {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '';
}

export function normalizeBillingProfile(input = {}) {
  const contactName = clean(input.contactName, 120);
  const identityNumber = clean(input.identityNumber, 20);
  const gsmNumber = clean(input.gsmNumber, 20).replace(/[\s()-]/g, '');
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
  if (!/^\+[1-9]\d{9,14}$/.test(gsmNumber)) {
    throw new AppError('Telefon numarası ülke koduyla girilmeli (ör. +905551112233).', 400);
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
