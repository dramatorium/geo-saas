/**
 * Marka Profili kalıcılığı — AI çıktısının KAPALI DÜNYA kaynağı.
 *
 * ⚠️ Profil "içerik" değil "gerçek" tutar. Buraya yazılan her şey doğrulayıcı
 *    için doğru kabul edilir; bu yüzden yazma yolu tenant-kapsamlı ve kısıtlı.
 *
 * ⚠️ KİLİT ÇÖZME AYRI BİR İŞLEM. Bir alanı kilitlemek ucuz, kilidini açmak
 *    sonuç doğuran bir karardır (o alan artık modele açılır). İkisini aynı
 *    genel `update` çağrısına gömmek, alakasız bir düzenlemenin kilidi sessizce
 *    düşürmesine yol açardı; `setLockedFields` bu yüzden ayrı.
 */

import { Prisma } from '@prisma/client';

import prisma from '../db/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { LOCKABLE_FIELDS } from './placeholders.js';

const MAX_LIST_ITEMS = 50;
const MAX_TEXT = 2000;

function cleanText(value, max = MAX_TEXT) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

function cleanList(value) {
  if (!Array.isArray(value)) return null;
  const list = value
    .filter((item) => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, MAX_LIST_ITEMS);
  return list;
}

/** [{ name, description?, price?, currency?, unit? }] */
function cleanOfferings(value) {
  if (!Array.isArray(value)) return null;
  return value
    .filter((item) => item && typeof item === 'object' && typeof item.name === 'string' && item.name.trim())
    .slice(0, MAX_LIST_ITEMS)
    .map((item) => {
      const out = { name: item.name.trim().slice(0, 200) };
      if (typeof item.description === 'string' && item.description.trim()) out.description = item.description.trim().slice(0, 1000);
      if (item.price !== null && item.price !== undefined && String(item.price).trim()) out.price = String(item.price).trim().slice(0, 60);
      if (typeof item.currency === 'string' && item.currency.trim()) out.currency = item.currency.trim().slice(0, 10);
      if (typeof item.unit === 'string' && item.unit.trim()) out.unit = item.unit.trim().slice(0, 40);
      return out;
    });
}

/** [{ name, issuer?, year? }] */
function cleanCertifications(value) {
  if (!Array.isArray(value)) return null;
  return value
    .filter((item) => item && typeof item === 'object' && typeof item.name === 'string' && item.name.trim())
    .slice(0, MAX_LIST_ITEMS)
    .map((item) => {
      const out = { name: item.name.trim().slice(0, 200) };
      if (typeof item.issuer === 'string' && item.issuer.trim()) out.issuer = item.issuer.trim().slice(0, 200);
      if (Number.isInteger(item.year) && item.year > 1800 && item.year < 2200) out.year = item.year;
      return out;
    });
}

export async function getBrandProfile(tenantId) {
  if (!tenantId) throw new AppError('tenantId zorunlu.', 400);
  return prisma.brandProfile.findFirst({ where: { tenantId } });
}

/**
 * Profili oluşturur ya da günceller.
 *
 * ⚠️ YALNIZ GÖNDERİLEN ALANLAR yazılır (`undefined` = dokunma). `null` ise
 *    alanı gerçekten temizler. İkisini ayırmak şart: kısmi bir form gönderimi
 *    doldurulmamış alanları SİLMEMELİ.
 * ⚠️ `lockedFields` buradan DEĞİŞTİRİLEMEZ (bkz. setLockedFields).
 */
