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

import { AppError } from '../../middleware/errorHandler.js';
import { refreshTenantFaqs } from '../boost/faqGenerator.js';

/**
 * Ad -> iş. Her iş `({ tenantId, girdi })` alıyor ve sonucu döndürüyor.
 * Kota/plan kapıları işin KENDİ içinde (bu depoda kural: kapı üretenin içinde).
 */
export const ISLER = Object.freeze({
  'sss-tazeleme': async ({ tenantId }) => refreshTenantFaqs(tenantId),
});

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
