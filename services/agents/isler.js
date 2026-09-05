/**
 * AJAN İŞ KAYIT DEFTERİ: manifest adını GERÇEK işe bağlar.
 *
 * ⚠️⚠️ NEDEN AYRI DOSYA. `ajaniKosur` işi bir FONKSİYON olarak alıyor
 *    (`calistir`) ve fonksiyon kuyruğa serileştirilemez. Kuyruktan çıkan iş
 *    yalnız bir AD taşıyor; o adı koda çeviren yer burası.
 *
 * ⚠️⚠️ MANİFEST SÖZLEŞME, BU DOSYA UYGULAMA. İkisi AYRI kalmalı: manifest
 *    "bu ajan ne yapabilir, ne kadar harcayabilir, onay ister mi" diyor ve
 *    güvenlik sınırı; burası "o iş hangi fonksiyon" diyor. Manifesti olmayan
 *    bir iş çalıştırılamaz (aşağıdaki kapı) ve işi olmayan bir manifest de
 *    kuyruğa alınamaz (nöbetçi).
 *
 * ⚠️ `icerik-yayini` BURADA YOK, bilerek: manifesti tanımlı ama üretimde
 *    çağıranı yok (otomatik yayın kararı bekliyor). İşi olmayan manifest
 *    kuyruğa alınmaya çalışılırsa AÇIK bir hata veriyor, sessizce hiçbir şey
 *    yapmıyor.
 */

import prisma from '../db/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { refreshTenantFaqs } from '../boost/faqGenerator.js';

/**
 * Ad -> iş. Her iş DÜZ bir girdi nesnesi alıyor (`{ tenantId, ...girdi }`) ve
 * manifestin `ciktiSemasi`na uyan bir sonuç döndürüyor.
 * Kota/plan kapıları işin KENDİ içinde (bu depoda kural: kapı üretenin içinde).
 */
export const ISLER = Object.freeze({
  /**
   * ⚠️⚠️ İŞ, MANİFESTİN BEYAN ETTİĞİ ŞEKLE UYARLIYOR. `refreshTenantFaqs` bir
   *    DİZİ döndürüyor; manifest ise `{ sssSayisi, degisti }` beyan ediyor ve
   *    koşum çıktıyı o şemaya göre doğruluyor. Uyarlamayı burada yapmak,
   *    servisin imzasını ajan sözleşmesine göre eğip bükmekten iyi: aynı servisi
   *    boost akışı da çağırıyor.
   *
   * ⚠️⚠️ `null` DÖNÜŞÜ "0 SSS" DEĞİL. `refreshTenantFaqs` hatayı yutup `null`
   *    dönüyor (bilinçli degrade). Bunu `sssSayisi: 0`a çevirmek "tazeledik,
   *    hiç soru çıkmadı" demek olurdu; oysa gerçek "ölçemedik". Bu yüzden
   *    degrade işaretli bir hata fırlatılıyor ve koşum DEGRADED oluyor.
   */
  'sss-tazeleme': async ({ tenantId }) => {
    const oncekiSayi = await sssSayisiniOku(tenantId);
    const faqs = await refreshTenantFaqs(tenantId);
    if (faqs === null) {
      const e = new Error('SSS tazelenemedi (site metni ya da model erişilemedi)');
      e.kod = 'FAQ_DEGRADED';
      e.degrade = true;
      throw e;
    }
    return { sssSayisi: faqs.length, degisti: faqs.length !== oncekiSayi };
  },
});

/** Tazeleme öncesi SSS sayısı; `degisti` iddiası bunun üzerine kuruluyor. */
async function sssSayisiniOku(tenantId) {
  const t = await prisma.tenant.findUnique({ where: { id: tenantId } });
  return Array.isArray(t?.faqItems) ? t.faqItems.length : 0;
}

/** İşi getirir; olmayan ad sessizce geçmez. */
export function isAl(ajanAdi) {
  const is = ISLER[ajanAdi];
  if (typeof is !== 'function') {
    throw new AppError(`Bu otomatik işin uygulaması yok: ${ajanAdi}`, 400, {
      code: 'AGENT_WORK_MISSING',
    });
  }
  return is;
}

/** Kuyruğa alınabilir mi (manifest + iş birlikte var mı). */
export function calistirilabilir(ajanAdi) {
  return typeof ISLER[ajanAdi] === 'function';
}

export default { ISLER, isAl, calistirilabilir };
