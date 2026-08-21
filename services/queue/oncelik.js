/**
 * KUYRUK ÖNCELİĞİ VE KİRACI ADALETİ.
 *
 * ⚠️⚠️ NEDEN VAR (08-21, kapasite ölçümünden çıktı). Atıf kuyruğu bugüne kadar
 *    TAMAMEN FIFO'ydu (BullMQ `priority` hiç kullanılmıyordu) ve haftalık nöbet
 *    tüm aktif tenant'ları TEK TURDA kuyruğa alıyor. Sonuç: müşteri panelde
 *    "şimdi tara" dediğinde işi haftalık partinin TAMAMININ arkasına giriyor.
 *    Ölçülen kapasite eş zamanlılık 2 ile günde 355 (iyimser) - 85 (kötümser)
 *    tarama; yani birkaç yüz tenant'ta bekleme SAATLERE çıkıyor.
 *
 * ⚠️⚠️ ÖNCELİK TEK BAŞINA YETMİYOR, VE BUNUN SAYISI VAR. `AGENCY` planı ayda
 *    **300 manuel tarama** veriyor (`config/plans.js`). Düz bir "manuel işler
 *    öne geçsin" kuralında tek bir ajans 300 işi birden yüksek sınıfa sokar ve
 *    günlük kapasitenin %85'ini yiyerek diğer bütün müşterileri aç bırakır.
 *    Bu yüzden önceliğe KİRACI BAŞINA CEZA ekleniyor: aynı workspace'in
 *    kuyrukta bekleyen her işi, o workspace'in bir sonraki işini biraz geriye
 *    itiyor. Başka bir workspace'in İLK işi, bu workspace'in 50. işinden önce
 *    koşuyor.
 *
 * ⚠️ BullMQ SEMANTİĞİ: sayı KÜÇÜKSE önce koşar (1 = en yüksek), geçerli aralık
 *    1..2^21-1. Öncelik VERİLMEYEN işler ayrı bir kovada tutuluyor ve
 *    önceliklilerle karışması belirsiz; bu yüzden atıf kuyruğundaki HER işe
 *    açık öncelik veriliyor, hiçbiri varsayılan kovaya düşmüyor.
 */

/**
 * Sınıf tabanları. Aralar bilerek GENİŞ: kiracı cezası bir sınıfı komşu sınıfın
 * içine taşımasın diye (ceza tavanı 100, aralık 100).
 */
export const SINIF = Object.freeze({
  /** Onboarding ilk taraması: kullanıcı ekranda bekliyor. */
  ILK_TARAMA: 100,
  /** Panelden elle tetiklenen tarama: kullanıcı bekliyor. */
  MANUEL: 200,
  /** Rakip taban taraması: kullanıcı akışının parçası ama arka planda. */
  RAKIP: 300,
  /** Nöbetin açtığı zamanlanmış tarama: kimse beklemiyor. */
  ZAMANLANMIS: 500,
});

/** Kiracı cezasının adımı ve tavanı. */
export const CEZA_ADIMI = 2;
export const CEZA_TAVANI = 100; // en fazla 50 bekleyen iş sayılıyor

/**
 * Bir taramanın önceliğini hesaplar.
 *
 * @param {object} o
 * @param {boolean} [o.scheduled]     Nöbet mi açtı
 * @param {boolean} [o.firstScan]     Onboarding ilk taraması mı
 * @param {string}  [o.competitorId]  Rakip taraması mı
 * @param {number}  [o.bekleyenIs]    Bu workspace'in kuyrukta bekleyen iş sayısı
 * @returns {number} BullMQ önceliği (küçük = önce)
 */
export function taramaOnceligi({ scheduled = false, firstScan = false, competitorId = null, bekleyenIs = 0 } = {}) {
  /* ⚠️ SIRA ÖNEMLİ. `firstScan` en başta: onboarding taraması `scheduled`
     olmadığı gibi rakip de olabiliyor ve o hâlde bile kullanıcı ekranda
     bekliyor. Kontrol sırası değişirse ilk izlenim yavaşlar. */
  let taban;
  if (firstScan) taban = SINIF.ILK_TARAMA;
  else if (scheduled) taban = SINIF.ZAMANLANMIS;
  else if (competitorId) taban = SINIF.RAKIP;
  else taban = SINIF.MANUEL;

  /* ⚠️ ZAMANLANMIŞ İŞLERE CEZA UYGULANMIYOR, bilerek. Nöbet zaten tüm
     tenant'ları tek turda ekliyor; her birine ceza vermek sıralamayı
     rastgeleleştirmekten başka işe yaramaz ve nöbetin kendi içinde adalet
     sorunu yok (herkes bir iş). Ceza, bir kiracının ÇOK iş açabildiği
     sınıflar için var. */
  if (taban === SINIF.ZAMANLANMIS) return taban;

  const bekleyen = Number.isFinite(bekleyenIs) && bekleyenIs > 0 ? bekleyenIs : 0;
  const ceza = Math.min(bekleyen * CEZA_ADIMI, CEZA_TAVANI);
  return taban + ceza;
}

/**
 * Bu workspace'in kuyrukta bekleyen atıf işi sayısı.
 *
 * ⚠️⚠️ HATA HÂLİNDE 0 DÖNÜYOR, FIRLATMIYOR. Bu sayı bir ADALET ayarı; onu
 *    hesaplayamamak işi kuyruğa almayı engellememeli. Fırlatsaydı geçici bir
 *    veritabanı hıçkırığı müşterinin taramasını tamamen düşürürdü.
 */
export async function bekleyenIsSayisi(db, workspaceId) {
  if (!db?.jobQueueTracker?.count || !workspaceId) return 0;
  try {
    return await db.jobQueueTracker.count({
      where: { workspaceId, jobType: 'CITATION_SCAN', status: 'PENDING' },
    });
  } catch {
    return 0;
  }
}

export default { taramaOnceligi, bekleyenIsSayisi, SINIF, CEZA_ADIMI, CEZA_TAVANI };
