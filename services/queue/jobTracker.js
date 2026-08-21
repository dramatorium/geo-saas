/**
 * JobQueueTracker yardımcıları — BullMQ işlerinin yaşam döngüsünü DB'de izler.
 * (PENDING -> ACTIVE -> COMPLETED | SKIPPED | FAILED | PAUSED)
 */

import prisma from '../db/prisma.js';
import { ATLAMA_DURUMU, atlamaAlanlari, atlamaCoz, atlamaNotu, sonucAtlamasi } from './jobSkip.js';
import logger from '../logger.js';
import { izlemId } from '../observability/izlem.js';

/**
 * Yeni bir izleyici kaydı (PENDING) oluşturur, id döndürür.
 * @param {'ONBOARDING'|'CITATION_SCAN'|'ASSET_GEN'|'COMPARISON'} jobType
 * @param {string|null} tenantId
 * @param {{workspaceId?:string|null, context?:string|null}} [options]
 * @returns {Promise<string|null>}
 */
export async function createTracker(jobType, tenantId = null, options = {}) {
  try {
    const tracker = await prisma.jobQueueTracker.create({
      data: {
        jobType,
        tenantId,
        workspaceId: options.workspaceId || null,
        context: options.context || null,
        /* ⚠️ İZLEM KİMLİĞİ İŞ KAYDINA DA YAZILIYOR (08-21). Bu kolon olmadan
           panelde görülen "bu iş patladı" satırı ile log satırları arasında
           hiçbir köprü yok; operatör yine dosya taramasına düşüyor.
           Bağlam yoksa (cron/açılış) null kalıyor, sorun değil. */
        izlemId: izlemId(),
        status: 'PENDING',
      },
    });
    return tracker.id;
  } catch (err) {
    logger.error('JobQueueTracker oluşturulamadı', { jobType, tenantId, error: err.message });
    return null;
  }
}

/**
 * Damgalı `errorLog` yazan çağıranları YENİ ŞEMAYA çevirir.
 *
 * ⚠️⚠️ NEDEN BURADA: `services/queue/index.js` (tekilleştirme kararı) izleyiciye
 *    hâlâ `status:'COMPLETED', errorLog: atlamaNotu(...)` yazıyor ve o dosya bu
 *    turda BAŞKA BİR AJANIN sahipliğinde. Normalizasyon tek geçiş noktasında
 *    (burada) durursa o dosyaya dokunmadan kayıt doğru düşer: durum SKIPPED,
 *    gerekçe kolonlarda. Çağıran güncellenince bu fonksiyon kendiliğinden no-op
 *    olur (zaten SKIPPED + kolon geliyorsa hiçbir şey değiştirmez).
 * ⚠️ Gerçek hata kaydına DOKUNMAZ: damga yoksa (`atlamaCoz` null) veri aynen
 *    geçer, FAILED/PAUSED yolları etkilenmez.
 * ⚠️ KORUNAN DEĞİŞMEZ: `skipCode` dolu ⇒ `status = SKIPPED`. Biri gerekçeyi
 *    yazıp durumu yazmayı unutursa satır yarım kalır ve panelde "atlandı"
 *    sinyali durumla çelişir; burada tek yönde zorlanıyor.
 */
function atlamayaNormalize(status, extra = {}) {
  if (extra.skipCode || status === ATLAMA_DURUMU) return { status: ATLAMA_DURUMU, veri: extra };
  const atlama = atlamaCoz(extra.errorLog);
  if (!atlama) return { status, veri: extra };
  const alanlar = atlamaAlanlari(atlama);
  return {
    status: alanlar.status,
    veri: { ...extra, skipCode: alanlar.skipCode, skipReason: alanlar.skipReason },
  };
}

/**
 * İzleyici durumunu günceller (ek alanlar: tenantId, errorLog, skipCode/skipReason).
 * @param {string|null} trackerId
 * @param {'PENDING'|'ACTIVE'|'COMPLETED'|'SKIPPED'|'FAILED'|'PAUSED'} status
 * @param {object} [extra]
 */
