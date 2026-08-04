import type { Metadata } from "next";
import localFont from "next/font/local";
import Script from "next/script";
import "./globals.css";

/* Fontlar kendi sunucumuzdan (CSP script-src/font-src 'self' ile uyumlu).
   ⚠️ preload sırası denetimde TERSTİ: tek bir h2 için kullanılan Bricolage preload
   ediliyor, gövdeyi taşıyan Plus Jakarta Sans (82 element) ve H1'i (LCP) taşıyan
   Archivo edilmiyordu. Burada preload yalnız o ikisinde. */
const pjs = localFont({
  src: [
    { path: "../../public/fonts/pjs-var-latin.woff2", style: "normal" },
    { path: "../../public/fonts/pjs-var-latinext.woff2", style: "normal" },
  ],
  weight: "200 800",
  variable: "--font-pjs",
  display: "swap",
  preload: true,
});

const archivo = localFont({
  src: [
    { path: "../../public/fonts/archivo-var-latin.woff2", style: "normal" },
    { path: "../../public/fonts/archivo-var-latinext.woff2", style: "normal" },
  ],
  weight: "100 900",
  variable: "--font-archivo",
  display: "swap",
  preload: true,
});

/* Hero'daki tek italik kelime ("görünür"). Dördüncü aile ama markanın imza
   öğesi ve LCP başlığın içinde — tek kullanımlık dekoratif font değil. */
const garamond = localFont({
  src: [{ path: "../../public/fonts/ebgaramond-it-latinext.woff2", style: "italic" }],
  weight: "400",
  variable: "--font-garamond",
  display: "swap",
  preload: true,
});

const urbanist = localFont({
  src: [
    { path: "../../public/fonts/urbanist-var-latin.woff2", style: "normal" },
    { path: "../../public/fonts/urbanist-var-latinext.woff2", style: "normal" },
  ],
  weight: "100 900",
  variable: "--font-urbanist",
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  metadataBase: new URL("https://www.okamihub.com"),
  title: "Okami — Yapay Zekâ Görünürlüğü Ölçümü ve GEO Platformu",
  description:
    "AI cevaplarında markanız anılıyor mu? 6 AI motorunda hedef sorgu bazlı görünürlük ölçümü, eksik yapısal sinyallerin üretilip yayına alınması ve before/after kanıt.",
  openGraph: {
    title: "Okami — Yapay Zekâ Görünürlüğü Ölçümü",
    description:
      "6 AI motorunda görünürlüğünüzü ölçün, eksik yapısal sinyalleri yayına alın, değişimi önce/sonra kanıtlayın.",
    locale: "tr_TR",
    type: "website",
  },
  alternates: { canonical: "/" },
};

/* Rakamlar config/plans.js ile birebir — BILLING_PACKAGES.priceTRY */
const jsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "Okami",
  applicationCategory: "BusinessApplication",
  operatingSystem: "Web",
  inLanguage: "tr-TR",
  offers: [
    { "@type": "Offer", name: "Ücretsiz", price: "0", priceCurrency: "TRY" },
    { "@type": "Offer", name: "Pro", price: "2990", priceCurrency: "TRY" },
    { "@type": "Offer", name: "Ajans", price: "9990", priceCurrency: "TRY" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="tr"
      className={`${pjs.variable} ${archivo.variable} ${urbanist.variable} ${garamond.variable}`}
    >
      <body>
        <a className="skip" href="#main">
          İçeriğe geç
        </a>
        {children}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />

        {/* Google etiketi (Google Ads · AW-18344712328) — her sayfada bir kez.
            ⚠️ Başlatma bloğu inline DEĞİL, /gtag-init.js: Express tarafındaki
               CSP `script-src 'self'` inline script'i blokluyor. Landing cutover
               olunca aynı politikanın arkasına geçeceği için baştan uyumlu yazıldı.
            ⚠️ afterInteractive: sayfa etkileşime hazır olunca yüklenir, LCP'yi
               geciktirmez. Google'ın "head'in hemen sonrası" tavsiyesinin
               Next App Router'daki doğru karşılığı budur. */}
        <Script
          src="https://www.googletagmanager.com/gtag/js?id=AW-18344712328"
          strategy="afterInteractive"
        />
        <Script src="/gtag-init.js" strategy="afterInteractive" />
      </body>
    </html>
  );
}
