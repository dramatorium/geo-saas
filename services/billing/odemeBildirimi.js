/**
 * ÖDEME ONAY E-POSTASI.
 *
 * ⚠️⚠️ NEDEN VAR (08-18). Ödeme başarılı olduğunda müşteriye HİÇBİR ŞEY
 *    gitmiyordu. Teşekkür sayfası tutarı gösteriyor ama tek kullanımlık ve
 *    15 dakikalık bir jetonla açılıyor: sekme kapanınca müşterinin elinde
 *    yazılı hiçbir şey kalmıyordu. ₺9.000 ödeyip belge alamamak destek
 *    yazışması üretir.
 *
 * ⚠️⚠️ HATA YUTULUYOR VE BU ŞART. E-posta gönderimi ödeme akışının parçası
 *    DEĞİL: para alındı, plan verildi. SMTP tökezlediği için fırlatmak,
 *    çalışan bir ödemeyi geri almak olurdu. Aynı kural fatura kaydında da var
 *    (`faturaTakibi.faturaKaydiAc`).
 *
 * ⚠️ BU BİR FATURA DEĞİL. Fatura ayrı bir yasal belge ve elle kesiliyor;
 *    e-posta metni bunu açıkça söylüyor.
 */

import prisma from '../db/prisma.js';
import logger from '../logger.js';
import env from '../../config/env.js';
/* ⚠️ `sendRawEmail`, `sendEmail` DEĞİL. `sendEmail` gövdeyi KOŞULSUZ
   `renderAuthEmail`den geçiriyor, yani ödeme onayı sessizce "Okami bildirimi"
   şablonuna dönüşürdü. `sendRawEmail` hazır gövde alıyor ve aynı "asla
   fırlatma" sözleşmesini taşıyor; pilot haftalık raporu da onu kullanıyor.
   ⚠️ İlk yazımda `buildMailOptions`a hazır-gövde dalı eklemiştim; gereksizdi,
      bu işlev zaten vardı. Aynı işi iki yerden yapan bir yol açmamak için
      geri alındı. */
import { sendRawEmail } from '../mailer.js';
import { renderOdemeOnayEmail, renderDenemeBasladiEmail } from '../email/templates.js';
import { getAnyPackage } from '../../config/plans.js';

/** Panelin faturalandırma ekranı (e-postadaki düğme). */
function panelLinki() {
  const taban = String(env.AUTH_PUBLIC_BASE_URL || '').replace(/\/$/, '');
  return taban ? `${taban}/billing` : null;
}

/** Tutarı e-postada gösterilecek biçime çevirir. */
export function tutarYazisi(amount, currency = 'TRY') {
  const sayi = Number(amount);
  if (!Number.isFinite(sayi)) return null;
  const bicim = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 }).format(sayi);
  return currency === 'TRY' ? `₺${bicim}` : `${bicim} ${currency}`;
}

/** Tarihi e-postada gösterilecek biçime çevirir. */
export function tarihYazisi(tarih) {
  const d = tarih instanceof Date ? tarih : new Date(tarih);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat('tr-TR', { dateStyle: 'long' }).format(d);
}

/**
 * Ödeme onayını müşteriye gönderir.
 *
 * ⚠️⚠️ ALICI ÖDEMENİN WORKSPACE'İNDEN BULUNUYOR, gövdeden değil. Ödeme
 *    kaydında e-posta yok; workspace'in kullanıcısına gidiyor. Birden çok
 *    kullanıcı varsa EN ESKİSİ (hesabı açan) seçiliyor: ödeme bildirimi
 *    hesap sahibini ilgilendiriyor, sonradan davet edilmiş bir ekip üyesini
 *    değil.
 *
 * ⚠️ YALNIZ ÖDENMİŞ ödemeye. `PENDING`/`FAILED` için bildirim göndermek,
 *    alınmamış bir parayı alınmış gibi duyurmak olurdu.
 *
 * ⚠️ `yenileme` AYRI CÜMLE KURUYOR: aboneliğini unutmuş müşteriye yalnız
 *    "ödemeniz alındı" demek yetmiyor, paranın NEDEN çekildiğini söylemek
 *    gerekiyor; söylemezsek itiraz ve iade talebi üretir.
 *
 * @returns {Promise<{gonderildi:boolean, sebep?:string}>}
 */
