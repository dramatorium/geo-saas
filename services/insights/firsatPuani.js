/**
 * FIRSAT PUANI: bir aksiyonu altı boyutta ölçer.
 *
 * ⚠️⚠️ ÖLÇÜLEMEYEN BOYUT ORTA DEĞER ALMIYOR. Bu dosyanın varoluş kuralı bu.
 *    Bilinmeyen bir boyuta "orta" yazmak, hiç bilmediğimiz bir şeyi ölçtük
 *    gibi göstermek olurdu ve altı boyutun ikisi uydurmaysa bileşik puan da
 *    uydurmadır. Ölçülemeyen boyut `null` kalıyor, `eksikBoyutlar` listeye
 *    yazıyor ve panel "6 boyuttan 4'ü ölçüldü" diyebiliyor.
 *    Aynı sınıf bu depoda üç kez yakalandı (fiyatı bilinmeyen çağrıya 0,
 *    kenar verisi yokken yetim ilanı, kotası biten motora sıfır skor).
 *
 * ⚠️⚠️ PUAN LLM'DEN DEĞİL, ÖLÇÜMDEN. Sıralamayı model belirlerse sıralamanın
 *    gerekçesi de modelin uydurması olur. `services/insights/actionWriter.js`
 *    aksiyonun METNİNİ yazıyor (üç deterministik kapı arkasında); SIRASI
 *    burada, sayılardan çıkıyor.
 *
 * ⚠️ ALTI BOYUT ve her birinin GERÇEK sinyali:
 *      etki      : aksiyonun hedeflediği başarısız sorgu sayısı (ölçülen)
 *      guven     : ölçümün Wilson aralığı ve örneklem büyüklüğü (ölçülen)
 *      efor      : coaching'in beyanı (low/medium/high)
 *      maliyet   : ajan manifestinin tavanı; elle yapılan işte YOK (null)
 *      tazelik   : ölçümün üstünden geçen gün
 *      risk      : dış dünyaya çıkıyor mu (onay gerektiren iş yüksek risk)
 */

/** Boyut adları; panel ve testler bu listeyi tek kaynaktan okuyor. */
export const BOYUTLAR = Object.freeze(['etki', 'guven', 'efor', 'maliyet', 'tazelik', 'risk']);

/** Bileşik puanda boyutların ağırlığı. Toplam 1 olacak şekilde normalleniyor. */
export const AGIRLIKLAR = Object.freeze({
  etki: 0.35,
  guven: 0.20,
  efor: 0.15,
  maliyet: 0.10,
  tazelik: 0.10,
  risk: 0.10,
});

const EFOR_PUANI = Object.freeze({ low: 100, medium: 60, high: 25 });

/* Kaç gün sonra ölçüm "bayat" sayılır. Haftalık nöbet döngüsünün iki katı:
   bir turu kaçırmış olmak bayatlık değil, ikisini kaçırmak bayatlıktır. */
export const TAZELIK_TAVANI_GUN = 14;

function kirp(n) {
  return Math.max(0, Math.min(100, Math.round(n)));
}

/**
 * Etki: aksiyonun kaç başarısız sorguyu hedeflediği.
 *
 * ⚠️ HEDEF SORGUSU OLMAYAN aksiyon etkisiz DEĞİL, ÖLÇÜLEMEZ. Bir teknik
 *    düzeltme (şema, bağlantı) belirli bir sorguya bağlı olmayabilir; ona 0
 *    vermek onu listenin dibine gömerdi.
 */
export function etkiPuani(aksiyon, { toplamBasarisizSorgu = 0 } = {}) {
  const hedef = Array.isArray(aksiyon?.targetQueries) ? aksiyon.targetQueries.length : 0;
  if (!hedef) return null;
  if (!toplamBasarisizSorgu) return null;
  return kirp((hedef / toplamBasarisizSorgu) * 100);
}

/**
 * Güven: bulgunun dayandığı ölçüm ne kadar kesin.
 *
 * ⚠️ WILSON ARALIĞI ZATEN ÖLÇÜLÜYOR (`services/citation/confidence.js`);
 *    burada yeniden hesaplanmıyor, okunuyor. Geniş aralık = az örneklem =
 *    düşük güven.
 */
export function guvenPuani(olcumGuveni) {
  const n = olcumGuveni?.n;
  const dusuk = olcumGuveni?.scoreLow;
  const yuksek = olcumGuveni?.scoreHigh;
  if (!Number.isFinite(n) || !Number.isFinite(dusuk) || !Number.isFinite(yuksek)) return null;
  const bant = Math.max(0, yuksek - dusuk);
  // 0 puanlık bant = tam güven; 50 puanlık bant = güvensiz.
  return kirp(100 - (bant / 50) * 100);
}

/** Efor: az efor yüksek puan (kolay iş önce yapılır). */
export function eforPuani(efor) {
  const p = EFOR_PUANI[String(efor || '').toLowerCase()];
  return Number.isFinite(p) ? p : null;
}

