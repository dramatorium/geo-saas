/**
 * KAYNAK DİLİMLEME: bir fonksiyonun gövdesini SINIRI DOĞRULAYARAK alır.
 *
 * ⚠️⚠️ NEDEN VAR. Bu depoda testlerin en sık tekrarlanan kusuru sessiz dilim
 *    sınırı. İki biçimi de ölçüldü (2026-09-07):
 *      (a) `s.indexOf('function yokOlanAd')` -1 dönüyor, `slice(bas, -1)`
 *          DOSYANIN TAMAMINI alıyor ve nöbetçi hedefini tamamen kaybediyor;
 *          iddia artık başka bir fonksiyondaki benzer bir satırla karşılanıyor.
 *      (b) `slice(bas, bas + 7000)` gibi SABİT pencere: hedef fonksiyon
 *          büyüyünce pencere içeride kalıyor (yanlış kırmızı) ya da fonksiyon
 *          küçülünce dışına taşıyor (yanlış yeşil). Bu oturumda bir sabit
 *          pencere yanlış kırmızı, bir başkası yanlış yeşil üretti.
 *    Her ikisi de SESSİZ: test yeşil kalıyor ya da alakasız bir sebeple
 *    kırmızıya dönüyor.
 *
 * ⚠️ Yedek yol YOK, bilerek: sınır bulunamazsa fırlatıyor. Sessiz yedek yol
 *    (b) biçiminin ta kendisiydi.
 */

/**
 * `ad` isimli fonksiyonun gövdesini döndürür.
 *
 * @param {string} kaynak  dosya içeriği
 * @param {string} ad      fonksiyon adı (`function ` öneki eklenir)
 * @param {{girinti?:number, enFazla?:number}} [secenek]
 *   `girinti`: fonksiyonun kaç boşlukla girintili olduğu (üst düzey için 0).
 *   `enFazla`: gövdenin bu uzunluğu aşması sınırın kaydığına işarettir.
 */
export function fonksiyonGovdesi(kaynak, ad, { girinti = 0, enFazla = 40_000 } = {}) {
  const bosluk = ' '.repeat(girinti);
  const anahtar = `${bosluk}function ${ad}`;
  const bas = kaynak.indexOf(anahtar);
  if (bas < 0) {
    throw new Error(`fonksiyon bulunamadı: "${ad}" (girinti ${girinti}). Ad değişmiş olabilir.`);
  }
  /* Kapanış, AYNI girintideki `}`. Fonksiyon gövdesi içindeki kapanışlar daha
     derin girintili olduğu için karışmıyor; bu depodaki dosyalar tutarlı
     girintili (`npm run lint` bunu koruyor). */
  const kapanis = kaynak.indexOf(`\n${bosluk}}`, bas);
  if (kapanis < 0) {
    throw new Error(`"${ad}" fonksiyonunun kapanışı bulunamadı: girinti düzeni değişmiş olabilir.`);
  }
  const govde = kaynak.slice(bas, kapanis);
  if (govde.length > enFazla) {
    throw new Error(`"${ad}" gövdesi beklenenden uzun (${govde.length} > ${enFazla}): sınır kaymış olabilir.`);
  }
  return govde;
}

export default { fonksiyonGovdesi };
