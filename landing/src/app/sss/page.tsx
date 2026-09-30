import type { Metadata } from "next";
import Link from "next/link";
import { AltSayfa } from "@/components/ui/AltSayfa";
import { SssMerkezi } from "@/components/ui/SssMerkezi";
import { ArrowRight } from "@/components/ui/Icons";
import { SSS, SSS_KATEGORILER } from "@/lib/sss";

export const metadata: Metadata = {
  title: "Yapay Zekâ, GEO ve SEO Hakkında Merak Edilenler · Okami",
  description:
    "GEO nedir, SEO'dan farkı ne, markanız ChatGPT'de neden görünmüyor? Yapay zekâ görünürlüğü hakkında en çok sorulanlar ve kısa, net cevapları.",
  alternates: { canonical: "/sss" },
  openGraph: {
    title: "Yapay Zekâ, GEO ve SEO Hakkında Merak Edilenler · Okami",
    description:
      "Aradığınız kısa cevabı burada bulun. GEO, yapay zekâ görünürlüğü ve SEO hakkında en çok sorulan sorular.",
    url: "/sss",
    type: "article",
  },
};

/* ——— SSS / BİLGİ MERKEZİ ———
   Kullanıcı isteği (08-08): klasik "yüz soru tek accordion" listesi değil,
   kategori > kısa cevap > detaylı rehber > hizmet > CTA zinciri kuran bir hub.

   ⚠️⚠️ ROTA `/sss`. Nav ve footer eskiden `/#sss`e (ana sayfadaki SSS bölümü)
      gidiyordu, ikisi de buraya çevrildi. Ana sayfadaki bölüm DURUYOR ve
      durmalı: orası dört soruluk bir tanıtım, burası tam liste. İkisini
      birleştirme, ana sayfanın akışı bozulur.
      ⚠️ `/sss.html` (eski Express sayfası, 22 soru) `next.config.ts`te KALICI
         yönlendirmeyle buraya bağlandı. O adres `public/sitemap.xml`de kayıtlı
         olduğu için bağlantı kırılamazdı.

   ⚠️⚠️ YAPILANDIRILMIŞ VERİ: YALNIZCA BreadcrumbList. FAQPage İŞARETLEMESİ
      BİLEREK YOK. Google 2023'te FAQ zengin sonuçlarını devlet ve sağlık
      siteleri dışında kaldırdı; bugün eklemek görünür bir kazanç sağlamıyor,
      buna karşılık soruların tamamını ikinci kez JSON olarak taşımak sayfa ağırlığı ve
      iki kopyanın ayrışma riski demek. Breadcrumb ise hâlâ destekleniyor ve
      gerçekten anlam taşıyor. Karar değişirse ikisini AYNI veriden üret,
      elle ikinci bir liste yazma.

   ⚠️⚠️ ACCORDION KAPALIYKEN DE İÇERİK HTML'DE. `SssMerkezi` native `<details>`
      kullanıyor, `AnimatePresence` DEĞİL. Gerekçe o dosyada; sayfanın tüm SEO
      ve AI görünürlüğü değeri buna bağlı, deseni değiştirme.

   ⚠️ H1 tek: sayfa başlığı. Kategoriler H2, sorular H3 (SssMerkezi içinde).
      Araya başka bir başlık seviyesi sokma. */

/* ⚠️ Breadcrumb hem görünür gezinti hem yapılandırılmış veri olarak AYNI
   diziden üretiliyor; ikisi ayrışamaz. */
const IZ = [
  { ad: "Ana sayfa", href: "/" },
  { ad: "SSS", href: "/sss" },
];

const SITE = "https://www.okamihub.com";

/* ——— YAPISAL VERİ ———
   ⚠️⚠️ `FAQPage` 08-09'da EKLENDİ ve BU SAYFANIN EN DEĞERLİ PARÇASI.
      Öncesinde sayfada soru-cevapların tamamı GÖRSEL olarak vardı ama makine okunur
      karşılığı yoktu; yalnız `BreadcrumbList` basılıyordu. Yapay zekâ
      motorları soru-cevap yapısını doğrudan alıntılıyor ve bu şema o
      eşleşmeyi birebir kolaylaştırıyor.
      ⚠️ Bunun eksikliği ayrıca TUTARSIZLIKTI: ürünün sattığı şey tam olarak
         "eksik yapısal sinyalleri üretip yayına almak".

   ⚠️⚠️ CEVAP METNİ `lib/sss.ts`TEN GELİYOR, BURADA YENİDEN YAZILMIYOR.
      Şemadaki cevap ile ekranda görünen cevap AYNI olmak zorunda — Google
      "gizli/farklı içerik" saydığı yapısal veriyi yok sayıyor, hatta manuel
      işlem uygulayabiliyor. `cevap` dizisi paragraflardan oluşuyor, tek
      metne birleştiriliyor.

   ⚠️ `acceptedAnswer.text` düz metin: HTML gömme, sss.ts'te zaten işaretleme
      yok ve olsaydı da kaçırılması gerekirdi. */