/**
 * Maliyet: ucuz iş yüksek puan.
 *
 * ⚠️⚠️ ELLE YAPILAN İŞTE MALİYET `null`, SIFIR DEĞİL. Sıfır "bedava" demek ve
 *    bileşik puanı yukarı çeker; oysa oradaki gerçek "bu boyut bu iş için
 *    geçerli değil". Bileşik puan o boyutu HESABA KATMIYOR.
 */
export function maliyetPuani(mikroUsd, { tavanMikroUsd = 10000 } = {}) {
  if (mikroUsd === null || mikroUsd === undefined) return null;
  if (!Number.isFinite(mikroUsd) || mikroUsd < 0) return null;
  return kirp(100 - (mikroUsd / tavanMikroUsd) * 100);
}

/** Tazelik: ölçüm ne kadar yeni. */
export function tazelikPuani(olcumAni, { simdi = Date.now() } = {}) {
  if (!olcumAni) return null;
  const an = new Date(olcumAni).getTime();
  if (!Number.isFinite(an)) return null;
  const gun = (simdi - an) / 86400000;
  if (gun < 0) return null; // gelecekten gelen damga: ölçüm değil, hata
  return kirp(100 - (gun / TAZELIK_TAVANI_GUN) * 100);
}

/**
 * Risk: dış dünyaya çıkan iş riskli.
 *
 * ⚠️ PUAN TERSİNE ÇEVRİLİYOR: düşük risk YÜKSEK puan, çünkü bileşik puanda
 *    her boyut "daha iyi = daha yüksek" olmak zorunda. Karışırsa riskli iş
 *    listenin başına çıkar.
 */
export function riskPuani({ disIslem = false, onayGerekir = false } = {}) {
  if (disIslem) return 20;
  if (onayGerekir) return 55;
  return 90;
}

/**
 * Bir aksiyonu altı boyutta puanlar.
 *
 * @returns {{boyutlar:object, skor:number|null, olculenBoyut:number,
 *            eksikBoyutlar:string[]}}
 */
export function firsatPuanla({
  aksiyon,
  toplamBasarisizSorgu = 0,
  olcumGuveni = null,
  olcumAni = null,
  maliyetMikroUsd = null,
  disIslem = false,
  onayGerekir = false,
  simdi = Date.now(),
} = {}) {
  const boyutlar = {
    etki: etkiPuani(aksiyon, { toplamBasarisizSorgu }),
    guven: guvenPuani(olcumGuveni),
    efor: eforPuani(aksiyon?.effort),
    maliyet: maliyetPuani(maliyetMikroUsd),
    tazelik: tazelikPuani(olcumAni, { simdi }),
    risk: riskPuani({ disIslem, onayGerekir }),
  };

  const eksikBoyutlar = BOYUTLAR.filter((b) => boyutlar[b] === null);
  const olculenBoyut = BOYUTLAR.length - eksikBoyutlar.length;

  /* ⚠️⚠️ EKSİK BOYUT ORTALAMAYA KATILMIYOR, ağırlıklar ölçülenler üzerinden
     YENİDEN NORMALLENİYOR. Eksik boyuta 0 vermek işi haksızca dibe gömer,
     50 vermek de uydurma bir ölçüm eklemek olurdu. */
  let toplamAgirlik = 0;
  let toplam = 0;
  for (const b of BOYUTLAR) {
    if (boyutlar[b] === null) continue;
    toplamAgirlik += AGIRLIKLAR[b];
    toplam += boyutlar[b] * AGIRLIKLAR[b];
  }

  /* ⚠️ HİÇBİR BOYUT ÖLÇÜLEMEDİYSE PUAN `null`. Sıfır yazmak "en kötü fırsat"
     demek olurdu; doğrusu "bu fırsat henüz puanlanamıyor". */
  const skor = toplamAgirlik > 0 ? kirp(toplam / toplamAgirlik) : null;

  return { boyutlar, skor, olculenBoyut, eksikBoyutlar };
}

/**
 * Aksiyon listesini puana göre sıralar.
 *
 * ⚠️⚠️ PUANLANAMAYAN AKSİYON LİSTENİN DİBİNE ATILMIYOR, SONUNA KONUYOR ve
 *    ayrı işaretleniyor. "Puanlayamadık" ile "kötü fırsat" farklı şeyler;
 *    ikisini karıştırmak, ölçemediğimiz bir işi değersiz göstermek olurdu.
 */
export function firsatlariSirala(puanliAksiyonlar) {
  const puanli = puanliAksiyonlar.filter((a) => Number.isFinite(a?.puan?.skor));
  const puansiz = puanliAksiyonlar.filter((a) => !Number.isFinite(a?.puan?.skor));
  puanli.sort((a, b) => b.puan.skor - a.puan.skor);
  return [...puanli, ...puansiz];
}

export default {
  BOYUTLAR, AGIRLIKLAR, TAZELIK_TAVANI_GUN,
  etkiPuani, guvenPuani, eforPuani, maliyetPuani, tazelikPuani, riskPuani,
  firsatPuanla, firsatlariSirala,
};
