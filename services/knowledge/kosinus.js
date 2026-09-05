/**
 * Vektör benzerliği: saf, deterministik, veritabanısız çekirdek.
 *
 * ⚠️⚠️ NEDEN AYRI DOSYA. Benzerlik matematiği sessizce yanlış olabilen bir
 *    yerdir: normalleştirilmemiş vektörlerde nokta çarpımı uzunluğa göre
 *    şişer ve "en benzer" satır aslında yalnız EN UZUN satır olur. Böyle bir
 *    hata hiçbir yerde patlamaz, yalnız sonuçları sessizce bozar. O yüzden
 *    matematik veritabanından ayrılıp tek başına sınanıyor.
 *
 * ⚠️ Gömme servisi vektörleri BİRİM UZUNLUKTA döndürüyor
 *    (`normalize_embeddings=True`), yani kosinüs = nokta çarpımı. Buna rağmen
 *    burada uzunluğa bölünüyor: sözleşme bir gün değişirse sessiz bozulma
 *    yerine doğru sonuç almak istiyoruz.
 */

/** İki vektörün kosinüs benzerliği. Uyumsuz/boş girdide `null`. */
export function kosinus(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b)) return null;
  if (!a.length || a.length !== b.length) return null;

  let nokta = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i];
    const y = b[i];
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    nokta += x * y;
    normA += x * x;
    normB += y * y;
  }
  if (normA === 0 || normB === 0) return null;

  const deger = nokta / (Math.sqrt(normA) * Math.sqrt(normB));
  /* Kayan nokta yuvarlaması [-1,1] dışına birkaç ULP taşabiliyor; kırpmak
     tüketicinin "benzerlik 1.0000000000000002" görmesini engelliyor. */
  return Math.max(-1, Math.min(1, deger));
}

/**
 * Adayları sorgu vektörüne göre sıralar.
 *
 * ⚠️⚠️ UZAYI UYMAYAN ADAY ATLANMIYOR, AYRI SAYILIYOR. Farklı modelle üretilmiş
 *    bir vektörle benzerlik hesaplamak sayı üretir ama o sayı anlamsızdır.
 *    Sessizce elemek, indeksin bir kısmının ölü olduğunu gizlerdi; çağıran
 *    `uzayDisi` sayısını görüp yeniden gömme gerektiğini anlayabilmeli.
 *
 * @param {number[]} sorguVektoru
 * @param {Array<{gomme:number[], gommeModeli:string}>} adaylar
 * @param {{model:string, esik?:number, limit?:number}} secenekler
 * @returns {{sonuclar: Array, uzayDisi: number, olculemeyen: number}}
 */
export function enBenzerler(sorguVektoru, adaylar = [], { model, esik = 0, limit = 10 } = {}) {
  if (!Array.isArray(sorguVektoru) || !sorguVektoru.length) {
    return { sonuclar: [], uzayDisi: 0, olculemeyen: 0 };
  }

  let uzayDisi = 0;
  let olculemeyen = 0;
  const puanli = [];

  for (const aday of adaylar) {
    if (model && aday?.gommeModeli !== model) { uzayDisi += 1; continue; }
    const puan = kosinus(sorguVektoru, aday?.gomme);
    if (puan === null) { olculemeyen += 1; continue; }
    if (puan < esik) continue;
    puanli.push({ ...aday, benzerlik: puan });
  }

  /* ⚠️ EŞİTLİKTE KARARLI SIRA: aynı puanlı iki satırın sırası çağrıdan çağrıya
     değişirse, "sonuçlar değişti" diye okunur. İkincil anahtar `id`. */
  puanli.sort((a, b) => (b.benzerlik - a.benzerlik) || String(a.id).localeCompare(String(b.id)));

  return { sonuclar: puanli.slice(0, limit), uzayDisi, olculemeyen };
}

export default { kosinus, enBenzerler };
