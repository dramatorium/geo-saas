/**
 * FIRSAT KÖPRÜSÜ: bir öneriyi çalıştırılabilir işe çevirir.
 *
 * Zincir: fırsat -> (onay gerekiyorsa) onay talebi -> kuyruk -> ajan koşumu.
 *
 * ⚠️⚠️ HER FIRSAT OTOMATİKLEŞTİRİLEMEZ ve bu bir eksiklik DEĞİL. Coaching 15
 *    aksiyon kodu üretiyor; bugün yalnız BİRİNİN otomatik karşılığı var
 *    (`sss_genislet` -> `sss-tazeleme`). Ötekiler insanın yapacağı işler
 *    (içerik yazmak, dizinlere kaydolmak, rakip incelemek). Eşleşmesi olmayan
 *    bir fırsatı "başlatılamıyor" diye HATA vermek yerine `elle: true` ile
 *    dürüstçe söylüyoruz; "otomatikleştiremiyoruz" ile "bir şey ters gitti"
 *    farklı şeyler.
 *
 * ⚠️⚠️ ONAY KARARI MANİFESTTEN, BURADAN DEĞİL. `onayGerekir` bir güvenlik
 *    sınırı ve tek kaynağı `services/agents/manifest.js`. Köprü onu OKUYOR;
 *    kendi kuralını koysaydı iki yerde iki farklı politika olurdu ve biri
 *    bayatlardı.
 *
 * ⚠️ İŞ KUYRUĞA GİRİYOR, İSTEK İÇİNDE KOŞMUYOR (gerekçe agentRunProcessor'da).
 */

import { AppError } from '../../middleware/errorHandler.js';
import { manifestAl } from '../agents/manifest.js';
import { maliyetTahmini } from '../agents/maliyetTahmini.js';
import env from '../../config/env.js';
import { calistirilabilir } from '../agents/isler.js';
import { onayTalebiAc } from '../agents/onay.js';
/* ⚠️⚠️ KUYRUK TEMBEL YÜKLENİYOR (import satırı YOK, bilerek). `services/queue/
   index.js` modül gövdesinde BullMQ `Queue` nesneleri kuruyor ve o nesneler
   Redis bağlantısı AÇIYOR. Statik import, bu saf köprü modülünü import eden
   her testte Redis bağlantısı açıyordu ve süreç kapanmıyordu (ölçüldü: test
   dosyası 120 sn'de bitmedi). Bu depoda bilinen tuzak: "Redis açan testler
   `after()`'da `disconnect()` yapmalı yoksa CI alt-süreç asılır."
   ⚠️ Çağıran zaten `enqueueFn` enjekte edebiliyor; tembel yükleme yalnız
      VARSAYILAN yol için ve ancak gerçekten kuyruğa alınacakken çalışıyor. */
async function varsayilanKuyruk(veri) {
  const { enqueueAgentRun } = await import('../queue/index.js');
  return enqueueAgentRun(veri);
}

/**
 * Aksiyon kodu -> ajan adı.
 *
 * ⚠️ AKSİYON KODU DEĞİŞTİRİLEMEZ (coaching.js'te yazılı): kod, o aksiyonun
 *    bütün `ActionProgress` geçmişinin anahtarı. Bu harita da o kodlara
 *    dayanıyor; kodu değiştiren burayı da kırar ve nöbetçi bunu söyler.
 */
export const AJAN_ESLEMESI = Object.freeze({
  sss_genislet: 'sss-tazeleme',
});

/** Bu fırsat otomatik yapılabiliyor mu (eşleşme VE uygulama var mı). */
export function otomatiklestirilebilir(actionCode) {
  const ajan = AJAN_ESLEMESI[actionCode];
  return Boolean(ajan) && calistirilabilir(ajan);
}

/**
 * Fırsatı başlatır.
 *
 * @returns {{elle:true} | {elle:false, onayId:string} | {elle:false, jobId:string}}
 */