export async function odemeOnayiGonder(payment, { yenileme = false, db = prisma } = {}) {
  if (!payment?.id || payment.status !== 'PAID') {
    return { gonderildi: false, sebep: 'odenmemis' };
  }
  try {
    const kullanici = await db.user.findFirst({
      where: { workspaceId: payment.workspaceId },
      orderBy: { createdAt: 'asc' },
    });
    if (!kullanici?.email) {
      logger.warn('[odeme-bildirim] alıcı bulunamadı', { paymentId: payment.id });
      return { gonderildi: false, sebep: 'alici-yok' };
    }

    const paket = getAnyPackage(payment.packageId);
    const icerik = renderOdemeOnayEmail({
      /* ⚠️ Paket ADI katalogtan, kimliğinden DEĞİL: müşteri
         "seo-danismanlik" değil "SEO Paketi" satın aldı. Katalogda
         yoksa kimliğe düşüyoruz, hiç yazmamaktan iyi. */
      paketAdi: paket?.name || payment.packageId,
      tutarYazi: tutarYazisi(payment.amount, payment.currency),
      tarihYazi: tarihYazisi(payment.paidAt || payment.createdAt),
      odemeKimligi: payment.id,
      panelLinki: panelLinki(),
      yenileme,
    });

    await sendRawEmail({
      to: kullanici.email,
      subject: icerik.subject,
      text: icerik.text,
      html: icerik.html,
      purpose: 'payment-receipt',
    });

    logger.info('[odeme-bildirim] gönderildi', {
      paymentId: payment.id, to: kullanici.email, yenileme,
    });
    return { gonderildi: true };
  } catch (hata) {
    /* Ödeme akışı ETKİLENMİYOR: para alındı, plan verildi. */
    logger.error('[odeme-bildirim] gönderilemedi (ödeme akışı etkilenmedi)', {
      paymentId: payment.id, error: hata?.message,
    });
    return { gonderildi: false, sebep: 'hata' };
  }
}

/**
 * DENEME BAŞLADI BİLDİRİMİ (2026-09-19).
 *
 * ⚠️⚠️ `odemeOnayiGonder` BURADA KULLANILAMAZ: o işlev `status !== 'PAID'`
 *    olan satırda hiçbir şey göndermiyor (bilerek, "alınmamış parayı alınmış
 *    gibi duyurmamak" için) ve gövdesi "Ödemeniz alındı" diyor. Deneme
 *    satırının durumu `TRIAL`, yani o kapıdan geçmez ve geçse bile yanlış
 *    cümleyi kurar.
 *
 * ⚠️ AYNI SÖZLEŞME: hata YUTULUYOR. Abonelik başladı, plan verildi; SMTP
 *    tökezledi diye çalışan bir akışı geri almak olmaz.
 *
 * ⚠️ Alıcı workspace'in EN ESKİ kullanıcısı (hesap sahibi), kardeş işlevle
 *    aynı kural: sonradan davet edilen ekip üyesini ilgilendirmiyor.
 *
 * @param payment `TRIAL` durumundaki ödeme satırı
 * @param trialEndsAt ilk çekimin yapılacağı an (Date | null)
 */
export async function denemeBasladiBildir(payment, trialEndsAt, { db = prisma } = {}) {
  if (!payment?.id || payment.status !== 'TRIAL') {
    return { gonderildi: false, sebep: 'deneme-degil' };
  }
  try {
    const kullanici = await db.user.findFirst({
      where: { workspaceId: payment.workspaceId },
      orderBy: { createdAt: 'asc' },
    });
    if (!kullanici?.email) {
      logger.warn('[deneme-bildirim] alıcı bulunamadı', { paymentId: payment.id });
      return { gonderildi: false, sebep: 'alici-yok' };
    }

    const paket = getAnyPackage(payment.packageId);
    /* ⚠️ Gün sayısı TARİHTEN türetiliyor, sabitten değil: deneme süresi
       iyzico'daki planda tanımlı ve orada değişebilir. Yukarı yuvarlanıyor,
       müşteriye 6,4 günü "6 gün" diye söylemek eksik bilgilendirme olur. */
    const gun = trialEndsAt
      ? Math.max(1, Math.ceil((new Date(trialEndsAt).getTime() - Date.now()) / 86400000))
      : null;

    const icerik = renderDenemeBasladiEmail({
      paketAdi: paket?.name || payment.packageId,
      tutarYazi: tutarYazisi(payment.amount, payment.currency),
      ilkCekimYazi: trialEndsAt ? tarihYazisi(trialEndsAt) : null,
      denemeGunu: gun,
      panelLinki: panelLinki(),
    });

    await sendRawEmail({
      to: kullanici.email,
      subject: icerik.subject,
      text: icerik.text,
      html: icerik.html,
      purpose: 'trial-started',
    });

    logger.info('[deneme-bildirim] gönderildi', {
      paymentId: payment.id, to: kullanici.email, trialEndsAt,
    });
    return { gonderildi: true };
  } catch (hata) {
    logger.error('[deneme-bildirim] gönderilemedi (abonelik akışı etkilenmedi)', {
      paymentId: payment.id, error: hata?.message,
    });
    return { gonderildi: false, sebep: 'hata' };
  }
}

export default { odemeOnayiGonder, denemeBasladiBildir, tutarYazisi, tarihYazisi };
