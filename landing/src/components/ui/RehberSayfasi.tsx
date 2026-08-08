import Link from "next/link";
import { AltSayfa } from "@/components/ui/AltSayfa";
import { ArrowRight } from "@/components/ui/Icons";
import { trTarih } from "@/lib/sayfa-tarihleri";
import { rehberBul, type Rehber } from "@/lib/rehberler";
import { SSS, SSS_KATEGORILER } from "@/lib/sss";

/* ——— REHBER SAYFASI KABUĞU ———
   Üç rota da (`geo/[dilim]`, `seo/[dilim]`, `danismanlik/[dilim]`) buraya
   bağlanıyor; içerik `src/lib/rehberler.ts`ten geliyor.

   ⚠️⚠️ ÜÇ AYRI ROTA VAR, KÖK CATCH-ALL YOK — VE OLMAMALI. Next'in sırası
      `dosya sistemi → afterFiles rewrite`; kök seviyede bir `[...slug]`
      route'u `/dashboard`, `/login`, `/api/*` gibi EXPRESS'e giden yolları
      da yutar ve panel kırılır. Rehber eklerken üç önekten birini kullan.

   ⚠️ BU SAYFANIN ASIL İŞİ İÇ BAĞLANTI. Rehber tek başına durursa değeri
      düşük; aşağıda o rehbere işaret eden SSS soruları listeleniyor ve
      `ilgili` ile kardeş rehberlere bağlanıyor. SSS ↔ rehber çift yönlü
      bağlanmazsa iki taraf da zayıf kalıyor.

   ⚠️ `guncelleme` görünür biçimde basılıyor: tarihsiz duran rehber içeriği
      hem okuyucu hem motor için değer kaybediyor. */

export function RehberSayfasi({ rehber }: { rehber: Rehber }) {
  const kategori = SSS_KATEGORILER.find((k) => k.id === rehber.kategori);
  /* Bu rehbere işaret eden SSS soruları — çift yönlü bağlantının diğer ucu. */
  const sorular = SSS.filter((s) => s.rehber === rehber.slug);
  const ilgili = (rehber.ilgili ?? []).map(rehberBul).filter(Boolean) as Rehber[];

  const IZ = [
    { ad: "Ana sayfa", href: "/" },
    { ad: "SSS", href: "/sss" },
    { ad: rehber.baslik, href: `/${rehber.slug}` },
  ];

  const izLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: IZ.map((x, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: x.ad,
      item: `https://www.okamihub.com${x.href === "/" ? "" : x.href}`,
    })),
  };

  /* ——— ARTICLE ŞEMASI (08-09'da eklendi) ———
     ⚠️ Blog yazıları bunu 08-08'de almıştı, rehberler ALMAMIŞTI — oysa
        rehberler daha uzun ve daha kalıcı içerik. Tarihsiz duran içerik
        motorlar tarafından tazelik sıralamasında geriye düşüyor.
     ⚠️⚠️ ADRES YOK: `publisher` yalnız marka adı taşıyor. Kayıtlı adres bir
        EV adresi ve yalnız yasal sayfalarda durur (`lib/kunye.ts`).
     ⚠️ `datePublished` YOK, YALNIZ `dateModified` VAR — bilerek: `rehberler.ts`
        yalnız `guncelleme` alanı tutuyor. Uydurma bir yayın tarihi basmaktansa
        alanı hiç basmamak dürüst. Rehberlere gerçek yayın tarihi eklersen
        `datePublished`ı da buraya bağla. */
  const makaleLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: rehber.baslik,
    description: rehber.ozet,
    dateModified: rehber.guncelleme,
    inLanguage: "tr-TR",
    mainEntityOfPage: `https://www.okamihub.com/${rehber.slug}`,
    author: { "@type": "Organization", name: "Okami" },
    publisher: { "@type": "Organization", name: "Okami" },
  };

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
            {kategori && <p className="lab">{kategori.ad}</p>}
            <h1 className="baslik-duz text-h2 text-t1 mt-3">{rehber.baslik}</h1>
            <p className="lab mt-4">Son güncelleme: {trTarih(rehber.guncelleme)}</p>

            {rehber.giris.map((p) => (
              <p key={p} className="text-lead text-t2 mt-5 leading-relaxed">
                {p}
              </p>
            ))}

            {rehber.bolumler.map((b) => (
              <section key={b.baslik} className="mt-12">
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
                          className="bg-ac mt-[0.6em] size-1 shrink-0 rounded-full"
                        />
                        <span>{o}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </article>

          {/* ——— ÇİFT YÖNLÜ BAĞLANTI: bu rehbere bakan SSS soruları ——— */}
          {sorular.length > 0 && (
            <section
              aria-labelledby="rehber-sorular"
              className="border-line-2 measure-wide mt-16 border-t pt-8"
            >
              <h2 id="rehber-sorular" className="baslik-duz text-h4 text-t1">
                Bu rehberin cevapladığı sorular
              </h2>
              <ul className="mt-4 flex flex-col gap-2">
                {sorular.map((s) => (
                  <li key={s.id}>
                    <Link
                      href={`/sss#${s.id}`}
                      className="text-t2 hover:text-ac inline-flex min-h-11 items-center gap-2 text-sm leading-relaxed transition-colors duration-200"
                    >
                      {s.soru}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {ilgili.length > 0 && (
            <section
              aria-labelledby="rehber-ilgili"
              className="border-line-2 measure-wide mt-10 border-t pt-8"
            >
              <h2 id="rehber-ilgili" className="baslik-duz text-h4 text-t1">
                İlgili rehberler
              </h2>
              <ul className="mt-4 flex flex-col gap-2">
                {ilgili.map((r) => (
                  <li key={r.slug}>
                    <Link
                      href={`/${r.slug}`}
                      className="text-ac hover:text-ac-dim inline-flex min-h-11 items-center gap-2 text-sm font-medium transition-colors duration-200"
                    >
                      {r.baslik}
                      <ArrowRight className="size-4" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <Link
            href="/sss"
            className="text-ac hover:text-ac-dim mt-12 inline-flex min-h-11 items-center gap-2 text-sm font-semibold transition-colors duration-200"
          >
            Tüm sorulara dön
            <ArrowRight className="size-4" />
          </Link>
        </div>
      </main>

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify([izLd, makaleLd]) }}
      />
    </AltSayfa>
  );
}