export async function setTrackerStatus(trackerId, status, extra = {}) {
  if (!trackerId) return;
  const normal = atlamayaNormalize(status, extra);
  try {
    /* ⚠️⚠️ BAŞLAMA ANI YALNIZ BİR KEZ YAZILIYOR (2026-08-22 denetim bulgusu).
       Eski kod `status === 'ACTIVE'` gördüğü HER seferde damgayı üzerine
       yazıyordu; buradaki yorum "her güncellemede yazılsaydı damga kayar" diye
       tam da bu riski anlatıyordu ama `ACTIVE` koşulu onu ENGELLEMİYORDU:
       `services/queue/worker.js` her BullMQ DENEMESİNDE `ACTIVE` yazıyor,
       `onboardingProcessor` ise aynı deneme içinde site taramasından SONRA
       ikinci kez yazıyor.
       Ölçüldü:
         kuyruğa giriş 23:28:12,506 · startedAt null
         1. deneme ACTIVE -> 23:28:12,508
         2. deneme ACTIVE -> 23:28:13,709   (damga 1,201 sn kaydı)
       Sonuç `slo.js`teki `is-baslama-p95`i kirletiyor: CITATION_SCAN
       `attempts: 5` ve üstel backoff ile koşuyor, çalışma medyanı 486 sn. Tek
       bir yeniden deneme o işin "başlama gecikmesi"ne ~8 dakika ekliyor ve
       300 sn'lik hedefi tek başına ihlale sokuyor. Yani panel ihlal gösterir
       ama gösterdiği şey kuyruk beklemesi DEĞİLDİR; ekip olmayan bir yangına
       koşar. Üstelik hedef "ilk 30 günlük veri gelince düzeltilecek" diye
       işaretli, yani kirli veriye göre düzeltilecekti.
       ⚠️ KOŞULLU GÜNCELLEME (`startedAt: null`), okuma-sonra-yazma DEĞİL: iki
          worker aynı anda denerse ikisi de `null` okuyup ikisi de yazardı.
          Aynı desen `services/maintenance/takiliIsler.js` ve
          `services/auth/ikiAsamali.js` içinde de kullanılıyor. */
    if (normal.status === 'ACTIVE') {
      await prisma.jobQueueTracker.updateMany({
        where: { id: trackerId, startedAt: null },
        data: { startedAt: new Date() },
      });
    }
    await prisma.jobQueueTracker.update({
      where: { id: trackerId },
      data: { status: normal.status, ...normal.veri },
    });
  } catch (err) {
    logger.error('JobQueueTracker güncellenemedi', { trackerId, status: normal.status, error: err.message });
  }
}

/**
 * İş BAŞARIYLA bittiğinde izleyiciyi kapatır ve "üretti mi, atlandı mı" ayrımını
 * kaydeder.
 *
 * ⚠️⚠️ AYRIM NEDEN GEREKLİ: plan/kota kapısı kapalıyken işlemci FIRLATMIYOR
 *    (bilerek, `attempts:5` beş kez tekrarlamasın diye), yani iş BullMQ'da
 *    başarıyla biter. Eski kod bu durumda düz `COMPLETED` yazıyordu: izlemede
 *    hiç üretim yapılmamış hafta, üretim yapılmış haftadan ayırt edilemiyordu.
 * ⚠️ ARTIK DURUMUN KENDİSİ SÖYLÜYOR: `status = SKIPPED` + `skipCode`/`skipReason`.
 *    `errorLog` damgası GEÇİCİ KÖPRÜ olarak yazılmaya devam ediyor, tek sebebi
 *    `controllers/dashboardController.js`in (başka ajan) `atlamaCoz(j.errorLog)`
 *    çağrısı; o satır `atlamaCoz(j)` olduğunda buradaki `errorLog` alanı
 *    silinmeli (kolonlar zaten dolu, sözleşme değişmez).
 * ⚠️ SIRA: migration önce gider (docker-compose: `migrate deploy && node`), yani
 *    kod SKIPPED yazmaya başladığında enum değeri DB'de vardır. Ters sırada
 *    update patlar ve izleyici ACTIVE kalırdı (log'a düşer, iş etkilenmez).
 *
 * @param {string|null} trackerId
 * @param {{tenantId?: string|null, result?: object|null}} [opts]
 * @returns {Promise<{kod: string, sebep: string}|null>} atlama varsa bilgisi
 */
export async function markTrackerFinished(trackerId, { tenantId = null, result = null } = {}) {
  const atlama = sonucAtlamasi(result);
  const alanlar = atlamaAlanlari(atlama);
  await setTrackerStatus(trackerId, alanlar ? alanlar.status : 'COMPLETED', {
    ...(tenantId ? { tenantId } : {}),
    ...(alanlar
      ? {
        skipCode: alanlar.skipCode,
        skipReason: alanlar.skipReason,
        errorLog: atlamaNotu(alanlar.skipReason, alanlar.skipCode),
      }
      : {}),
  });
  return atlama;
}

export default { createTracker, setTrackerStatus, markTrackerFinished };
