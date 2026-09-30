import type { Metadata } from "next";
import localFont from "next/font/local";
import Script from "next/script";
import { YumusakKaydirma } from "@/components/ui/YumusakKaydirma";
import "./globals.css";
/* ⚠️ globals.css'ten SONRA: maket katmani Tailwind tabanini eziyor. */
import "@/styles/maket/index.css";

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
  /* ⚠️ `true` -> `false` (2026-09-30): govde Geist'e gecti, bu ailenin
     sayfada kullanani kalmadi. Kayit duruyor (`--font-sans` yedegi olarak
     cagrilabilir) ama on yukleme hicbir sey kullanmadan dosya indiriyordu;
     ayni gerekce Garamond'da da yazili. */
  preload: false,
});

/* ⚠️⚠️ AĞIRLIK EKSENİ 400-700, ÇÜNKÜ DOSYA ARTIK O KADARINI TAŞIYOR (08-20).
   Archivo değişken sürümü `wght` YANINDA bir `wdth` (genişlik, 62-125) ekseni
   de taşıyordu ve site o ekseni HİÇ kullanmıyor. Ölçüldü: aynı glif sayısında
   `pjs` 26,6 KB iken Archivo 88 KB'dı; fark tam olarak kullanılmayan eksen.
   `fontTools.varLib.instancer` ile `wdth` 100'de sabitlendi, `wght` kullanılan
   banda daraltıldı: **172 KB -> 60 KB (-%65)**.
   ⚠️ NEDEN ÖNEMLİ: bu aile YALNIZ `h1` için taşınıyor (globals.css
      `--font-display`) ve ön yüklendiği için LCP görselinin ÖNÜNDE sıraya
      giriyor. 112 KB, ~1,6 Mbps'te yarım saniyeden fazla.
   ⚠️ `weight` DEĞERİ DOSYAYLA AYNI OLMAK ZORUNDA: "100 900" bırakılsaydı
      tarayıcıya var olmayan bir aralık ilan edilir, aralık dışı istekler
      sentetik kalınlaştırmaya düşerdi. Sayfa 590 kullanıyor, bant içinde.
   ⚠️ Yeniden üretirsen: instancer'ı `{wdth: 100, wght: (400, 700)}` ile koştur
      ve boyutu ÖLÇ; gözle "aynı görünüyor" deme. */
const archivo = localFont({
  src: [
    { path: "../../public/fonts/archivo-var-latin.woff2", style: "normal" },
    { path: "../../public/fonts/archivo-var-latinext.woff2", style: "normal" },
  ],
  weight: "400 700",
  variable: "--font-archivo",
  display: "swap",
  /* ⚠️ `true` -> `false` (2026-09-30): basliklar Space Grotesk'e gecti. */
  preload: false,
});

/* Hero'daki tek italik kelime ("görünür"). Dördüncü aile ama markanın imza
   öğesi ve LCP başlığın içinde — tek kullanımlık dekoratif font değil. */
/* ⚠️⚠️ `preload: true` -> `false` (08-15). Bu aile YALNIZ hero'nun italik imza
   kelimesi için taşınıyordu ve o kelime aynı gün düz fonta çevrildi (kullanıcı:
   "lider kelimesini 'olun' kelimesi gibi yap, aynı font"). Yani `.font-accent`
   sınıfının site genelinde KULLANANI KALMADI.
   `preload: true` kaldığı sürece Next her sayfaya bir `<link rel=preload>`
   koyuyordu ve dosya HİÇBİR ŞEY KULLANMADIĞI HÂLDE indiriliyordu; ölçüldü,
   kaldırmadan önce canlı derlemede gerçekten iniyordu.
   `false` ile: hiçbir öğe sınıfı taşımadığı sürece tarayıcı dosyayı hiç
   istemiyor, yani maliyet sıfır; ama kayıt duruyor, imza kelimesi geri
   istenirse `cls: "font-accent"` tek satırla geri konuyor. */
