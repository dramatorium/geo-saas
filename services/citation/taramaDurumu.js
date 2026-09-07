/**
 * TARAMA DURUMU: "şu an ne oluyor ve ne kadar kaldı" sorusunun tek cevabı.
 *
 * ⚠️⚠️ NEDEN AYRI DOSYA VE NEDEN SAF. Panel bugün taramanın bittiğini işin
 *    KENDİSİNDEN değil, skorun yan etkisinden (`lastScanAt`) okuyor ve o yan
 *    etki `latestCompleteMetric()` yüzünden EKSİK KAPSAMDA HİÇ OLUŞMUYOR. Yani
 *    bir motor düştüğünde tarama bitiyor, panel "hâlâ sürüyor olabilir" diyor.
 *    Buradaki fonksiyonlar durumu işin izleyicisinden okuyor; kırık halka
 *    tamamen devreden çıkıyor.
 *
 * ⚠️⚠️ TAHMİN EDİLEMEYEN SÜRE `null` DÖNER, UYDURULMAZ. Bu üründe "ölçemedik"
 *    ile "sonuç yok" farklı şeyler ve aynı kural süreye de uygulanıyor: elde
 *    dayanak yokken dakika yazmak, kullanıcıya güvenilir olmayan bir sayıyı
 *    güvenilirmiş gibi vermek olurdu. Panel `null` gördüğünde süre YERİNE
 *    geçen süreyi gösterir.
 *
 * ⚠️ Saf ve enjekte edilebilir: veritabanı, kuyruk ve saat dışarıdan geliyor.
 *    `config/env.js` yükte donduğu için testler ortam değişkeni kuramıyor;
 *    bu depoda saf fonksiyon + enjeksiyon yerleşik çözüm.
 */

/** İlerlemeye güvenmek için gereken en az koşu. Altında geçmişe düşülür. */
export const GUVENILIR_KOSU_ESIGI = 3;

/**
 * İLERLEME SİNYALİNİN TEK BİÇİMİ. Yazan da okuyan da buradan geçiyor.
 *
 * ⚠️⚠️ NEDEN TEK YERDEN (2026-09-07, mutasyon testiyle ölçüldü). Sinyali
 *    `services/citation/engines/index.js` üretiyor, `controllers/tenantController.js`
 *    okuyor ve alan adları İKİ DOSYADA AYRI AYRI yazılıydı. Okuyan taraftaki
 *    `p.tamamlanan` `p.bitmis` yapıldığında 4843 testin 4843'ü yeşil kaldı:
 *    ilerleme sonsuza kadar donuyor, çubuk hiç ilerlemiyor, kimse görmüyor.
 *    Bu, bu depoda daha önce `status.onboarding.state` ile yaşanan sınıfın
 *    aynısı: olmayan bir alan okunur, `undefined` gelir, arıza sessizdir.
 *
 * ⚠️ Sayı UYDURULMUYOR: toplam bilinmiyorsa `null`, "0/0" değil.
 */
export function ilerlemeYaz(tamamlanan, toplam) {
  return { tamamlanan, toplam };
}

/** BullMQ'dan gelen ham ilerlemeyi okur. Okunamazsa `null`. */
export function ilerlemeOku(ham) {
  if (!ham || typeof ham !== 'object') return null;
  const toplam = Number(ham.toplam);
  if (!Number.isFinite(toplam) || toplam <= 0) return null;
  const tamamlanan = Number(ham.tamamlanan);
  return { tamamlanan: Number.isFinite(tamamlanan) && tamamlanan > 0 ? tamamlanan : 0, toplam };
}

/** Panelin göreceği durumlar. İzleyicinin `JobStatus` değerlerinden türetilir. */
export const DURUM = Object.freeze({
  SIRADA: 'SIRADA',
  OLCULUYOR: 'OLCULUYOR',
  BITTI: 'BITTI',
  EKSIK: 'EKSIK',
  BASARISIZ: 'BASARISIZ',
  ATLANDI: 'ATLANDI',
  YOK: 'YOK',
});

