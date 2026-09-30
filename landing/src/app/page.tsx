import { YeniLanding } from "@/components/landing/YeniLanding";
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
   ⚠️⚠️ BETIKLER DUZ `<script defer>`, `next/script` DEGIL. Once
      `next/script strategy="afterInteractive"` kullanildi ve OLCUMDE
      CALISMADI: URL'ler HTML'e giriyor ama gercek `<script>` etiketi
      hidrasyondan SONRA enjekte ediliyor, yani calismalari React'in
      hidrasyonuna bagli kaliyor (olculdu: tur sekmesi 0, ASCII kurt 0
      karakter). Bunlar duz DOM betikleri, React'e ihtiyaclari yok.
      `defer` ile tarayici onlari HTML ayristirildiktan SONRA, DOMContentLoaded'
      dan ONCE ve YAZILDIKLARI SIRADA calistiriyor.
   ⚠️ `defer` SART, `async` DEGIL: sira onemli (`panel.js` sahneyi kuruyor,
      `sahne.js` onun uzerine turu isliyor).
   ⚠️ Betikler yalnizca ILK yuklemede calisir. Bu sayfa sitenin giris
      noktasi ve ic baglantilar capa; bir gun istemci tarafi gezinmeyle
      buraya donulurse davranislar olu kalir, o zaman React bilesenlerine
      cevrilmeleri gerekir.
   ═══════════════════════════════════════════════════════════════════════ */

export default function Page() {
  return (
    <>
      <main id="main">
        <YeniLanding />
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
      <script src="/maket/panel.js" defer />
      <script src="/maket/sahne.js" defer />
      <script src="/maket/soz.js" defer />
      <script src="/maket/fiyat.js" defer />
      <script src="/maket/sss.js" defer />
      <script src="/maket/iletisim.js" defer />
      <script src="/maket/is-akisi.js" defer />
      <script src="/maket/menu.js" defer />
      <script src="/maket/hero-ascii-kurt.js" defer />
      <script src="/maket/hero-cta.js" defer />
    </>
  );
}
