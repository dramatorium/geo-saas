import Script from "next/script";
import { ANA_SAYFA_SSS } from "@/lib/anaSayfaSss";
import { YeniLanding } from "@/components/landing/YeniLanding";
import { MaketVaka } from "@/components/landing/MaketVaka";
import { MobilKabuk } from "@/components/ui/MobilKabuk";

/* ═══════════════════════════════════════════════════════════════════════
   ANA SAYFA — 2026-09-30'da maket tasarimina gecti.

   ⚠️⚠️ ONCEKI SAYFA 249 SATIRDI ve on bir bolum cagiriyordu (Nav, Hero,
      Anlat, GeoAnlatim, Buyume, AraCagri, BasariHikayeleri, Guvence,
      Pricing, Faq, Contact, Footer, MobilKabuk). Hepsinin bilesen dosyasi
      DISKTE DURUYOR, yalnizca bu sayfadan cagrilmiyorlar; deponun kurali
      bu (bkz. Statement.tsx, Odak.tsx, Capabilities.tsx). Geri almak icin
      bu dosyayi git gecmisinden cikarmak yeterli.
   ⚠️ `<main id="main">` SART: layout'taki "icerige atla" baglantisi o
      capaya gidiyor.
   ⚠️⚠️ BETIKLER `next/script`, DUZ `<script>` DEGIL. Bir ara duz
      `<script src defer />` denendi ve HIDRASYONU BOZDU: React 19 `src`li
      script ogelerini istemcide `<head>`e tasiyor, sunucu ise onlari
      yazildiklari yerde basiyor; fark React error #418 uretiyor ve React
      butun agaci istemcide yeniden ciziyor (olculdu: etiketler cikarilinca
      hata kayboluyor, geri konunca donuyor).
   ⚠️⚠️ "next/script CALISMIYOR" diye bir ara not dusulmustu, YANLISTI:
      o olcum `next dev` uzerinde yapilmisti ve dev bu kurulumda hic
      hidrate olmuyor, dolayisiyla hidrasyona bagli her sey olu goruinuyor.
      Uretim derlemesinde calisiyor. Bu dosyadaki davranislari bir daha
      olcerken DEV DEGIL uretim derlemesini kullan.
   ⚠️ Betikler yalnizca ILK yuklemede calisir. Bu sayfa sitenin giris
      noktasi ve ic baglantilar capa; bir gun istemci tarafi gezinmeyle
      buraya donulurse davranislar olu kalir, o zaman React bilesenlerine
      cevrilmeleri gerekir.
   ═══════════════════════════════════════════════════════════════════════ */

export default function Page() {
  return (
    <>
      {/* ⚠️⚠️ FAQPage YAPISAL VERISI. Ana sayfada on dort soru ve cevabi
          GORUNUR halde duruyordu ama semasi yoktu; arama sonucunda soru-cevap
          bloklari ancak bu semayla cikiyor.
          ⚠️ `/sss` sayfasinin da kendi `FAQPage`i var (45 soru). Ayni SSS'i
             iki URL'de yayinlamak Google'in istemedigi bir durum; ORTUSME
             OLCULDU: 14 sorudan yalnizca 2 tanesi `/sss` ile ayni. Ana sayfaya
             soru eklerken bu orani yeniden olc.
          ⚠️ Soru metinleri `lib/anaSayfaSss.ts`ten, yani isaretlemeyle TEK
             KAYNAKTAN; nobetci test ikisinin ayrismadigini kolluyor. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "FAQPage",
            "@id": "https://www.okamihub.com/#sss",
            mainEntity: ANA_SAYFA_SSS.map((g) => ({
              "@type": "Question",
              name: g.soru,
              acceptedAnswer: { "@type": "Answer", text: g.cevap },
            })),
          }),
        }}
      />
      <main id="main">
        {/* ⚠️ Basari hikayeleri BURADA uretiliyor, `YeniLanding`in icinde
            degil: o bilesen istemci tarafinda ve vaka verisi sunucuda
            kalmali (gerekce `MaketVaka.tsx` basinda). */}
        <YeniLanding vakaBolumu={<MaketVaka />} />
      </main>
      {/* ⚠️⚠️ TELEFONDAKI YAPISKAN ALT CTA. Mobilde hero'nun ana eylemi
          ekrandan ciktiktan sonra sayfanin kalaninda tek bir donusum yolu
          kalmiyordu; bu cubuk onu kapatiyor (gerekce ve olcumler
          `MobilKabuk.tsx` basinda).
          ⚠️ DORT CAPAYA BAGLI, ucu bu sayfada karsilanmali:
            `#hero-cta`      -> hero formu (YeniLanding, hero-cta)
            `#iletisim`      -> iletisim bolumu (zaten vardi)
            `[data-ana-eylem]` -> bento ucretsiz karti, fiyat birincil CTA,
                                  footer cagri hapi
            `#kapanis`       -> YOK ve gerek yok: eski kapanis karti
                                2026-09-20'de kaldirilmisti, isini artik
                                footer cagri bandi goruyor ve o zaten
                                `data-ana-eylem` tasiyor.
          ⚠️ Capalardan biri kaybolursa ilgili gozcu SESSIZCE devre disi
             kaliyor, hata vermiyor; cubuk o eylem ekrandayken de acik
             kaliyor. Bolum silerken bunu kontrol et.
          ⚠️ Footer'dan SONRA: sabit konumlu, DOM sirasi yalniz odak
             sirasini etkiliyor ve cubuk sayfanin sonunda gelmeli. */}
      <MobilKabuk />
      <Script src="/maket/panel.js" strategy="afterInteractive" />
      <Script src="/maket/sahne.js" strategy="afterInteractive" />
      <Script src="/maket/soz.js" strategy="afterInteractive" />
      <Script src="/maket/fiyat.js" strategy="afterInteractive" />
      <Script src="/maket/sss.js" strategy="afterInteractive" />
      <Script src="/maket/iletisim.js" strategy="afterInteractive" />
      <Script src="/maket/is-akisi.js" strategy="afterInteractive" />
      <Script src="/maket/hero-ascii-kurt.js" strategy="afterInteractive" />
      <Script src="/maket/hero-cta.js" strategy="afterInteractive" />
    </>
  );
}