/**
 * Geçmiş taramaların ORTANCA süresi (sn). Yoksa `null`.
 *
 * ⚠️⚠️ ORTALAMA DEĞİL ORTANCA, bilerek. Bu depoda bir taramanın en uzunu 2584
 *    saniye ölçüldü; tek bir kuyruk sıkışması ortalamayı ikiye katlar ve
 *    kullanıcıya her seferinde fazladan dakika gösterirdi. Ortanca o tek
 *    aykırı değerden etkilenmiyor.
 *
 * ⚠️ `startedAt` YOKSA O SATIR SAYILMIYOR: `createdAt` kuyruğa GİRİŞ anı ve
 *    aradaki bekleme çalışma süresi değil. İkisini karıştırmak, boş kuyrukta
 *    bile şişmiş bir tahmin üretirdi.
 */
export function gecmisOrtancaSuresi(kayitlar) {
  const sureler = (Array.isArray(kayitlar) ? kayitlar : [])
    .map((k) => {
      if (!k?.startedAt || !k?.updatedAt) return null;
      const sn = (new Date(k.updatedAt).getTime() - new Date(k.startedAt).getTime()) / 1000;
      return Number.isFinite(sn) && sn > 0 ? sn : null;
    })
    .filter((sn) => sn !== null)
    .sort((a, b) => a - b);
  if (!sureler.length) return null;
  const orta = Math.floor(sureler.length / 2);
  return sureler.length % 2 ? sureler[orta] : (sureler[orta - 1] + sureler[orta]) / 2;
}

/** İzleyicinin ham durumunu panelin durumuna çevirir. */
export function durumCoz(tracker, kapsamTam) {
  if (!tracker) return DURUM.YOK;
  switch (tracker.status) {
    case 'PENDING': return DURUM.SIRADA;
    case 'ACTIVE': return DURUM.OLCULUYOR;
    case 'SKIPPED': return DURUM.ATLANDI;
    case 'FAILED':
    case 'PAUSED': return DURUM.BASARISIZ;
    case 'COMPLETED':
      /* ⚠️⚠️ "BİTTİ" İLE "TAM ÖLÇÜLDÜ" AYNI ŞEY DEĞİL ve ayrımın tamamı burada.
         İş başarıyla bitmiş olabilir ama motorlardan biri düşmüşse skor
         yayınlanmıyor; kullanıcıya "tamamlandı, skor güncellendi" demek yanlış
         cümle olurdu. Kapsam BİLİNMİYORSA (null) iddia da edilmiyor. */
      return kapsamTam === false ? DURUM.EKSIK : DURUM.BITTI;
    default: return DURUM.YOK;
  }
}

/**
 * Kalan süre (sn) + hangi dayanağa göre.
 *
 * @returns {{kalanSaniye:number|null, kaynak:'OLCUM'|'GECMIS'|null}}
 */
export function kalanSure({ tamamlanan, toplam, gecenSaniye, gecmisOrtanca }) {
  const t = Number(tamamlanan) || 0;
  const n = Number(toplam) || 0;
  const gecen = Number(gecenSaniye) || 0;

  /* ⚠️⚠️ TEK KOŞUDAN HIZ ÇIKARILMIYOR. 20 koşuluk bir taramada ilk koşu bittiğinde
     ölçülen hız 20 ile çarpılıyor; o an sağlayıcı yavaşsa tahmin dakikalarca
     şişiyor, hızlıysa "1 dk" deyip 8 dakika sürüyor. İkisi de kullanıcının
     bir daha inanmamasına yeter. Eşiğin altında GEÇMİŞ kullanılıyor. */
  if (n > 0 && t >= GUVENILIR_KOSU_ESIGI && t < n && gecen > 0) {
    const kosuBasi = gecen / t;
    return { kalanSaniye: Math.round(kosuBasi * (n - t)), kaynak: 'OLCUM' };
  }

  if (Number.isFinite(gecmisOrtanca) && gecmisOrtanca > 0) {
    /* Geçmişten gelen tahminden geçen süre düşülüyor; taşarsa 0 değil `null`:
       "0 dakika kaldı" deyip sürmeye devam etmek, hiç söylememekten kötü. */
    const kalan = Math.round(gecmisOrtanca - gecen);
    return kalan > 0 ? { kalanSaniye: kalan, kaynak: 'GECMIS' } : { kalanSaniye: null, kaynak: null };
  }

  return { kalanSaniye: null, kaynak: null };
}

