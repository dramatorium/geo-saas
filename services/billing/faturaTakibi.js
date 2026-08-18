/**
 * FATURA TAKİBİ: hangi ödemenin faturası kesildi, hangisi bekliyor.
 *
 * ⚠️⚠️ NEDEN VAR (08-18). Fatura kesmek yasal yükümlülük ama üründe "bu
 *    ödemenin faturası kesildi mi" bilgisi HİÇ yoktu. Ödemeler birikirken
 *    bunu elle takip etmek mümkün değil; atlanan bir fatura sonradan
 *    pahalıya patlar ve geriye dönük kesmek zahmetli.
 *
 * ⚠️⚠️ SAĞLAYICIDAN BAĞIMSIZ, BİLEREK. Fatura bugün FastEntegre panelinden
 *    ELLE kesiliyor olabilir (GİB e-Arşiv Portal yolu SMS imzası istiyor,
 *    yani tam otomasyon zaten mümkün değil), yarın bir entegratörün API'siyle
 *    otomatik kesilir. Bu katman ikisinde de aynı çalışıyor: elle kesimde
 *    operatör işaretliyor, otomatik kesimde çağrı katmanı aynı işlevi
 *    çağırıyor. Sağlayıcı seçimi bu dosyayı değiştirmiyor.
 *
 * ⚠️⚠️ BELGE TÜRÜ TAHMİN EDİLMİYOR. Müşteri e-Fatura mükellefiyse ona e-Arşiv
 *    kesmek GEÇERLİ BELGE ÜRETMEZ. Elimizdeki tek sinyal VKN/TCKN uzunluğu ve
 *    o yalnız "birey mi şirket mi" diyor, mükellefiyeti söylemiyor. Bir şirket
 *    e-Fatura mükellefi de olabilir olmayabilir de. Bu yüzden şirket
 *    müşterilerde tür `BELIRSIZ` kalıyor ve operatöre soruluyor; yanlış tür
 *    kesmektense sormak.
 */

import prisma from '../db/prisma.js';
import logger from '../logger.js';
import { AppError } from '../../middleware/errorHandler.js';

/** TCKN 11, VKN 10 hane. */
const TCKN_UZUNLUK = 11;
const VKN_UZUNLUK = 10;

/**
 * Fatura bilgisinden belge türü ÖNERİSİ.
 *
 * ⚠️⚠️ "ÖNERİ", KARAR DEĞİL. Yalnız bireysel müşteride kesin konuşuyor:
 *    TCKN taşıyan biri e-Fatura mükellefi olamaz, ona e-Arşiv kesilir.
 *    ŞİRKETTE KESİN KONUŞMUYOR: 10 haneli VKN o şirketin e-Fatura sistemine
 *    kayıtlı olduğunu söylemiyor. Kayıtlıysa e-Fatura, değilse e-Arşiv ve bu
 *    ancak GİB mükellef listesinden sorgulanarak bilinir.
 *
 * ⚠️ Burada "şirketse e-Fatura" varsaymak, kayıtlı olmayan her şirkete yanlış
 *    belge kesmek olurdu. Bilmemeyi bilmek, yanlış bilmekten iyi.
 *
 * @returns {'E_ARSIV'|'BELIRSIZ'}
 */
export function belgeTuruOner(billingSnapshot) {
  const kimlik = String(billingSnapshot?.identityNumber || '').trim();
  if (kimlik.length === TCKN_UZUNLUK) return 'E_ARSIV';
  if (kimlik.length === VKN_UZUNLUK) return 'BELIRSIZ';
  return 'BELIRSIZ';
}

/**
 * Ödeme için fatura kaydı açar (yoksa).
 *
 * ⚠️⚠️ YALNIZ ÖDENMİŞ ÖDEMEYE. `PENDING` bir ödemeye fatura kaydı açmak,
 *    tahsil edilmemiş bir satış için fatura beklemek olurdu; `FAILED` için
 *    zaten anlamsız.
 * ⚠️ İDEMPOTENT: kayıt varsa dokunulmuyor. Callback iki kez koşarsa ikinci
 *    çağrı hiçbir şey değiştirmiyor (ödeme başına tek fatura, veritabanı
 *    kısıtıyla da kilitli).
 * ⚠️ HATA YUTULUYOR ve bu bilinçli: fatura kaydı açmak ödeme akışını BOZMAMALI.
 *    Müşterinin planı verildi, parası alındı; burada bir sorun olursa operatör
 *    eksik faturayı listeden görür. Fırlatmak, çalışan bir ödemeyi geri almak
 *    olurdu.
 */
export async function faturaKaydiAc(payment, { db = prisma } = {}) {
  if (!payment?.id || payment.status !== 'PAID') return null;
  try {
    const mevcut = await db.invoice.findUnique({ where: { paymentId: payment.id } });
    if (mevcut) return mevcut;

    const kayit = await db.invoice.create({
      data: {
        paymentId: payment.id,
        workspaceId: payment.workspaceId,
        belgeTuru: belgeTuruOner(payment.billingSnapshot),
        durum: 'BEKLIYOR',
      },
    });
    logger.info('[fatura] kayıt açıldı', {
      paymentId: payment.id, belgeTuru: kayit.belgeTuru,
    });
    return kayit;
  } catch (hata) {
    logger.error('[fatura] kayıt açılamadı (ödeme akışı etkilenmedi)', {
      paymentId: payment.id, error: hata?.message,
    });
    return null;
  }
}

