/**
 * HTML İÇİNE GÖMÜLEN JSON-LD'NİN KAÇIŞI.
 *
 * ⚠️⚠️ NEDEN AYRI DOSYA (08-18). Bu kaçış depoda ÜÇ yerde gerekiyordu ve
 *    ikisinde yazılmış, birinde ATLANMIŞTI. Atlanan yer
 *    `services/content/contentDrafts.js` idi ve sonucu şuydu: müşterinin
 *    kendi hizmet adına yazdığı `</script><script src=...>` dizisi, üretilen
 *    içerik taslağı WordPress'e yayınlanınca müşterinin CANLI SİTESİNDE
 *    çalışıyordu. Yayın yolu REST ve uygulama parolası Administrator'a ait;
 *    WP Administrator `unfiltered_html` taşıdığı için `kses` süzmesi o yolda
 *    hiç koşmuyor, yani betik gövdeye ham giriyordu.
 *
 * ⚠️⚠️ SORUN `JSON.stringify`IN KENDİSİ. `<` ve `/` karakterlerini kaçırmaz,
 *    çünkü JSON açısından kaçırmasına gerek yoktur. Ama çıktı bir
 *    `<script>` ETİKETİNİN İÇİNE konuyorsa, HTML ayrıştırıcısı ilk
 *    `</script>` dizisini gördüğü yerde bloğu KAPATIR; JSON'un ne dediği
 *    umurunda değildir. Kaçış bu yüzden JSON katmanında değil HTML
 *    katmanında gerekiyor.
 *
 * ⚠️ KAYNAKTA ÇİFT TERS-BÖLÜ ŞART: `'\\u003c'` altı karakterlik diziyi
 *    üretir (JSON'un kendi kaçışı, ayrıştırınca yine `<` olur); `'<'` ise
 *    karakterin kendisidir ve hiçbir şey yapmaz.
 *
 * ⚠️ YENİ BİR YERE JSON-LD GÖMERSEN BURAYI KULLAN, dördüncü kopyayı yazma.
 *    `services/connectors/manualConnector.js` daha dar bir varyant taşıyor
 *    (yalnız `</script`); o dosya bilerek olduğu gibi bırakıldı çünkü çıktısı
 *    başka nöbetçilerce bayt bayt ölçülüyor.
 */

/**
 * `JSON.stringify` çıktısını `<script>` içine gömülebilir hâle getirir.
 * @param {string} json  `JSON.stringify` çıktısı
 * @returns {string}
 */
export function escapeJsonLdForHtml(json) {
  return String(json)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

export default { escapeJsonLdForHtml };
