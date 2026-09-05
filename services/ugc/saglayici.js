/**
 * UGC VİDEO SAĞLAYICI ADAPTÖRÜ — sözleşme + MOCK üretici.
 *
 * ⚠️⚠️⚠️ GERÇEK VİDEO SAĞLAYICISI YOK ve hiçbir ücretli çağrı yapılmıyor.
 *    Görev tanımı: "İlk aşamada provider adapter'ı ve mock üretici kur. Gerçek
 *    ücretli video sağlayıcısı seçilmeden gerçek çağrı yapma." Bu dosyada ağ
 *    çağrısı YOK ve nöbetçi bunu kilitliyor.
 *
 * ⚠️⚠️ MOCK ÇIKTISI "VİDEO" DİYE SUNULMUYOR. `mock` sağlayıcısı gerçek bir MP4
 *    üretmiyor; ürettiği kayıt `saglayici: 'mock'` ve `gercekVideo: false`
 *    taşıyor. Panel bunu "örnek" diye gösterecek. Sahte bir dosya adı üretip
 *    "videonuz hazır" demek, olmayan bir çıktıyı varmış gibi göstermek olurdu.
 *
 * ⚠️ MALİYET TAHMİNİ SAĞLAYICIDAN GELİR, UYDURULMAZ. Sağlayıcı seçilmediği için
 *    bugün tahmin `null`; "0" demek "bedava" demek olurdu.
 */

/** Desteklenen en/boy oranları. */
export const ORANLAR = Object.freeze(['9:16', '16:9', '1:1']);
/** Desteklenen süre aralığı (saniye). */
export const SURE = Object.freeze({ enAz: 5, enFazla: 60 });

/** Sağlayıcı sözleşmesinde bulunması zorunlu alanlar. */
const ZORUNLU = ['ad', 'gercekVideo', 'oranlar', 'maliyetTahmini', 'uret'];

/**
 * Sağlayıcı şeklini doğrular.
 *
 * ⚠️ `gercekVideo` ZORUNLU BİR BEYAN: bir sağlayıcı gerçek dosya üretiyor mu
 *    üretmiyor mu sorusunun cevabı, panelin ne yazacağını belirliyor ve
 *    unutulamaz.
 */
export function saglayiciDogrula(s) {
  for (const alan of ZORUNLU) {
    if (s?.[alan] === undefined) throw new Error(`UGC sağlayıcısı eksik alan: ${alan} (${s?.ad})`);
  }
  if (typeof s.gercekVideo !== 'boolean') throw new Error(`${s.ad}: gercekVideo boolean olmalı`);
  if (!Array.isArray(s.oranlar) || !s.oranlar.length) throw new Error(`${s.ad}: oranlar boş olamaz`);
  for (const o of s.oranlar) {
    if (!ORANLAR.includes(o)) throw new Error(`${s.ad}: bilinmeyen oran "${o}"`);
  }
  if (typeof s.uret !== 'function') throw new Error(`${s.ad}: uret bir fonksiyon olmalı`);
  return s;
}

/**
 * MOCK sağlayıcı: senaryo/hook üretir, VİDEO ÜRETMEZ.
 *
 * ⚠️⚠️ Ürettiği şey bir ÜRETİM TARİFİ: hangi sahneler, hangi hook, hangi
 *    çağrı. Bu, sağlayıcı seçildiğinde ona verilecek girdinin ta kendisi ve
 *    bugün de kullanıcının işine yarıyor (kendi çekimini yapabilir).
 */
export const mockSaglayici = Object.freeze({
  ad: 'mock',
  /* ⚠️ Bu alan yalan söylemiyor: dosya üretilmiyor. */
  gercekVideo: false,
  oranlar: Object.freeze([...ORANLAR]),
  /* ⚠️ Maliyet YOK değil, BİLİNMİYOR: sağlayıcı seçilmedi. */
  maliyetTahmini: () => null,
  async uret({ senaryo, oran, sureSn }) {
    return {
      saglayici: 'mock',
      gercekVideo: false,
      oran,
      sureSn,
      /* ⚠️ DOSYA ADI ÜRETİLMİYOR. Sahte bir `video.mp4` yolu, kullanıcıya
         indirilebilir bir dosya varmış gibi gösterirdi. */
      dosya: null,
      tarif: senaryo,
      not: 'Bu bir üretim tarifi; video dosyası üretilmedi. Sağlayıcı seçilince aynı tarif kullanılacak.',
    };
  },
});

const SAGLAYICILAR = new Map([['mock', saglayiciDogrula(mockSaglayici)]]);

/** Kayıtlı sağlayıcıyı getirir. */
export function saglayiciAl(ad = 'mock') {
  const s = SAGLAYICILAR.get(ad);
  if (!s) throw new Error(`Bilinmeyen UGC sağlayıcısı: ${ad}`);
  return s;
}

/** Gerçek video üretebilen bir sağlayıcı var mı. Bugün: hayır. */
export function gercekSaglayiciVarMi() {
  return [...SAGLAYICILAR.values()].some((s) => s.gercekVideo === true);
}

export default { saglayiciAl, saglayiciDogrula, gercekSaglayiciVarMi, mockSaglayici, ORANLAR, SURE };
