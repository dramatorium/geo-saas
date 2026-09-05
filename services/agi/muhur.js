/**
 * DOĞRULAMA MÜHÜRÜ: dışarıya verilen her olgunun bütünlük damgası.
 *
 * ⚠️⚠️ İKİ AYRI ŞEY, KARIŞTIRILMIYOR:
 *    `ozet`  (hash)  = DEĞİŞİM TESPİTİ. Değer + kaynak + alınma tarihinden
 *                      türetiliyor. Tüketici iki çağrı arasında bir olgunun
 *                      değişip değişmediğini anlar. Doğruluk iddiası TAŞIMAZ.
 *    `muhur` (HMAC)  = "Okami bu değeri bu anda sundu" beyanı. Sunucu
 *                      anahtarıyla imzalanıyor, yani üçüncü taraf değerin
 *                      bizden çıktığını doğrulayabilir.
 *
 * ⚠️⚠️ MÜHÜR "BU BİLGİ DOĞRUDUR" DEMİYOR, "BU BİLGİYİ BİZ VERDİK" DİYOR.
 *    Aradaki fark bu üründe her şey: doğruluk iddiası ancak kaynağı olan ve
 *    doğrulanmış bir olgu için yapılabilir ve o bilgi `dogrulama` alanında
 *    ayrıca duruyor. Mührü doğruluk beyanı gibi sunmak, bu depoda üç kez
 *    yakalanan abartılı iddia sınıfının en tehlikelisi olurdu: dışarıdaki bir
 *    ajan ona güvenip karar verir.
 *
 * ⚠️⚠️ ANAHTAR YOKSA MÜHÜR UYDURULMUYOR. `AGI_MUHUR_ANAHTARI` tanımlı değilse
 *    `muhur: null` dönüyor ve besleme bunu açıkça söylüyor (`muhurlu: false`).
 *    Sahte ya da anahtarsız bir imza, imzasız olmaktan KÖTÜDÜR: tüketici
 *    doğrulanmış sanır.
 */

import { createHash, createHmac } from 'node:crypto';
import env from '../../config/env.js';

/** Mühür sözleşmesinin sürümü. Biçim değişirse tüketici bunu görür. */
export const MUHUR_SURUMU = 1;

/**
 * Kanonik metin: aynı olgu her zaman aynı özeti üretsin.
 *
 * ⚠️ ALAN SIRASI SABİT ve `JSON.stringify` NESNE ÜZERİNDE KULLANILMIYOR:
 *    anahtar sırası değişince özet de değişirdi ve tüketici olguyu "değişmiş"
 *    sanardı. Sıra burada elle yazılı.
 */
export function kanonik({ alan, deger, kaynakUrl = null, kaynakAlindi = null }) {
  const d = deger === null || deger === undefined ? '' : (typeof deger === 'string' ? deger : JSON.stringify(deger));
  const an = kaynakAlindi ? new Date(kaynakAlindi).toISOString() : '';
  return [String(alan), d, String(kaynakUrl || ''), an].join('');
}

/** Değişim tespiti özeti (doğruluk iddiası DEĞİL). */
export function olguOzeti(olgu) {
  return createHash('sha256').update(kanonik(olgu)).digest('hex').slice(0, 32);
}

/** Sunucu anahtarı tanımlı mı. */
export function muhurluMu() {
  return Boolean(env.AGI_MUHUR_ANAHTARI && String(env.AGI_MUHUR_ANAHTARI).length >= 16);
}

/**
 * "Bu değeri Okami sundu" beyanı. Anahtar yoksa `null`.
 *
 * ⚠️ ÖZETİN ÜSTÜNE İMZA ATILIYOR, ham değerin değil: imza gövdesi kısa kalıyor
 *    ve özet zaten değeri temsil ediyor.
 */
export function olguMuhru(ozet, { an = new Date().toISOString() } = {}) {
  if (!muhurluMu()) return null;
  const imza = createHmac('sha256', String(env.AGI_MUHUR_ANAHTARI))
    .update(`${MUHUR_SURUMU}${ozet}${an}`)
    .digest('hex');
  return { surum: MUHUR_SURUMU, an, imza };
}

/**
 * Bir olguyu dışa verilebilir biçime çevirir.
 *
 * ⚠️⚠️ KAYNAĞI OLMAYAN OLGU GİZLENMİYOR ve DOĞRULANMIŞ GİBİ DE SUNULMUYOR.
 *    `dogrulama` alanı ne olduğunu söylüyor. Dışarıdaki ajanın kararı ona ait;
 *    bizim işimiz durumu dürüstçe bildirmek.
 */
export function olguPaketle({ alan, deger, kaynakUrl = null, kaynakAlindi = null, dogrulama = 'DOGRULANMADI', guven = 'BILINMIYOR' }) {
  const ozet = olguOzeti({ alan, deger, kaynakUrl, kaynakAlindi });
  return {
    alan,
    deger,
    kaynak: kaynakUrl,
    kaynakAlindi: kaynakAlindi ? new Date(kaynakAlindi).toISOString() : null,
    dogrulama,
    guven,
    ozet,
    muhur: olguMuhru(ozet),
  };
}

export default { MUHUR_SURUMU, kanonik, olguOzeti, muhurluMu, olguMuhru, olguPaketle };