export async function upsertBrandProfile(tenantId, patch = {}) {
  if (!tenantId) throw new AppError('tenantId zorunlu.', 400);

  const data = {};
  const textFields = ['legalName', 'phone', 'email', 'address', 'warrantyTerms', 'deliveryTerms', 'toneOfVoice'];
  for (const field of textFields) {
    if (patch[field] === undefined) continue;
    data[field] = patch[field] === null ? null : cleanText(patch[field]);
  }

  if (patch.foundingYear !== undefined) {
    if (patch.foundingYear === null) data.foundingYear = null;
    else {
      const year = Number(patch.foundingYear);
      if (!Number.isInteger(year) || year < 1800 || year > new Date().getFullYear()) {
        throw new AppError('Kuruluş yılı geçersiz.', 400);
      }
      data.foundingYear = year;
    }
  }

  for (const [field, cleaner] of [
    ['serviceAreas', cleanList],
    ['bannedPhrases', cleanList],
    ['disallowedClaims', cleanList],
  ]) {
    if (patch[field] === undefined) continue;
    data[field] = cleaner(patch[field]) || [];
  }

  /* ⚠️⚠️ AÇIK RIZA, SESSİZ AÇILMA YOK. Köprü kimlik doğrulamasız yayın yapıyor;
     bu yüzden yalnız GERÇEK `true` açar. `'true'`, `1`, `'evet'` gibi yumuşak
     değerler bilerek REDDEDİLİYOR: bir istemcinin yanlış tipi, müşterinin
     iletişim bilgilerini istemeden herkese açardı ve o, geri alınsa bile
     dizinlenmiş olabilecek bir yayın. Kapatma tarafı yumuşak olabilirdi ama
     simetri korunuyor; kapatmak zaten güvenli yön. */
  if (patch.aiFeedEnabled !== undefined) {
    if (typeof patch.aiFeedEnabled !== 'boolean') {
      throw new AppError('aiFeedEnabled true ya da false olmalı.', 400);
    }
    data.aiFeedEnabled = patch.aiFeedEnabled;
  }

  if (patch.offerings !== undefined) {
    // Json? kolonu: boşaltmak için düz null DEĞİL sentinel (gerçek Prisma 500 verir).
    data.offerings = patch.offerings === null ? Prisma.DbNull : (cleanOfferings(patch.offerings) || Prisma.DbNull);
  }
  if (patch.certifications !== undefined) {
    data.certifications = patch.certifications === null ? Prisma.DbNull : (cleanCertifications(patch.certifications) || Prisma.DbNull);
  }

  const existing = await prisma.brandProfile.findFirst({ where: { tenantId } });
  if (existing) {
    if (!Object.keys(data).length) return existing;
    await prisma.brandProfile.updateMany({ where: { id: existing.id, tenantId }, data });
    return prisma.brandProfile.findFirst({ where: { tenantId } });
  }

  return prisma.brandProfile.create({ data: { tenantId, ...data } });
}

/**
 * Kilitli alan listesini yazar. Bilinmeyen alan adı REDDEDİLİR: sessizce
 * yutulsaydı kullanıcı "kilitledim" sanır, alan aslında modele açık kalırdı.
 */
export async function setLockedFields(tenantId, fields = []) {
  if (!tenantId) throw new AppError('tenantId zorunlu.', 400);
  const list = Array.isArray(fields) ? fields : [];
  const unknown = list.filter((f) => !LOCKABLE_FIELDS.includes(f));
  if (unknown.length) {
    throw new AppError(
      `Kilitlenemeyen alan(lar): ${unknown.join(', ')}. İzin verilenler: ${LOCKABLE_FIELDS.join(', ')}.`,
      400
    );
  }
  const unique = [...new Set(list)];

  const existing = await prisma.brandProfile.findFirst({ where: { tenantId } });
  if (!existing) {
    return prisma.brandProfile.create({ data: { tenantId, lockedFields: unique } });
  }
  await prisma.brandProfile.updateMany({ where: { id: existing.id, tenantId }, data: { lockedFields: unique } });
  return prisma.brandProfile.findFirst({ where: { tenantId } });
}

/**
 * Profilin ne kadar dolu olduğu — panelde "AI yazmadan önce şunları doldur"
 * uyarısını beslemek için. Eksik profil = kapalı dünyada daha çok RED.
 */
export function profileCompleteness(profile) {
  const checks = [
    ['legalName', Boolean(profile?.legalName)],
    ['phone', Boolean(profile?.phone)],
    ['email', Boolean(profile?.email)],
    ['address', Boolean(profile?.address)],
    ['serviceAreas', Array.isArray(profile?.serviceAreas) && profile.serviceAreas.length > 0],
    ['offerings', Array.isArray(profile?.offerings) && profile.offerings.length > 0],
    ['foundingYear', Number.isInteger(profile?.foundingYear)],
  ];
  const filled = checks.filter(([, ok]) => ok);
  return {
    percent: Math.round((filled.length / checks.length) * 100),
    missing: checks.filter(([, ok]) => !ok).map(([field]) => field),
    filledCount: filled.length,
    totalCount: checks.length,
  };
}

export default {
  getBrandProfile,
  upsertBrandProfile,
  setLockedFields,
  profileCompleteness,
};