const garamond = localFont({
  src: [{ path: "../../public/fonts/ebgaramond-it-latinext.woff2", style: "italic" }],
  weight: "400",
  variable: "--font-garamond",
  display: "swap",
  preload: false,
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

/* ——— OUTFIT: YALNIZ MARKA KELİMESİ ———
   08-15 kullanıcı isteği: üst çubuktaki "Okami" yazısı Outfit olsun ve biraz
   kalınlaşsın. Outfit sitede YOKTU, bu yüzden beşinci aile olarak eklendi.
   ⚠️ MALİYETİ BİLEREK KABUL EDİLDİ: 47 KB (32 KB latin + 15 KB latin-ext) ve
      tek bir kelime için. Kullanıcıya alternatif sunuldu (zaten yüklü olan
      Urbanist aynı geometrik sans ailesinden) ve Outfit tercih edildi.
   ⚠️ `preload: false`: marka kelimesi LCP değil, ilk boyamayı bloklamamalı.
      `display: swap` ile yazı önce yedek fontla çıkıp sonra yerine oturuyor.
   ⚠️ LATIN-EXT DE YÜKLENİYOR, gereksiz görünse de bilerek: "Okami" saf ASCII
      ama bu jeton ileride Türkçe bir metne uygulanırsa ı/ş/ğ karakterleri
      yedek fonta düşer ve kelime İKİ FARKLI FONTLA çizilir. Sessiz ve çirkin
      bir kırılma; 15 KB ona karşı ucuz.
   ⚠️ Lisans: SIL Open Font License, ticari kullanıma uygun (deponun varlık
      kuralı: yalnız CC0 veya açık-ticari lisanslı dış varlık). */
/* ——— GEIST: GOVDE ———
   2026-09-30: maket tasarimi canliya alinirken gövde fontu Plus Jakarta
   Sans'tan Geist'e gecti.
   ⚠️ KENDI SUNUCUMUZDAN, Google Fonts linkiyle DEGIL: CSP `font-src` zaten
      `fonts.gstatic.com`a izin veriyor ama `fonts.googleapis.com`dan gelen
      stil dosyasi render'i bloklayan ikinci bir istek demek. Sitedeki oteki
      bes aile de kendi sunucumuzdan geliyor, deseni bozma.
   ⚠️ `preload: true`: gövdeyi bu aile tasiyor, ilk boyamada gerekiyor.
   ⚠️ Lisans: SIL Open Font License (deponun varlik kurali: yalniz CC0 ya da
      acik-ticari lisansli dis varlik). */
const geist = localFont({
  src: [
    { path: "../../public/fonts/geist-var-latin.woff2", style: "normal" },
    { path: "../../public/fonts/geist-var-latinext.woff2", style: "normal" },
  ],
  weight: "400 700",
  variable: "--font-geist",
  display: "swap",
  preload: true,
});

/* ——— SPACE GROTESK: BASLIKLAR ———
   ⚠️ `preload: true`: H1 bu ailede ve H1 sayfanin LCP ogesi.
   ⚠️ LATIN-EXT SART: basliklarda "Görünürlüğünüz", "Sıkça" gibi kelimeler
      var; latin-ext olmadan ı/ş/ğ yedek fonta duser ve baslik IKI FARKLI
      FONTLA cizilir.
   ⚠️ Lisans: SIL Open Font License. */
const grotesk = localFont({
  src: [
    { path: "../../public/fonts/spacegrotesk-var-latin.woff2", style: "normal" },
    { path: "../../public/fonts/spacegrotesk-var-latinext.woff2", style: "normal" },
  ],
  weight: "400 700",
  variable: "--font-grotesk",
  display: "swap",
  preload: true,
});

const outfit = localFont({
  src: [
    { path: "../../public/fonts/outfit-var-latin.woff2", style: "normal" },
    { path: "../../public/fonts/outfit-var-latinext.woff2", style: "normal" },
  ],
  weight: "100 900",
  variable: "--font-outfit",
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  metadataBase: new URL("https://www.okamihub.com"),
  /* ⚠️⚠️ TELEFON OTOMATİK ALGILAMASI KAPALI (2026-09-11). iOS Safari sayfadaki
     uzun rakam dizilerini kendiliğinden `tel:` bağlantısına çeviriyor ve bunu
     React hidrasyondan ÖNCE yapıyor. İki sonucu ölçüldü (iPhone simülatörü):
       1. Her yüklemede hidrasyon uyuşmazlığı: sunucu `1130913574` düz metin
          basıyor, istemci `<a href="tel:1130913574">` görüyor, React ağacı
          yeniden kuruyor.
       2. O numara telefon DEĞİL, künyedeki VERGİ KİMLİK NUMARASI
          (`lib/kunye.ts`). Aranabilir bir bağlantıya dönüşüyordu.
     ⚠️ Açma. Gerçek telefon numarası eklenirse elle `<a href="tel:">` yaz. */
  formatDetection: { telephone: false },
  /* ⚠️⚠️ BAŞLIK VE AÇIKLAMA KULLANICININ SEO BRIEF'İNDEN BİREBİR (2026-09-19).
     ⚠️ "yapay zeka" BURADA ŞAPKASIZ, bilerek: gövde metninde "zekâ" yazıyoruz
        ama aranan biçim şapkasız olanı ve meta alanları arama sonucunda
        eşleşmek için var. İkisini birbirine benzetme.
     ⚠️ Birincil anahtar kelime "yapay zeka görünürlüğü"; başlık onunla
        BAŞLIYOR, marka sona gidiyor. Sıralamayı değiştirme.
     ⚠️ ÖLÇÜLDÜ (09-19): başlık 56, açıklama 147 karakter. Sınırlar 60 ve 160;
        uzatırsan yeniden ölç, göz kararı verme. */
  /* ⚠️⚠️ 2026-09-20: BAŞLIK VE AÇIKLAMA PDF ÇALIŞMASINDAN (kullanıcı
     "OKAMIHUB SEO CÜMLE VE TASARIM ÇALIŞMASI" belgesini verdi ve çelişkide
     PDF'in geçerli olduğunu söyledi). 09-19 brief'indeki metin geri alındı:
       eski: "Yapay Zeka Görünürlüğü Platformu | GEO ve AI SEO | Okami"
     ⚠️ MARKA ÖNDE: bu turda sıralama tersine döndü. Anahtar kelimeyi başa
        almak SEO refleksidir ama karar kullanıcının; değiştirmeden önce sor.
     ⚠️ "Görünürlük" DOĞRU YAZIM. PDF'te "Görünürlülük" geçiyor, o bir yazım
        hatası; başlık arama sonucunda görünen yer, hatalı yazım oraya
        konmaz. */
  title: "Okami Hub | Yapay Zekâ Görünürlük Platformu",
  description:
    "Yapay zekâda görünür olun. Okami\u2019nin sunduğu AI SEO ve GEO hizmeti ile yapay zekâdan müşteri kazanın, indirimleri kaçırmayın.",
  openGraph: {
    title: "Okami Hub | Yapay Zekâ Görünürlük Platformu",
    description:
      "Yapay zekâda görünür olun. AI SEO ve GEO hizmetiyle yapay zekâdan müşteri kazanın.",
    siteName: "Okami",
    locale: "tr_TR",
    type: "website",
    /* ⚠️⚠️ `images` HÂLÂ YOK — BAĞLANTI PAYLAŞIMLARINDA ÖNİZLEME GÖRSELİ
       ÇIKMIYOR. 08-08 SEO denetiminde 11 sayfanın 11'inde de eksik olduğu
       ölçüldü: WhatsApp, X, LinkedIn, Slack'e atılan her okamihub.com
       bağlantısı görselsiz, çıplak metin olarak görünüyor.
       ⚠️ BURAYA RASTGELE BİR GÖRSEL KOYMA. Elde 1200×630 oranında hazır bir
          varlık yok; `-afis` dosyaları video posterleri (yanlış oran),
          `panel-overview-dark-v2.webp` panel ekran görüntüsü. Ne görüneceği
          bir TASARIM kararı, kullanıcıya soruldu — karar gelince ya statik
          bir dosya ya `opengraph-image.tsx` (ImageResponse) eklenecek.
       ⚠️ `og:url` BİLEREK YOK: kök layout'a yazılsaydı TÜM alt sayfalar ana
          sayfanın adresini bildirir, bu hiç olmamasından kötü. Kanonik adres
          zaten her sayfada `alternates.canonical` ile doğru veriliyor. */
  },
  /* Kart tipi: görsel eklendiğinde büyük kart çıksın diye şimdiden ayarlı. */
  twitter: {
    card: "summary_large_image",
    title: "Okami Hub | Yapay Zekâ Görünürlük Platformu",
    description:
      "Yapay zekâda görünür olun. AI SEO ve GEO hizmetiyle yapay zekâdan müşteri kazanın.",
  },
  alternates: { canonical: "/" },
};

/* ——— YAPISAL VERİ ———
   ⚠️⚠️ `offers` BLOĞU KALDIRILDI, GERİ EKLEME (kullanıcı kararı, 08-08).
      Burada "Ücretsiz ₺0 · Pro ₺2.990 · Ajans ₺9.990" yazıyordu ve eski not
      "rakamlar config/plans.js ile birebir" diyordu. İkisi de doğruydu ama
      MESELE O DEĞİLDİ: sayfanın kendi fiyat bölümü ₺10.000 / ₺15.000 /
      ₺20.000 gösteriyor (SEO, Yapay Zeka ve SEO + AI SEO Paketi Pro). Yani
      arama motorlarına ve AI motorlarına, sitede görünenin 5-7 KATI DÜŞÜK
      fiyat bildiriliyordu.
      ⚠️ Billing kataloğu (`config/plans.js`) ile İLAN EDİLEN fiyat AYNI ŞEY
         DEĞİL: katalog iyzico paketlerini sürüyor, landing danışmanlık
         paketleri satıyor ve ücretli kademelerin CTA'sı `#iletisim`.
         Kataloğu buraya yansıtmak bu yüzden yanlış.
      ⚠️ Fiyat artık TEK YERDE yaşıyor: `Pricing.tsx`. Yapısal veriye fiyat
         koyacaksan önce o iki kaynağı gerçekten eşitle, yoksa sapma geri
         gelir — üstelik bu sefer sessizce, çünkü kimse JSON-LD'ye bakmıyor.
   ⚠️ Zengin sonuçlarda fiyat görünmemesi bilinçli bedel. */
/* ——— SİTE GENELİ YAPISAL VERİ ———
   ⚠️⚠️ ADRES ASLA GİRMEYECEK. Kayıtlı adres kullanıcının EV adresi; yalnız
      yasal sayfalarda ve footer'da durur. `Organization`a `address` eklemek
      onu her sayfaya, oradan da AI cevaplarına ve harita yüzeylerine taşır.
      Gerekçenin tamamı `lib/kunye.ts`te.
   ⚠️ Şahıs şirketi: `legalName` YOK, ® / ™ YOK (tescil yok).

   ⚠️ `Organization` 08-09'da EKLENDİ. Öncesinde sitede yalnız
      `SoftwareApplication` vardı, yani marka bir VARLIK olarak hiç tanımlı
      değildi — yapay zekâ motorları "Okami kimdir" sorusunu varlık
      grafiğinden cevaplıyor ve tanım yoksa marka bağlamsız kalıyor.
   ⚠️ `sameAs` 08-17'de DOLDURULDU (X + LinkedIn + Instagram). Kural aynen
      duruyor: yalnız GERÇEKTEN açılmış profiller girer, sahte veya boş profil
      bağlamak varlık eşleştirmesini bozar. Yeni profil açılınca hem buraya
      hem footer'a ekle, ikisi ayrışmasın. */
const KURULUS = {
  "@type": "Organization",
  "@id": "https://www.okamihub.com/#kurulus",
  name: "Okami",
  url: "https://www.okamihub.com/",
  /* ⚠️⚠️ `/logo.svg`E GERİ DÖNME — O DOSYA REBRAND ÖNCESİ YER TUTUCU.
     `public/logo.svg` (Express'ten servis ediliyor, `next.config.ts`teki
     EXPRESS_YOLLARI listesinde) `aria-label="GEO SaaS"` taşıyan mor-mavi
     gradyanlı bir kare; sitenin hiçbir yerinde kullanılmıyor. Şema onu marka
     logosu diye bildirince arama ve AI motorlarına eski kimlik gidiyordu.
     Buradaki yol Next'in kendi `public/img/`inden geliyor (`/img/*` Express'e
     proxy'lenmiyor) ve Nav, footer, og-kartı hepsi aynı işareti kullanıyor.
     ⚠️ `inLanguage` KALDIRILDI: schema.org'da yalnız CreativeWork alt
        türlerinde tanımlı, Organization'da geçersiz. WebSite ve
        SoftwareApplication düğümlerindeki kullanım GEÇERLİ, onlara dokunma. */
  logo: "https://www.okamihub.com/img/logo-okami-mark-moon.svg",
  /* ⚠️⚠️ 08-17'de DOLDURULDU. Üstteki not "profil açıldıkça buraya ekle" diyordu
     ve LinkedIn + Instagram açıldı. Bu alan bu şemanın en değerli parçası:
     varlık eşleştirmesi, "Okami kimdir" sorusunun cevabını marka adından değil
     BAĞLANMIŞ PROFİLLERDEN kuruyor.
     ⚠️ Yalnız GERÇEKTEN AÇILMIŞ profiller: sahte veya boş profil bağlamak
        eşleştirmeyi bozar (üstteki notun asıl uyarısı buydu). Yeni profil
        açılmadan buraya satır ekleme.
     ⚠️ LinkedIn adresi `/about/` EKİ OLMADAN: o bir alt sayfa, kanonik profil
        adresi değil. `sameAs` kanonik adresi ister, yoksa aynı varlık iki ayrı
        düğüm gibi görünür.
     ⚠️ Footer'daki bağlantılarla AYNI adresler olmak zorunda
        (`components/sections/Footer.tsx`). İkisi ayrışırsa motorlar sayfada
        gördüğü bağlantıyla şemada bildirileni eşleştiremez. */
  sameAs: [
    "https://x.com/okamigeo",
    "https://www.linkedin.com/showcase/okami-hub/",
    "https://www.instagram.com/okamihub.co/",
    /* ⚠️ 2026-09-19: Pinterest eklendi. Kullanıcı `pin.it/1mIZv5bLS` kısa
       bağlantısını verdi; ÇÖZÜLDÜ ve kanonik hâli buraya yazıldı.
       ⚠️⚠️ KISA BAĞLANTIYI (`pin.it/...`) BURAYA YAZMA: yönlendirici bir
          adres, `sameAs` ise varlığın KENDİ kanonik adresini ister. Ayrıca
          çözülen adres `?invite_code=...&sender=...` parametreleri taşıyordu;
          ikisi de kişisel davet izleri, yayımlanmamalı ve profilin kimliğinin
          parçası değil. */
    "https://www.pinterest.com/okami_hub/",
  ],
} as const;

const jsonLd = [
  {
    "@context": "https://schema.org",
    ...KURULUS,
  },
  {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": "https://www.okamihub.com/#site",
    name: "Okami",
    url: "https://www.okamihub.com/",
    inLanguage: "tr-TR",
    publisher: { "@id": "https://www.okamihub.com/#kurulus" },
    /* ⚠️⚠️ `SearchAction` KALDIRILDI (08-19, Search Console bildirdi).
       Eskiden burada `/sss?q={search_term_string}` hedefli bir SearchAction
       vardı ve kendi uyarısı şunu diyordu: "çalışmayan bir uca işaret eden
       şema, hiç şema olmamasından kötü". Ölçüm o uyarıyı haklı çıkardı.

       ÖLÇÜLEN İKİ SEBEP:
       1) SUNUCU HTML'İ HER `q` İÇİN AYNI. `/sss` ile `/sss?q=abrakadabra`
          bayt bayt aynı (157.487 bayt), sayfada arama kutusu markup'ı da yok.
          Arama tamamen istemci tarafında, hidrasyondan SONRA çalışıyor; yani
          hedef adres, spesifikasyonun istediği anlamda bir "arama sonucu
          sayfası" DÖNDÜRMÜYOR.
       2) SAYFA KENDİ ADRESİNİ DEĞİŞTİRİYOR. `SssMerkezi` `q`yu okuyup
          `searchParams.set` ile geri yazıyor; o çağrı süslü parantezleri
          yüzde-kodluyor ve `replaceState` adresi
          `?q=%7Bsearch_term_string%7D` yapıyor. Google, oluşturma sırasındaki
          bu adres değişimini YÖNLENDİRME sayıyor ve "Page with redirect"
          doğrulaması sürekli başarısız oluyordu.

       ⚠️ Google sitelinks arama kutusu özelliğini zaten geri çekiyor, yani bu
          alan pratikte bir şey kazandırmıyordu; bedeli ise tekrarlayan bir
          Search Console hatasıydı.
       ⚠️ GERİ EKLEMEK İSTERSEN ŞARTI: `/sss?q=X` SUNUCUDAN filtrelenmiş sonuç
          döndürmeli (istemci filtresi yetmez) ve sayfa kendi adresini yeniden
          yazmamalı. İkisi sağlanmadan eklemek aynı hatayı geri getirir. */
  },
  /* ——— SoftwareApplication (SaaS) ———
     ⚠️⚠️ 09-19: ÜRÜNÜN NE OLDUĞU AÇIKÇA YAZILDI (kullanıcının SEO brief'i).
        Eskiden yalnız ad + kategori + platform vardı; arama motorları ve AI
        motorları ürünün NİTELİĞİNİ buradan okuyamıyordu.
     ⚠️ `applicationCategory` İKİ DEĞER TAŞIYOR ve bu bilerek: schema.org'un
        tanıdığı kanonik değer `BusinessApplication`, ikincisi ise brief'in
        istediği serbest metin ("AI SEO"). Kanonik olanı SİLME; tek başına
        "AI SEO" yazmak schema.org sözlüğünde karşılığı olmayan bir değerdir
        ve doğrulayıcılar uyarı verir.
     ⚠️ `description` meta açıklamasının KOPYASI DEĞİL: meta tıklama için
        yazılır, bu alan ürünü tanımlar. İkisini eşitleme.
     ⚠️ `offers` BİLEREK YOK; gerekçesi bu dizinin başındaki nota yazılı
        (ilan edilen fiyat ile billing kataloğu ayrı şeyler). */
  {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    "@id": "https://www.okamihub.com/#yazilim",
    name: "Okami",
    alternateName: "Okami Hub",
    applicationCategory: ["BusinessApplication", "AI SEO"],
    applicationSubCategory: "Generative Engine Optimization (GEO)",
    operatingSystem: "Web",
    inLanguage: "tr-TR",
    url: "https://www.okamihub.com/",
    description:
      "Yapay zeka görünürlüğü platformu. Markanızın ChatGPT, Gemini, Grok, Perplexity, Claude, Copilot ve Google AI Overviews dahil 8 yapay zeka motorundaki görünürlüğünü ölçer, rakiplerle karşılaştırır ve öncelikli aksiyonları çıkarır.",
    featureList: [
      "Yapay zeka görünürlüğü ölçümü",
      "GEO (Generative Engine Optimization) analizi",
      "AI SEO analizi",
      "Marka anılma ve kaynak gösterimi takibi",
      "Sorgu ve prompt kapsaması",
      "Rakip karşılaştırması",
      "Görünürlük skoru ve performans takibi",
      "Öncelikli aksiyonlar",
    ],
    publisher: { "@id": "https://www.okamihub.com/#kurulus" },
  },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="tr"
      className={`${geist.variable} ${grotesk.variable} ${pjs.variable} ${archivo.variable} ${urbanist.variable} ${garamond.variable} ${outfit.variable}`}
    >
      <body>
        <a className="skip" href="#main">
          İçeriğe geç
        </a>
        {/* ⚠️ "Yağ gibi" kaydırma — reduce-motion ve dokunmatikte KENDİNİ
            KURMUYOR, gerekçeler bileşende. Native scrollY korunuyor, yani
            sticky bölümler ve `useScroll` sürücüleri etkilenmiyor. */}
        <YumusakKaydirma />
        {children}
        {/* ⚠️⚠️ DAR EKRAN MENUSU HER SAYFADA LAZIM, yalniz ana sayfada
            degil: `MaketNav` artik alt sayfalarda da kullaniliyor ve hamburger
            dugmesini bu betik aciyor. `page.tsx`te kalsaydi /blog, /sss gibi
            sayfalarda menu acilmazdi. */}
        <Script src="/maket/menu.js" strategy="afterInteractive" />
        {/* ⚠️⚠️ UST MENUNUN KAYDIRMA DAVRANISI BURADA (`.yapisik`): kapsul
            kaydirinca daralip acik renge donuyor. Navbar artik alt sayfalarda
            da kullanildigi icin bu betik de HER SAYFADA lazim.
            Ayni dosyada footer "basa don" dugmesi ve hero bulut videosunun
            gorunurluk kapisi da var; ucu de maketin satir ici bloklarindan
            geldi ve ilk tasimada atlanmislardi. */}
        <Script src="/maket/sayfa.js" strategy="afterInteractive" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />

        {/* ——— ÇEREZ RIZA KAPISI ———
            ⚠️⚠️ GOOGLE ADS ETİKETİ ARTIK BURADAN YÜKLENMİYOR. Eskiden iki
               <Script> vardı (gtag/js + /gtag-init.js) ve ikisi de rıza olmadan
               çalışıyordu; ölçüldü: sayfa açılır açılmaz _gcl_au (90 gün) ve
               .doubleclick.net test_cookie yazılıyor, yeniden pazarlama listesi
               çağrıları gidiyordu. Etiketi artık /cerez.js yüklüyor. ⚠️ 08-15'ten
               beri kip "advanced": etiket her sayfada yükleniyor ama `consent
               default` hepsini `denied` başlattığı için RIZA GELENE KADAR ÇEREZ
               YAZILMIYOR. (Bu satır 08-22'ye kadar "yalnızca açık rıza sonrası"
               diyordu, kodun tersi.) `gtag-init.js` bu yüzden SİLİNDİ.
            ⚠️⚠️ `beforeInteractive` ŞART, `afterInteractive` DEĞİL. Rıza kapısı
               sayfadaki İLK script olmalı: `consent default denied` bloğu
               gtag.js'ten önce çalışmazsa Google'ın kendi uyarısıyla
               "default'lar çalışmaz". Ayrıca tercih çerezi boyamadan önce
               okunuyor, yani bant flash etmiyor.
               ⚠️ `beforeInteractive` YALNIZCA root layout'ta çalışır. Bu bileşeni
                  sayfa seviyesine taşıma.
            ⚠️ Gerekçelerin tamamı (neden advanced kip, neden çerez, neden üç eşit
               buton) public/cerez.js dosyasının başında. Oynatmadan önce oku. */}
        <Script src="/cerez.js" strategy="beforeInteractive" />
      </body>
    </html>
  );
}
