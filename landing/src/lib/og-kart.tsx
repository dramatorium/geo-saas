import { ImageResponse } from "next/og";

/* ——— PAYLAŞIM KARTI (og:image) ———
   08-08 SEO denetiminde 11 sayfanın 11'inde de `og:image` eksikti: WhatsApp,
   X, LinkedIn ve Slack'e atılan her okamihub.com bağlantısı görselsiz, çıplak
   metin olarak görünüyordu. Kullanıcı "kodla üretilen kart" seçeneğini seçti —
   böylece her sayfa kendi başlığıyla kart alıyor ve yeni sayfa açıldığında
   ayrıca tasarım dosyası hazırlamak gerekmiyor.

   ⚠️⚠️ SATORI CSS'İN TAMAMINI DESTEKLEMİYOR. `ImageResponse` arka planda
      Satori kullanıyor ve YALNIZ flexbox var — `display:grid`, `float`,
      `position:sticky` çalışmaz. Ayrıca her çok-çocuklu öğede `display:flex`
      AÇIKÇA yazılmak zorunda; yazılmazsa build "Expected <div> to have
      explicit display" diye patlar. Tailwind sınıfı da GEÇMİYOR, hepsi satır
      içi `style`.

   ⚠️⚠️ FONT YÜKLENMİYOR, BİLEREK. Satori değişken (variable) woff2 okuyamıyor;
      `public/fonts/` altındakilerin hepsi değişken. Statik bir kesit üretip
      imaja gömmek gerekirdi. Yerine Satori'nin gömülü yazı tipi kullanılıyor
      ve Türkçe harfler (ş ğ ı İ â) doğrulandı. Buraya `fonts:` eklemeden önce
      kartı gerçekten üretip harflere BAK — eksik glif sessizce boş kutu olur.

   ⚠️ Kurt işareti `logo-okami-mark-moon.svg`den birebir taşındı. Satori dış
      dosya çekemediği için yol verileri satır içi; logo değişirse BURASI DA
      elle güncellenmeli (tek gerçek kaynak değil, bilinçli kopya).

   ⚠️ Boyut 1200×630 — Open Graph'ın büyük kart oranı (1,91:1). Değiştirme;
      `twitter:card: summary_large_image` bu orana göre kırpıyor.

   ⚠️⚠️ HER KARTIN `alt` METNİNDE AYIRAÇ "·", UZUN TİRE DEĞİL. `alt` GÖRÜNEN
      metindir (ekran okuyucu okur, görsel yüklenmezse yazı olarak çıkar) ve
      uzun tire deponun açık kuralıyla yasak. 2026-08-28'de 15 kartın 15'i de
      "Okami — X" yazıyordu; hepsi "Okami · X" oldu. Nöbetçi:
      `test/landing-uzun-tire.test.js` (yorumları ayıklayıp yalnız görünen
      metne bakıyor, yani bu blok testi kırmıyor). */

export const OG_BOYUT = { width: 1200, height: 630 };
export const OG_TIP = "image/png";

const KREM = "#e8e4dc";
const ZEMIN = "#1b1b1e";
const CIZGI = "rgba(255,255,255,0.06)";

function KurtIsareti({ boyut }: { boyut: number }) {
  return (
    <svg width={boyut} height={boyut} viewBox="0 0 134 134">
      <circle cx="67" cy="67" r="67" fill={KREM} />
      <path
        fill="#0b0f17"
        d="M63.58,31.36c-14.42,10.21-21.63,23.43-21.63,36.65-7.81,2.4-13.22,8.41-15.62,17.43,3.61-1.2,7.21-1.2,10.82-1.2-6.01,9.61-15.33,18.57-22.54,24.57,12.76,15.85,31.36,24.99,51.68,25.24-2.4-7.21-.3-16.16,5.11-25.18-5.41,1.2-9.61,3.61-13.22,6.61,4.21-7.81,10.82-12.62,17.43-14.42,8.41-1.8,15.62,0,23.43,2.4,3.61,1.2,6.01,0,8.41-1.8,3.61-3,6.61-7.21,9.61-11.42.6-.6,0-1.8-1.2-2.4l-19.83-12.62-3.61-12.02-18.03-8.41c-1.8-7.21-2.4-15.02-1.2-21.63-2.4,1.8-4.21,4.21-5.41,7.21-.6,4.21,0,9.01.6,12.62-3-7.21-4.81-14.42-4.81-21.63Z"
      />
      <path fill={KREM} d="M71.55,68.15l12.62,3.61,2.4,4.81-7.81-2.4-7.21-6.01Z" />
      <path
        fill={KREM}
        d="M107.12,88.66c1.8-1.8,4.81-2.4,7.21-1.2,1.8.6,2.4,1.8,1.2,3.61l-3.61,3c-1.2-2.4-3-4.21-4.81-5.41Z"
      />
    </svg>
  );
}

/**
 * @param baslik Kartın büyük yazısı — sayfanın kendi başlığı.
 * @param ustyazi Küçük üst etiket; verilmezse "okamihub.com" yazıyor.
 */
export function ogKarti(baslik: string, ustyazi?: string) {
  /* ⚠️ Başlık 90 karakterde kesiliyor: daha uzunu 3 satırı aşıp kartın
     dışına taşıyor (Satori taşmayı kırpmıyor, öylece dışarı çiziyor). */
  const metin = baslik.length > 90 ? baslik.slice(0, 87).trimEnd() + "…" : baslik;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: ZEMIN,
          padding: "72px 80px",
          /* Sitenin `.izgara-hafif` dokusunun karttaki karşılığı — aynı 64px
             adım. Satori `background-image` ile linear-gradient destekliyor. */
          backgroundImage: `linear-gradient(to right, ${CIZGI} 1px, transparent 1px), linear-gradient(to bottom, ${CIZGI} 1px, transparent 1px)`,
          backgroundSize: "64px 64px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <KurtIsareti boyut={64} />
          <div
            style={{
              display: "flex",
              fontSize: 40,
              fontWeight: 700,
              color: KREM,
              letterSpacing: "-0.02em",
            }}
          >
            Okami
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div
            style={{
              display: "flex",
              fontSize: 62,
              fontWeight: 700,
              color: "#f7f7f5",
              lineHeight: 1.12,
              letterSpacing: "-0.03em",
            }}
          >
            {metin}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            {/* terrakota vurgu çizgisi — sitedeki `--color-ac-fill` */}
            <div style={{ display: "flex", width: 56, height: 4, background: "#bf4d24" }} />
            <div style={{ display: "flex", fontSize: 26, color: "#9d988f" }}>
              {ustyazi ?? "okamihub.com"}
            </div>
          </div>
        </div>
      </div>
    ),
    OG_BOYUT,
  );
}
