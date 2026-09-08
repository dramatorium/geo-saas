/**
 * HİZMET KAPSAMI — "hangi il" ile "ülke geneli" ayrı şeyler.
 *
 * ⚠️⚠️ NEDEN VAR (2026-09-08 kullanıcı isteği: "işletme Türkiye geneli de
 *    olabilir, il il olmamalı"). Kurulum sihirbazı "Ana konum"u ZORUNLU
 *    soruyordu ve tek kabul ettiği şey bir ildi; Türkiye geneli çalışan bir
 *    marka, sahip olmadığı bir il yazmak zorunda kalıyordu. Sonuç yalnız
 *    kozmetik değildi: girilen il sorgu şablonlarına giriyor
 *    (`sectorQueryPacks` → `{şehir}`) ve marka, kimsenin o şekilde aramadığı
 *    yerel sorgularla ölçülüyordu.
 *
 * ⚠️⚠️ "ÜLKE GENELİ" İLE "BİLİNMİYOR" AYNI DEĞER OLAMAZ. Eski kod
 *    `detectLocation` 'Türkiye' döndüğünde onu BOŞ DİZEYE çeviriyordu
 *    (`controllers/tenantController.js`), yani "her yerde hizmet veriyor" ile
 *    "konumunu bilmiyoruz" veritabanında tek değere düşüyordu. Bu deponun her
 *    yerindeki ayrımın aynısı (`null` ile `0`, "ölçemedik" ile "sonuç yok"):
 *    biri bir KARAR, diğeri bir BOŞLUK.
 *
 * ⚠️ SORGUDA YER TUTUCU BOŞ KALIYOR, "Türkiye geneli" YAZILMIYOR. Şablona
 *    yazılsaydı "Türkiye geneli en iyi avukat" gibi kimsenin sormadığı bir
 *    sorgu çıkardı; doğru davranış yereli KALDIRMAK, ülke adını eklemek değil.
 *
 * ⚠️ SAF: ağsız, DB'siz, durumsuz.
 */

/** Kullanıcıya gösterilen ve veritabanına yazılan tek değer. */
export const ULKE_GENELI = 'Türkiye geneli';

/**
 * `detectLocation` bir il bulamayınca bunu döndürüyor. Sentinel İKİ TANE
 * OLMASIN diye burada eşleniyor; iki ayrı sabit er ya da geç ayrışırdı.
 */
export const ALGILAMA_SENTINELI = 'Türkiye';

const norm = (v) => String(v || '').trim();

/** Değer "ülke geneli" mi? Algılama sentineli de kabul ediliyor. */
export function ulkeGeneliMi(deger) {
  const v = norm(deger).toLocaleLowerCase('tr');
  return v === ULKE_GENELI.toLocaleLowerCase('tr')
    || v === ALGILAMA_SENTINELI.toLocaleLowerCase('tr')
    || v === 'turkiye geneli'
    || v === 'türkiye'
    || v === 'turkiye';
}

/**
 * Kaydedilecek değer. Boş girdi BOŞ kalıyor (bilinmiyor), ülke geneli ise
 * tek biçime indirgeniyor.
 * @returns {string} '' | 'Türkiye geneli' | il adı
 */
export function kapsamiNormalize(deger) {
  const v = norm(deger);
  if (!v) return '';
  return ulkeGeneliMi(v) ? ULKE_GENELI : v;
}

/**
 * Sorgu şablonlarında `{şehir}` yerine konacak değer.
 * ⚠️ Ülke genelinde BOŞ: yer tutucu silinsin, sorgu ulusal kalsın.
 */
export function sorguSehri(deger) {
  const v = norm(deger);
  return !v || ulkeGeneliMi(v) ? '' : v;
}

/** Yerel sinyaller (adres, çalışma saati, yerel dizin) bu marka için anlamlı mı? */
export function yerelSinyalGecerli(deger) {
  const v = norm(deger);
  return Boolean(v) && !ulkeGeneliMi(v);
}

export default {
  ULKE_GENELI, ALGILAMA_SENTINELI,
  ulkeGeneliMi, kapsamiNormalize, sorguSehri, yerelSinyalGecerli,
};