/**
 * Faturası kesilmemiş ödemeler (operatör listesi).
 *
 * ⚠️ ESKİDEN YENİYE sıralı: en uzun bekleyen fatura en üstte. Yeniden eskiye
 *    sıralasaydık, unutulmuş eski bir fatura listenin dibinde kaybolurdu ve
 *    bu listenin var olma sebebi tam olarak onu görmek.
 */
export async function bekleyenFaturalar({ db = prisma, limit = 100 } = {}) {
  const kayitlar = await db.invoice.findMany({
    where: { durum: 'BEKLIYOR' },
    orderBy: { createdAt: 'asc' },
    take: limit,
  });

  /* Ödeme ve fatura bilgisi ayrı okunuyor: sahte istemci iç içe `include`
     desteklemiyor ve bu liste operatör ekranı, N+1 maliyeti önemsiz. */
  const sonuc = [];
  for (const kayit of kayitlar) {
    const odeme = await db.payment.findUnique({ where: { id: kayit.paymentId } });
    if (!odeme) continue;
    sonuc.push({
      faturaId: kayit.id,
      odemeId: odeme.id,
      belgeTuru: kayit.belgeTuru,
      tutar: Number(odeme.amount),
      paraBirimi: odeme.currency || 'TRY',
      paketId: odeme.packageId,
      odemeTarihi: odeme.paidAt || odeme.createdAt,
      musteri: odeme.billingSnapshot || null,
      bekleyenGun: gunFarki(kayit.createdAt),
    });
  }
  return sonuc;
}

function gunFarki(tarih) {
  if (!(tarih instanceof Date)) return null;
  return Math.floor((Date.now() - tarih.getTime()) / (24 * 60 * 60 * 1000));
}

/**
 * Faturayı KESİLDİ olarak işaretler.
 *
 * ⚠️⚠️ FATURA NUMARASI ŞART. Numarasız "kesildi" işareti, faturanın gerçekten
 *    kesildiğini doğrulanamaz kılar: bir uyuşmazlıkta hangi belgeden
 *    bahsettiğimizi söyleyemeyiz. Elle kesimde operatör GİB numarasını
 *    giriyor, otomatik kesimde sağlayıcı döndürüyor.
 * ⚠️⚠️ BELGE TÜRÜ `BELIRSIZ` KALAMAZ. Kesilmiş bir faturanın türü bilinmek
 *    zorunda; bilinmiyorsa zaten kesilmemiştir.
 */
export async function faturaKesildi(
  faturaId,
  { invoiceNumber, belgeTuru, providerRef = null, not = null },
  { db = prisma, simdi = null } = {},
) {
  const an = simdi instanceof Date ? simdi : new Date();
  const numara = String(invoiceNumber || '').trim();
  if (!numara) throw new AppError('Fatura numarası gerekli.', 400);
  if (belgeTuru !== 'E_FATURA' && belgeTuru !== 'E_ARSIV') {
    throw new AppError('Belge türü E_FATURA ya da E_ARSIV olmalı.', 400, { belgeTuru });
  }

  const kayit = await db.invoice.findUnique({ where: { id: faturaId } });
  if (!kayit) throw new AppError('Fatura kaydı bulunamadı.', 404);
  /* İdempotent: zaten kesilmiş faturayı tekrar işaretlemek hata değil, ama
     numarası DEĞİŞTİRİLMİYOR; kesilmiş bir belgenin numarası sabittir. */
  if (kayit.durum === 'KESILDI') return kayit;

  const guncel = await db.invoice.update({
    where: { id: faturaId },
    data: {
      durum: 'KESILDI',
      belgeTuru,
      invoiceNumber: numara,
      providerRef: providerRef ? String(providerRef) : null,
      not: not ? String(not).slice(0, 500) : null,
      issuedAt: an,
      hataMesaji: null,
    },
  });
  logger.info('[fatura] kesildi', { faturaId, belgeTuru, invoiceNumber: numara });
  return guncel;
}

/** Faturayı BAŞARISIZ işaretler (sağlayıcı reddi ya da operatör notu). */
export async function faturaBasarisiz(faturaId, { hataMesaji }, { db = prisma } = {}) {
  const kayit = await db.invoice.findUnique({ where: { id: faturaId } });
  if (!kayit) throw new AppError('Fatura kaydı bulunamadı.', 404);
  /* ⚠️ KESİLMİŞ faturayı başarısız yapmıyoruz: belge var, geri alınması iptal
     işlemidir, başarısızlık değil. */
  if (kayit.durum === 'KESILDI') throw new AppError('Kesilmiş fatura başarısız işaretlenemez.', 409);

  return db.invoice.update({
    where: { id: faturaId },
    data: { durum: 'BASARISIZ', hataMesaji: String(hataMesaji || '').slice(0, 500) || 'Bilinmeyen hata' },
  });
}

export default {
  belgeTuruOner,
  faturaKaydiAc,
  bekleyenFaturalar,
  faturaKesildi,
  faturaBasarisiz,
};