export async function firsatiBaslat({
  tenantId,
  workspaceId = null,
  actionCode,
  ozet = null,
  gerekce = null,
  tahminiMaliyetMikroUsd = null,
  enqueueFn = varsayilanKuyruk,
  tahminFn = maliyetTahmini,
  onayAcFn = onayTalebiAc,
  db = undefined,
} = {}) {
  if (!tenantId) throw new AppError('Site seçilmeden iş başlatılamaz.', 400);

  const ajanAdi = AJAN_ESLEMESI[actionCode];
  if (!ajanAdi || !calistirilabilir(ajanAdi)) {
    /* ⚠️ HATA DEĞİL, DURUM. Bu iş elle yapılır ve panel öyle söyler. */
    return { elle: true, ajanAdi: null };
  }

  const manifest = manifestAl(ajanAdi);

  /* ⚠️⚠️ MALİYET TAHMİNİ KOŞUMDAN ÖNCE, HER İŞ İÇİN. Görev tanımının maliyet
     maddesi: "Her çalışmadan önce maliyet tahmini göster." Tahmin geçmiş
     koşumlardan geliyor; geçmiş yoksa `null` dönüyor ve bu SIFIR DEĞİL,
     "bilinmiyor" demek. */
  const tahmin = tahminFn
    ? await tahminFn({ ajanAdi, workspaceId, ...(db ? { db } : {}) })
    : { tahminMikroUsd: null, ustSinirMikroUsd: null, kaynak: 'BILINMIYOR', tavanMikroUsd: manifest.enFazlaMaliyetMikroUsd, not: null };
  const tahminiMaliyet = Number.isFinite(tahminiMaliyetMikroUsd)
    ? tahminiMaliyetMikroUsd
    : tahmin.tahminMikroUsd;

  /* ⚠️⚠️ PAHALI İŞ ONAY İSTER, MANİFEST "GEREKMEZ" DESE BİLE. Manifest bir işin
     TÜRÜ hakkında karar veriyor ("kendi veritabanımıza yazıyor, onaysız
     koşabilir"); eşik ise o işin BUGÜNKÜ FİYATI hakkında. İkisi ayrı soru ve
     pahalı bir iş, ucuz bir işle aynı sessizlikte başlatılamaz.
     ⚠️ Karar ÜST SINIRA (p80) göre veriliyor, ortancaya göre değil: "genelde
        ucuz ama bazen pahalı" bir iş, o bazen için sorulmalı.
     ⚠️ Tahmin YOKSA eşik devreye GİRMİYOR ve bu bilinçli: bilinmeyeni pahalı
        sayıp her yeni ajanı onay kuyruğuna tıkamak, kuyruğu kullanılmaz yapardı.
        Kullanıcı tavanı görüyor ve bunun tahmin olmadığı söyleniyor. */
  const esik = Number(env.PAHALI_IS_ESIGI_MIKRO_USD) || 0;
  const pahali = esik > 0 && Number.isFinite(tahmin.ustSinirMikroUsd) && tahmin.ustSinirMikroUsd > esik;

  if (manifest.onayGerekir || pahali) {
    const onay = await onayAcFn({
      ajanAdi,
      ajanSurumu: manifest.surum,
      tenantId,
      workspaceId,
      ozet: ozet || manifest.amac,
      gerekce,
      /* ⚠️ TAHMİN, ölçüm değil. Gerçek harcama koşum bitince `AgentRun`da. */
      tahminiMaliyetMikroUsd: tahminiMaliyet,
      riskNotu: [
        manifest.disIslem ? 'Bu iş sitenize yazar.' : null,
        pahali ? 'Bu işin maliyeti alışılmışın üzerinde; onay bu yüzden isteniyor.' : null,
      ].filter(Boolean).join(' ') || null,
      ...(db ? { db } : {}),
    });
    /* ⚠️⚠️ ONAY GEREKEN İŞ KUYRUĞA ALINMIYOR. Önce insan karar verecek;
       kuyruğa şimdi atmak, onaysız koşum denemesi üretir ve koşum kapısı onu
       FAILED yazar. Kuyruğa alma işi onay ekranının. */
    return { elle: false, onayId: onay.id, ajanAdi, tahmin, pahaliOldugundanOnay: pahali && !manifest.onayGerekir };
  }

  const job = await enqueueFn({ ajanAdi, tenantId, workspaceId, onayId: null });
  return { elle: false, jobId: String(job?.id || ''), ajanAdi, tahmin };
}

/**
 * Bir fırsatın maliyetini BAŞLATMADAN tahmin eder.
 *
 * ⚠️⚠️ AYRI VE SALT OKUNUR UÇ ŞART. Görev tanımı "her çalışmadan ÖNCE maliyet
 *    tahmini göster" diyor; tahmini yalnız başlatma yanıtında döndürmek, işi
 *    başlattıktan SONRA göstermek olurdu ve o noktada para zaten harcanıyor.
 *
 * ⚠️ Hiçbir yan etkisi yok: kuyruğa iş atmıyor, onay açmıyor.
 */
export async function firsatTahmini({ actionCode, workspaceId = null, db = undefined } = {}) {
  const ajanAdi = AJAN_ESLEMESI[actionCode];
  if (!ajanAdi || !calistirilabilir(ajanAdi)) return { elle: true, ajanAdi: null, tahmin: null };

  const manifest = manifestAl(ajanAdi);
  const tahmin = await maliyetTahmini({ ajanAdi, workspaceId, ...(db ? { db } : {}) });
  const esik = Number(env.PAHALI_IS_ESIGI_MIKRO_USD) || 0;
  const pahali = esik > 0 && Number.isFinite(tahmin.ustSinirMikroUsd) && tahmin.ustSinirMikroUsd > esik;

  return {
    elle: false,
    ajanAdi,
    tahmin,
    /* Kullanıcı "onay isteyecek mi" sorusunun cevabını TIKLAMADAN ÖNCE görsün. */
    onayGerekecek: Boolean(manifest.onayGerekir || pahali),
    pahali,
  };
}

export default { AJAN_ESLEMESI, otomatiklestirilebilir, firsatiBaslat, firsatTahmini };
