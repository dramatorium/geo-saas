import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AltSayfa } from "@/components/ui/AltSayfa";
import { ArrowRight } from "@/components/ui/Icons";
import { blogYazisi, tarihYaz } from "@/lib/blogVerisi";
import { rehberBul } from "@/lib/rehberler";
import { AiOzetle } from "@/components/ui/AiOzetle";
import { YaziIcindekiler } from "@/components/ui/YaziIcindekiler";

/* Blog yazısı gövdesi. `blog/page.tsx`in notu bunu istiyordu: "yazı gövdeleri
   için ayrı bir blog/[dilim]/page.tsx gerekecek — ilk yazıyla birlikte
   açılmalı." İlk iki yazıyla birlikte açıldı.

   ⚠️ Bölüm biçimi rehberlerle ORTAK (`RehberBolum`); iki içerik türü de aynı
      kabuktan basılıyor. Fark konum: rehber kalıcı başvuru metni, yazı tarihli
      gözlem — bu yüzden burada tarih `<time>` ile işaretli. */

/* ⚠️⚠️ BOŞ DÖNÜYOR, BİLEREK. Yazılar artık veritabanında ve landing imajı
   derlenirken `api:3000` AYAKTA DEĞİL; burada veri çekmek `next build`i
   ECONNREFUSED ile kırar ve deploy komple durur (08-08'de aynı sınıf hata
   yaşandı). Sayfalar ilk istekte üretilip önbelleğe alınıyor, panelden
   yayınlanınca da `/api/yenile` önbelleği düşürüyor. */
export function generateStaticParams() {
  return [];
}

/* ⚠️ ISR: sayfa statik kalıyor, panelden yayınlanınca `/api/yenile` önbelleği
   anında düşürüyor. Gerekçe `lib/blogVerisi.ts` başında. */
export const revalidate = 300;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ dilim: string }>;
}): Promise<Metadata> {
  const { dilim } = await params;
  const { yazi: y } = await blogYazisi(dilim);
  if (!y) return {};
  return {
    /* ⚠️ 09-19 (kullanıcı SEO isteği): başlığın sonu artık "| Okami Hub".
       Eskisi "· Okami" idi. Ayırıcı da marka adı da bilerek değişti; arama
       sonucunda markanın tam adı görünsün diye. Liste sayfası (`/blog`) ile
       AYNI biçimi taşımak zorunda, birini değiştiren diğerini de değiştirsin. */
    /* ⚠️ 09-20: marka ÖNE alındı (PDF çalışması, "Okami Hub | (blog adı)").
       Eskisi `${y.baslik} | Okami Hub` idi. Liste sayfasıyla AYNI biçim. */
    title: `Okami Hub | ${y.baslik}`,
    description: y.ozet,
    alternates: { canonical: `/blog/${y.dilim}` },
    openGraph: { type: "article", publishedTime: y.yayinTarihi ?? undefined },
  };
}

