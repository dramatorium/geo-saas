/**
 * VEKTÖREL BİLGİ KATMANI — anlamsal arama.
 *
 * ⚠️⚠️ HER SORGU KİRACIYA KAPALI. Aday satırlar `where: { tenantId }` ile
 *    çekiliyor; benzerlik hesabı bundan SONRA yapılıyor. Ters sırası (önce
 *    hesapla, sonra süz) çok-kiracılı bir üründe en yüksek etkili hata sınıfı.
 *
 * ⚠️⚠️ "SONUÇ YOK" İLE "ÖLÇEMEDİK" AYRI. Gömme servisi kapalıyken boş liste
 *    dönmek, kullanıcıya "böyle bir bilgi yok" demektir; oysa bilgi duruyor,
 *    yalnız soruyu vektöre çeviremedik. O durumda `durum: 'DEGRADED'`.
 */

import prisma from '../db/prisma.js';
import { gommeUret } from '../analytics/pythonBridge.js';
import { enBenzerler } from './kosinus.js';

export const DURUMLAR = Object.freeze({ TAMAM: 'TAMAM', DEGRADED: 'DEGRADED', INDEKS_YOK: 'INDEKS_YOK' });

/** Varsayılan alaka eşiği. Altındaki satır sonuç sayılmıyor. */
export const ESIK = 0.35;
/** Tek aramada değerlendirilen en fazla aday (bellek tavanı). */
export const ADAY_TAVANI = 2000;

/**
 * Kiracının bilgi katmanında anlamsal arama.
 *
 * @param {{tenantId, soru, limit?, esik?, kaynaklar?, db?, gomFn?}} p
 */
export async function bilgiAra({
  tenantId, soru, limit = 8, esik = ESIK, kaynaklar = null, db = prisma, gomFn = gommeUret,
} = {}) {
  if (!tenantId) throw new Error('bilgiAra: tenantId zorunlu');
  if (typeof soru !== 'string' || !soru.trim()) {
    return { durum: DURUMLAR.TAMAM, sonuclar: [], not: 'boş soru' };
  }

  const nerede = { tenantId };
  if (Array.isArray(kaynaklar) && kaynaklar.length) nerede.kaynak = { in: kaynaklar };

  const adaylar = await db.knowledgeChunk.findMany({ where: nerede, take: ADAY_TAVANI });
  if (!adaylar.length) {
    return {
      durum: DURUMLAR.INDEKS_YOK,
      sonuclar: [],
      not: 'Bu marka için bilgi katmanı henüz kurulmadı; arama yapılmadı.',
    };
  }

  const gomme = await gomFn([soru.trim()], { temizleHtml: false });
  if (!gomme || gomme.degrade || !Array.isArray(gomme.vektorler) || !gomme.vektorler[0]) {
    return {
      durum: DURUMLAR.DEGRADED,
      sonuclar: [],
      not: 'Soru vektöre çevrilemedi; sonuç YOK demek değil, ÖLÇEMEDİK demek.',
      hata: gomme?.hata || null,
    };
  }

  /* ⚠️ SORGU VEKTÖRÜNÜN MODELİ, İNDEKSİN MODELİYLE EŞLEŞMELİ. Eşleşmeyen
     satırlar `uzayDisi` olarak sayılıyor ve sonuca girmiyor; sayı dışarı
     veriliyor ki yeniden gömme gerektiği görülebilsin. */
  const { sonuclar, uzayDisi, olculemeyen } = enBenzerler(gomme.vektorler[0], adaylar, {
    model: gomme.model,
    esik,
    limit,
  });

  return {
    durum: uzayDisi ? DURUMLAR.DEGRADED : DURUMLAR.TAMAM,
    model: gomme.model,
    adaySayisi: adaylar.length,
    uzayDisi,
    olculemeyen,
    sonuclar: sonuclar.map((s) => ({
      id: s.id,
      kaynak: s.kaynak,
      kaynakId: s.kaynakId,
      baslik: s.baslik,
      metin: s.metin,
      benzerlik: Number(s.benzerlik.toFixed(4)),
    })),
    not: uzayDisi
      ? `${uzayDisi} satır farklı bir modelle gömülmüş; yeniden indekslenene kadar aramaya girmiyor.`
      : null,
  };
}

export default { bilgiAra, DURUMLAR, ESIK };