const breadcrumbLd = {
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: IZ.map((x, i) => ({
    "@type": "ListItem",
    position: i + 1,
    name: x.ad,
    item: `${SITE}${x.href === "/" ? "" : x.href}`,
  })),
};

const sssLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  "@id": `${SITE}/sss#faq`,
  inLanguage: "tr-TR",
  mainEntity: SSS.map((s) => ({
    "@type": "Question",
    name: s.soru,
    acceptedAnswer: {
      "@type": "Answer",
      text: s.cevap.join(" "),
    },
  })),
};

const yapisalVeri = [breadcrumbLd, sssLd];

export default function Sss() {
  return (
    <AltSayfa>
      <main id="main" className="bg-bg izgara-hafif min-h-svh">
        <div className="ic">
          {/* ——— İZ (breadcrumb) ———
              ⚠️ `aria-label` şart: sayfada birden fazla `nav` var (kategori
                 navigasyonu da bir nav), ekran okuyucu ikisini ayırt etmeli.
              ⚠️ Son öğe bağlantı DEĞİL, `aria-current="page"` taşıyan span:
                 bulunduğun sayfaya bağlantı vermek gürültü. */}
          <nav aria-label="Sayfa yolu" className="sayfa-iz text-t3 text-sm">
            <ol className="flex flex-wrap items-center gap-2">
              {IZ.map((x, i) => (
                <li key={x.href} className="flex items-center gap-2">
                  {i > 0 && (
                    <span aria-hidden className="text-t3/60">
                      /
                    </span>
                  )}
                  {i === IZ.length - 1 ? (
                    <span aria-current="page" className="text-t2">
                      {x.ad}
                    </span>
                  ) : (
                    <Link href={x.href} className="hover:text-t1 inline-flex min-h-11 items-center transition-colors duration-200">
                      {x.ad}
                    </Link>
                  )}
                </li>
              ))}
            </ol>
          </nav>

          {/* ⚠️ BASLIK BLOGU ORTALI (2026-10-01), oteki alt sayfalarla ayni
              kalip (`.sayfa-ust`, `styles/maket/sayfa.css`). Once sola
              yasliydi ve Tailwind `text-h2` ile ayri bir olcekten geliyordu.
              ⚠️ IZ (breadcrumb) SOLA YASLI KALIYOR: o bir konum gostergesi,
                 sayfanin baslik blogunun parcasi degil. */}
          <div className="sayfa-ust">
            <p className="hero-goz">SIK SORULANLAR</p>
            <h1>Yapay Zekâ, GEO ve SEO Hakkında Merak Edilenler</h1>
            <p className="sayfa-ozet">
              Aradığınız kısa cevabı burada bulun. Daha fazlasını öğrenmek istediğiniz konularda
              hazırladığımız detaylı rehberlere geçin.
            </p>
          </div>

          <SssMerkezi />

          {/* ⚠️ 08-08: KAPANIŞ ÇAĞRISI KARTI KALDIRILDI (kullanıcı isteği).
              Burada `bg-panel` zeminli bir kart vardı: "Markanız yapay zekâda ne
              kadar görünür?" + `/#iletisim`e giden "Okami ile görüşün" düğmesi.
              ⚠️ Geri koyacaksan: sayfanın tek dönüşüm yolu artık aşağıdaki "Ana
                 sayfaya dön" bağlantısı ve nav/footer — yani soruları okuyan
                 kişiye doğrudan bir iletişim çağrısı KALMADI. Bu bilinçli bir
                 kayıp; başka bir yere CTA eklemeden kaldırma kararını verme. */}
          {/* ⚠️ Sayfa dibindeki çıkış: uzun bir listenin sonunda okuyucu
              footer'a inmeden ana sayfaya dönebilmeli. Diğer içerik
              sayfalarıyla aynı desen. */}
          <Link href="/" className="sayfa-don">
            Ana sayfaya dön
            <ArrowRight className="size-4" />
          </Link>
        </div>
      </main>

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(yapisalVeri) }}
      />
    </AltSayfa>
  );
}

/* ⚠️ Kullanılmayan importu bırakmamak için: `SSS` ve `SSS_KATEGORILER` bu
   dosyada doğrudan render edilmiyor, `SssMerkezi` içinden okunuyor. Buradaki
   tek kullanımları aşağıdaki tutarlılık kontrolü. Build sırasında çalışır ve
   veri ile kategori listesi ayrışırsa derlemeyi DURDURUR: kategori kimliği
   olmayan bir girdi sessizce sayfadan düşerdi. */
const GECERLI = new Set(SSS_KATEGORILER.map((k) => k.id));
for (const s of SSS) {
  if (!GECERLI.has(s.kategori)) {
    throw new Error(`SSS girdisi bilinmeyen kategoride: ${s.id} → ${s.kategori}`);
  }
}