/**
 * Panelin okuyacağı tam durum nesnesi.
 *
 * @param {object} a
 * @param {object|null} a.tracker      `JobQueueTracker` satırı
 * @param {object|null} a.isIlerlemesi BullMQ `job.progress` ({tamamlanan,toplam})
 * @param {boolean|null} a.kapsamTam   biten taramanın kapsamı tam mıydı
 * @param {number|null} a.gecmisOrtanca geçmiş taramaların ortanca süresi (sn)
 * @param {Date} a.simdi
 */
export function taramaDurumu({
  tracker = null, isIlerlemesi = null, kapsamTam = null,
  gecmisOrtanca = null, simdi = new Date(),
} = {}) {
  const durum = durumCoz(tracker, kapsamTam);
  if (durum === DURUM.YOK) return { durum, yuzde: null, kalanSaniye: null, kaynak: null };

  const tamamlanan = Number(isIlerlemesi?.tamamlanan) || 0;
  const toplam = Number(isIlerlemesi?.toplam) || 0;

  /* ⚠️ GEÇEN SÜRE `startedAt`TEN, `createdAt`TEN DEĞİL: kuyrukta beklemek
     ölçüm süresi değil ve hıza katılırsa tahmin sistematik olarak şişer. */
  const baslangic = tracker.startedAt ? new Date(tracker.startedAt).getTime() : null;
  const gecenSaniye = baslangic ? Math.max(0, Math.round((simdi.getTime() - baslangic) / 1000)) : 0;

  /* ⚠️⚠️ SIRADAKİ İŞTE YÜZDE YOK. `0` göstermek "başladı ve hiçbir şey yapmadı"
     demektir; oysa iş henüz başlamadı. Sıfır ile boş arasındaki fark bu üründe
     her yerde korunuyor.
     ⚠️⚠️ "ÖNÜNDE N İŞ VAR" DA YAZILMIYOR ve bu iki ayrı gerekçeyle böyle:
        (1) YANLIŞ OLURDU. Kuyruk FIFO değil, ÖNCELİKLİ (`services/queue/oncelik.js`
            → `taramaOnceligi`): elle başlatılan tarama haftalık nöbet partisinin
            ÖNÜNE geçiyor. `createdAt` sırasına göre sayılan bir "önünde 400 iş"
            hem korkutucu hem gerçek dışı olurdu.
        (2) SIZINTI OLURDU. Platform genelindeki bekleyen iş sayısı zamanla
            müşteri sayısı tahminine dönüşür; bu depo "hangi marka Okami
            kullanıyor" bilgisini zaten rakip istihbaratı sayıyor
            (`services/agi/ragBesleme.js` 403 yerine 404 dönüyor, aynı gerekçe).
        Kullanıcıya söylenecek dürüst şey: iş başlayınca NE KADAR SÜRECEĞİ.
        Bu, kendi geçmişinden gelir ve kimsenin verisini açmaz. */
  if (durum === DURUM.SIRADA) {
    return {
      durum, yuzde: null, tamamlanan: 0, toplam: toplam || null,
      gecenSaniye: 0, kalanSaniye: null, kaynak: null,
      beklenenSure: Number.isFinite(gecmisOrtanca) && gecmisOrtanca > 0
        ? Math.round(gecmisOrtanca)
        : null,
    };
  }

  if (durum === DURUM.OLCULUYOR) {
    const { kalanSaniye, kaynak } = kalanSure({ tamamlanan, toplam, gecenSaniye, gecmisOrtanca });
    return {
      durum,
      yuzde: toplam > 0 ? Math.min(100, Math.round((tamamlanan / toplam) * 100)) : null,
      tamamlanan, toplam: toplam || null, gecenSaniye, kalanSaniye, kaynak,
    };
  }

  /* Biten iş: yüzde artık bilgi taşımıyor, sonucun kendisi taşıyor. */
  return {
    durum, yuzde: null, tamamlanan, toplam: toplam || null,
    gecenSaniye, kalanSaniye: null, kaynak: null,
    skipCode: tracker.skipCode || null,
    skipReason: tracker.skipReason || null,
  };
}

export default {
  DURUM, GUVENILIR_KOSU_ESIGI, ilerlemeYaz, ilerlemeOku,
  gecmisOrtancaSuresi, durumCoz, kalanSure, taramaDurumu,
};