export default async function Yazi({ params }: { params: Promise<{ dilim: string }> }) {
  const { dilim } = await params;
  const { yazi: y, hata } = await blogYazisi(dilim);
  /* ⚠️⚠️ ULAŞILAMAYAN YAZI 404 DEĞİL. `notFound()` çağırmak, yayındaki bir
     yazıyı geçici bir kesinti yüzünden "yok" ilan etmek ve Next'in o 404'ü
     önbelleğe alması demek. Fırlatınca ISR son iyi kopyayı korumaya devam
     ediyor ve sonraki istekte yeniden deniyor. */
  if (hata) throw new Error(`blog yazısı alınamadı: ${dilim}`);
  if (!y) notFound();

  const ilgili = (y.rehberler ?? []).map(rehberBul).filter(Boolean);

  const IZ = [
    { ad: "Ana sayfa", href: "/" },
    { ad: "Blog", href: "/blog" },
    { ad: y.baslik, href: `/blog/${y.dilim}` },
  ];

  const SITE = "https://www.okamihub.com";

  /* ——— YAPISAL VERİ ———
     ⚠️ İKİ ŞEMA BİRDEN: `BreadcrumbList` (rehber sayfalarında zaten vardı,
        blogda eksikti — görünen kırılma izinin makine karşılığı) ve
        `Article` (tarihli içeriğin standart şeması; `datePublished` olmadan
        yazı tarihsiz sayılıyor).
     ⚠️⚠️ ADRES YOK VE OLMAYACAK. `kunye.ts`teki kural: kayıtlı adres bir EV
        adresi, yalnız yasal sayfalarda ve footer'da durur — JSON-LD'ye
        koymak onu AI cevaplarına ve harita yüzeylerine taşır. `publisher`
        yalnız marka adı taşıyor.
     ⚠️ `dateModified` = `datePublished`: yazıların ayrı bir güncelleme alanı
        yok. Uydurma bir güncelleme tarihi basmaktansa ikisini eşitlemek
        dürüst; yazı güncellenirse `yazilar.ts`teki `tarih` değişir. */
  /* ⚠️ Tip anotasyonu ŞART: aşağıda diziye FAQPage de ekleniyor ve TS,
     anotasyonsuz diziden yalnız ilk iki şemanın birleşim tipini çıkarıyor. */
  const yapisalVeri: Record<string, unknown>[] = [
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: IZ.map((x, i) => ({
        "@type": "ListItem",
        position: i + 1,
        name: x.ad,
        item: `${SITE}${x.href === "/" ? "" : x.href}`,
      })),
    },
    {
      "@context": "https://schema.org",
      "@type": "Article",
      headline: y.baslik,
      description: y.ozet,
      datePublished: y.yayinTarihi ?? undefined,
      dateModified: y.yayinTarihi ?? undefined,
      inLanguage: "tr-TR",
      mainEntityOfPage: { "@type": "WebPage", "@id": `${SITE}/blog/${y.dilim}` },
      /* ⚠️⚠️ KONUK YAZIDA YAZAR KURUM DEĞİL KİŞİ. Sabit "Okami" bırakılsaydı
         şema, sayfada görünen imzayla çelişirdi — Google çelişkili yapısal
         veriyi yok sayıyor, üstelik başkasının metnini kendimize mal etmiş
         olurduk. `yazar` boşsa yazı gerçekten Okami'nin. */
      author: y.yazar
        ? { "@type": "Person", name: y.yazar }
        : { "@type": "Organization", name: "Okami", url: SITE },
      publisher: { "@type": "Organization", name: "Okami", url: SITE },
    },
  ];

  /* ——— FAQPage: YAZININ SORU BİÇİMLİ BÖLÜMLERİ ———
     ⚠️⚠️ SAYI DEĞİL, EŞLEŞME. Kullanıcı 08-11'de "SEO için daha fazla alt
        başlık" istedi; ölçüm bunun ters teptiğini gösterdi (bölümler zaten
        45-55 kelime, bölmek içeriği parçalar) ve Google başlık SAYISINI
        sıralama faktörü saymıyor. Gerçek kazanç burada: soru biçimli
        bölümleri makine okunur soru-cevap olarak işaretlemek. AI motorları
        bu eşleşmeyi doğrudan alıntılıyor.
     ⚠️ YALNIZ "?" İLE BİTEN BÖLÜMLER GİRİYOR. Soru olmayan başlığı
        (ör. "Kısa hüküm", "En büyük tuzak: eskimesi") soru diye işaretlemek
        UYDURMA yapısal veri olur; Google alakasız şemayı yok sayıyor, kötü
        durumda manuel işlem uyguluyor. Filtreyi gevşetme.
     ⚠️ Cevap metni bölümün KENDİ paragraflarından geliyor, ayrıca yazılmıyor —
        sayfada görünen ile şemada yazan birebir aynı kalsın diye. Bu ikisi
        ayrışırsa şema "sayfada olmayan içerik" bildirir.
     ⚠️ LİSTE MADDELERİ DE CEVABA GİRİYOR. Önce yalnız `paragraflar` alınıyordu;
        `geo-nedir`in "GEO ne değildir?" bölümü SADECE liste olduğu için şemaya
        BOŞ cevaplı bir soru basılıyordu (geçersiz FAQPage öğesi). Liste de
        sayfada görünen içerik, dolayısıyla dâhil edilmesi hizayı bozmuyor.
     ⚠️ En az iki soru şartı: tek soruluk FAQPage anlamsız, gürültü üretir. */
  /* ——— BÖLÜM KİMLİKLERİ (2026-09-19) ———
     ⚠️⚠️ İÇİNDEKİLER BAĞLANTILARI BUNLARA GİDİYOR. Kimlik başlıktan türetiliyor
        ve Türkçe harfler önce karşılıklarına çevriliyor: `encodeURIComponent`
        ile bırakılsaydı çapa `%C3%B6` gibi okunaksız olurdu.
     ⚠️ AYNI BAŞLIK İKİ KEZ GEÇERSE sonuna sıra numarası ekleniyor; iki özdeş
        `id` HTML'de geçersiz ve tarayıcı ilkine atlıyor, yani içindekilerdeki
        ikinci satır yanlış yere gidiyor.
     ⚠️ Kimlik üretimini istemciye taşıma: `YaziIcindekiler` listeyi hazır
        alıyor, iki tarafın ayrı ayrı slug üretmesi ilk ayrışmada kırılır. */
  const TR: Record<string, string> = {
    ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", â: "a", î: "i", û: "u",
  };
  const kullanilan = new Set<string>();
  const bolumKimligi = (baslik: string) => {
    const taban =
      "bolum-" +
      baslik
        .toLocaleLowerCase("tr")
        .replace(/[çğıöşüâîû]/g, (h) => TR[h] ?? h)
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 60);
    let kimlik = taban;
    let n = 2;
    while (kullanilan.has(kimlik)) kimlik = `${taban}-${n++}`;
    kullanilan.add(kimlik);
    return kimlik;
  };
  const bolumler = y.bolumler.map((b) => ({ ...b, kimlik: bolumKimligi(b.baslik) }));
  const icindekiler = bolumler.map((b) => ({ id: b.kimlik, baslik: b.baslik }));

  const sorular = y.bolumler.filter((b) => b.baslik.trim().endsWith("?"));
  if (sorular.length >= 2) {
    yapisalVeri.push({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: sorular.map((b) => ({
        "@type": "Question",
        name: b.baslik,
        acceptedAnswer: {
          "@type": "Answer",
          text: [...(b.paragraflar ?? []), ...(b.liste ?? [])].join(" "),
        },
      })),
    });
  }

  return (
    <AltSayfa>
      <main id="main" className="band bg-bg izgara-hafif min-h-svh">
        <div className="wrap">
          <nav aria-label="Sayfa yolu" className="text-t3 text-sm">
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
                    <Link
                      href={x.href}
                      className="hover:text-t1 inline-flex min-h-11 items-center transition-colors duration-200"
                    >
                      {x.ad}
                    </Link>
                  )}
                </li>
              ))}
            </ol>
          </nav>

          <article className="measure-wide mt-8">
            <h1 className="baslik-duz text-h2 text-t1">{y.baslik}</h1>
            <p className="lab mt-4">
              <time dateTime={y.yayinTarihi ?? undefined}>{tarihYaz(y.yayinTarihi)}</time>
              {/* ⚠️ DIŞ YAZARIN ADI BASILMAK ZORUNDA. Başkasının metnini
                  imzasız yayımlamak hem haksızlık hem de aşağıdaki `Article`
                  şemasındaki `author` alanıyla çelişir. */}
              {y.yazar && <> · {y.yazar}</>}
            </p>

            {/* ——— YÖNTEM NOTU ———
                ⚠️ Metin yapay zekâ desteğiyle hazırlandıysa bunu SÖYLEMEK
                   zorundayız. Sitenin kendi vaadi "doğrulanmamış hiçbir şeyi
                   sonuç diye göstermeyiz"; nasıl hazırlandığını gizleyen bir
                   yazı o vaadi çürütür. Kaldırma. */}
            {y.yontemNotu && (
              <p className="border-line/60 text-t3 mt-5 border-l-2 pl-4 text-sm leading-relaxed">
                {y.yontemNotu}
              </p>
            )}

            {/* ——— YAPAY ZEKÂ İLE ÖZETLE + İÇİNDEKİLER (2026-09-19) ———
                ⚠️ Düğme girişin ÜSTÜNDE: okuyucu yazıyı okumaya başlamadan
                   önce görmeli, yoksa işlevi kalmıyor.
                ⚠️ İçindekiler girişin ALTINDA: giriş paragrafları yazının ne
                   olduğunu söylüyor, liste ondan sonra anlam kazanıyor. */}
            <div className="mt-6">
              <AiOzetle />
            </div>

            {y.giris.map((p) => (
              <p key={p} className="text-lead text-t2 mt-5 leading-relaxed">
                {p}
              </p>
            ))}

            <YaziIcindekiler basliklar={icindekiler} />

            {bolumler.map((b) => (
              /* ⚠️ `scroll-mt`: yapışkan başlık çapaya atlayınca başlığın
                  üstünü örtüyordu. Değer globals.css'teki
                  `scroll-padding-top` ile aynı aileden. */
              <section key={b.baslik} id={b.kimlik} className="mt-12 scroll-mt-24">
                <h2 className="baslik-duz text-h3 text-t1">{b.baslik}</h2>
                {b.paragraflar?.map((p) => (
                  <p key={p} className="text-t2 mt-4 leading-relaxed">
                    {p}
                  </p>
                ))}
                {b.liste && (
                  <ul className="mt-4 flex flex-col gap-2">
                    {b.liste.map((o) => (
                      <li key={o} className="text-t2 flex items-start gap-2.5 leading-relaxed">
                        <span
                          aria-hidden
                          className="bg-mavi mt-[0.6em] size-1 shrink-0 rounded-full"
                        />
                        <span>{o}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </article>

          {ilgili.length > 0 && (
            <section
              aria-labelledby="yazi-ilgili"
              className="border-line-2 measure-wide mt-16 border-t pt-8"
            >
              <h2 id="yazi-ilgili" className="baslik-duz text-h4 text-t1">
                İlgili rehberler
              </h2>
              <ul className="mt-4 flex flex-col gap-2">
                {ilgili.map((r) => (
                  <li key={r!.slug}>
                    <Link
                      href={`/${r!.slug}`}
                      className="text-t1 inline-flex min-h-11 items-center gap-2 text-sm font-medium transition-colors duration-200"
                    >
                      {r!.baslik}
                      <ArrowRight className="size-4" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <Link
            href="/blog"
            className="text-t1 mt-12 inline-flex min-h-11 items-center gap-2 text-sm font-semibold transition-colors duration-200"
          >
            Tüm yazılar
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
