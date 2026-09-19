/* ——— SAYFA GÜNCELLEME TARİHLERİ — TEK KAYNAK ———
   Bir sayfanın "en son ne zaman değişti" bilgisi İKİ yerde birden lazım:
     · Yasal sayfaların görünen "Son güncelleme: …" satırı
     · `sitemap.ts`teki `lastModified` (Google'a "bunu yeniden tara" sinyali)
   Bu dosya ikisini de besliyor.

   ⚠️⚠️ NEDEN AYRI BİR DOSYA — İKİNCİ BİR TARİH TABLOSU TUTMA TUZAĞI.
      Tarihler önce her sayfanın içine elle yazılıydı (`guncelleme="7 Ağustos
      2026"`) ve sitemap'te `lastModified` HİÇ YOKTU. Sitemap'e tarih eklemek
      için ikinci bir liste açmak en kolay yol gibi görünüyor; sonucu şu olur:
      biri metni günceller, sayfadaki tarihi değiştirir, sitemap'teki listeyi
      unutur ve Google'a "değişmedi" denir. Bu dosya o iki yolu tek noktada
      birleştiriyor — tarihi BURADA değiştir, ikisi birden güncellenir.

   ⚠️⚠️ "HER DEPLOY'DA BUGÜN" YAZMA. `new Date()` koymak cazip ama Google
      güvenilmez bulduğu `lastmod` değerlerini tamamen yok sayıyor: her
      yayında tüm sayfaları "değişti" işaretlemek kısa vadede taranma isteği
      gibi görünüp uzun vadede sinyali değersizleştiriyor. Buradaki değer
      İÇERİĞİN gerçekten değiştiği gün olmalı.

   ⚠️ ISO 8601 (YYYY-AA-GG) tutuluyor, görünen Türkçe biçim `trTarih()` ile
      türetiliyor. Tersini yapma: "7 Ağustos 2026" dizesinden tarih
      ayrıştırmak ay adlarına bağımlı ve kırılgan.

   ⚠️ Yeni sayfa eklerken: buraya bir satır, `sitemap.ts`teki listeye bir
      satır, `public/robots.txt`in Allow listesine bir satır. Üçü elle
      tutuluyor ve ayrı ayrı eskiyor. */

/** Sayfa yolu → içeriğin son değiştiği gün (ISO 8601). */
export const SAYFA_TARIHI = {
  "": "2026-08-08",
  "/sss": "2026-08-08",
  "/rehber": "2026-08-07",
  "/geo": "2026-08-11",
  /* ⚠️ `/seo` ve `/danismanlik` 08-19'da açıldı (o güne kadar 404'tü).
     Tarih içeriğin gerçekten yazıldığı gün; "her deploy'da bugün"
     yazma kuralı dosyanın başında. */
  "/seo": "2026-08-19",
  "/danismanlik": "2026-08-19",
  "/basari-hikayeleri": "2026-08-07",
  "/basari-hikayeleri/lagant-yapi": "2026-08-07",
  "/blog": "2026-08-06",
  "/degisiklikler": "2026-08-06",
  /* ⚠️ ÜÇÜ BİRLİKTE 09-19'A ÇEKİLDİ: rıza kapısı "basic" kipe döndü, yani
     üçüncü taraf betikleri artık açık rıza gelmeden hiç yüklenmiyor ve üç
     metindeki aktarım anlatımı ile ödeme onay sayfası istisnası değişti.
     (Önceki çekiliş 09-02'deydi: Meta pikseli ve Dönüşüm API'si eklenmiş,
     alıcı grubu ile çerez tablosu değişmişti.)
     Yasal metnin "son güncelleme" tarihi süs değil: metnin hangi tarihli
     hâline rıza verildiğini belirliyor. Metni değiştirip tarihi bırakmak,
     eski tarihli bir metne verilmiş rızayı yeni metne saymak olurdu. */
  "/kvkk": "2026-09-19",
  "/gizlilik": "2026-09-19",
  "/cerezler": "2026-09-19",
  "/sozlesme": "2026-08-08",
  "/iade": "2026-08-08",
  /* ⚠️ Rehber ve blog yazılarının tarihi KENDİ veri dosyalarında
     (`rehberler.ts` → `guncelleme`, `yazilar.ts` → `tarih`) çünkü orası
     içeriğin yanı. Burada YALNIZ sabit sayfalar var; sitemap ikisini de
     okuyor. İkinci bir tarih tablosu açmamak için bu ayrım korunmalı. */
} as const satisfies Record<string, string>;

export type SayfaYolu = keyof typeof SAYFA_TARIHI;

const AYLAR = [
  "Ocak",
  "Şubat",
  "Mart",
  "Nisan",
  "Mayıs",
  "Haziran",
  "Temmuz",
  "Ağustos",
  "Eylül",
  "Ekim",
  "Kasım",
  "Aralık",
];

/**
 * ISO tarihi Türkçe okunur biçime çevirir: "2026-08-08" → "8 Ağustos 2026".
 *
 * ⚠️ `Intl.DateTimeFormat` KULLANILMIYOR: `new Date("2026-08-08")` UTC
 *    gece yarısı demek ve sunucu ile tarayıcının saat dilimi farklıysa
 *    Next hidrasyon uyuşmazlığı veriyor (sunucu "8 Ağustos", istemci
 *    "7 Ağustos" basıyor). Dizeyi elle ayrıştırmak bu sınıfın tamamını
 *    ortadan kaldırıyor.
 */
export function trTarih(iso: string): string {
  const [y, a, g] = iso.split("-").map(Number);
  return `${g} ${AYLAR[a - 1]} ${y}`;
}

/** Sayfanın görünen "Son güncelleme" metni. */
export function guncellemeMetni(yol: SayfaYolu): string {
  return trTarih(SAYFA_TARIHI[yol]);
}
