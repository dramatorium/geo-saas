/* ═══════════════════════════════════════════════════════════════════════
   BLOG LISTESI — referans duzeni, maketin koyu dili.

   ⚠️⚠️ ARAMA GERCEK: baslik ve ozet uzerinde istemci tarafi suzme. Sus bir
      kutu degil; yazmaya basladiginiz an liste daraliyor ve "one cikan"
      blogu gizleniyor (suzulmus sonucta "en yeni uc" ayrimi anlamsiz).
   ⚠️ Kapak gorseli her yazinin ZATEN URETILEN OG karti
      (`/blog/<dilim>/opengraph-image`). Yeni varlik uretilmedi.
   ⚠️ `loading="lazy"` + `width/height`: kartlar ilk ekranin altinda ve
      oran bilinmezse liste gorseller geldikce oynuyor.
   ═══════════════════════════════════════════════════════════════════════ */
"use client";

import { useMemo, useState } from "react";
import Link from "next/link";

type Ozet = {
  dilim: string;
  baslik: string;
  ozet: string;
  yayinTarihi: string | null;
};

function tarih(s: string | null) {
  if (!s) return "";
  try {
    return new Date(s).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" });
  } catch {
    return "";
  }
}

function Kart({ y, sinif }: { y: Ozet; sinif?: string }) {
  return (
    <Link href={`/blog/${y.dilim}`} className={`blog-kart${sinif ? " " + sinif : ""}`}>
      <img
        className="blog-kapak"
        src={`/blog/${y.dilim}/opengraph-image`}
        alt=""
        aria-hidden="true"
        width={1200}
        height={630}
        loading="lazy"
        decoding="async"
      />
      <div>
        <div className="blog-meta">
          <time dateTime={y.yayinTarihi ?? undefined} suppressHydrationWarning>
            {tarih(y.yayinTarihi)}
          </time>
        </div>
        <h3>{y.baslik}</h3>
        <p>{y.ozet}</p>
      </div>
    </Link>
  );
}

export function BlogListe({
  yazilar,
  bosluk,
  panelGirisi,
}: {
  yazilar: Ozet[];
  bosluk: string;
  /* ⚠️ Panel girisi SUNUCUDAN geliyor, burada uretilmiyor: bu bilesen
     istemci tarafinda ve `YaziPaneliGirisi` sunucu bileseni. */
  panelGirisi?: React.ReactNode;
}) {
  const [sorgu, setSorgu] = useState("");

  const suzulmus = useMemo(() => {
    const q = sorgu.trim().toLocaleLowerCase("tr");
    if (!q) return yazilar;
    return yazilar.filter(
      (y) =>
        y.baslik.toLocaleLowerCase("tr").includes(q) ||
        y.ozet.toLocaleLowerCase("tr").includes(q),
    );
  }, [sorgu, yazilar]);

  const aramada = sorgu.trim().length > 0;
  /* ⚠️ Arama yokken ilk uc yazi "one cikan" blogunu kuruyor ve kalanlar
     izgaraya gidiyor; aramada boyle bir ayrim anlamsiz, hepsi izgarada. */
  const oneCikan = aramada ? [] : suzulmus.slice(0, 3);
  const izgara = aramada ? suzulmus : suzulmus.slice(3);

  return (
    <div className="blog-sayfa">
      <div className="ic blog-ust">
        <span className="blog-rozet">
          Ölçtüğümüzü yazıyoruz<i aria-hidden="true">→</i>
        </span>
        <h1>Yapay zeka görünürlüğü üzerine notlar</h1>
        <p>
          Neyi nasıl ölçüyoruz, ne işe yarıyor, ne yaramıyor. Bir iddia ölçülmediyse
          ölçülmediğini söylüyoruz.
        </p>

        {/* ⚠️ `<form>` ve `onSubmit` engelli: suzme zaten her tusta calisiyor,
            gonderim sayfayi yeniden yukleyip sorguyu silerdi. */}
        <form className="blog-arama" role="search" onSubmit={(e) => e.preventDefault()}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" strokeLinecap="round" />
          </svg>
          <input
            type="search"
            value={sorgu}
            onChange={(e) => setSorgu(e.target.value)}
            placeholder="Ne arıyorsunuz?"
            aria-label="Yazılarda ara"
          />
          <button type="submit">Ara</button>
        </form>
      </div>

      {yazilar.length === 0 ? (
        <div className="ic blog-bos">{bosluk}</div>
      ) : (
        <>
          {oneCikan.length > 0 ? (
            <div className="ic">
              <div className="blog-bolum-ust">
                <h2>Son yazılar</h2>
              </div>
              <div className="blog-one-cikan">
                <Kart y={oneCikan[0]} sinif="blog-buyuk" />
                <div className="blog-yan">
                  {oneCikan.slice(1).map((y) => (
                    <Kart key={y.dilim} y={y} />
                  ))}
                </div>
              </div>
            </div>
          ) : null}

          <div className="ic">
            <div className="blog-bolum-ust">
              <h2>{aramada ? "Arama sonuçları" : "Tüm yazılar"}</h2>
              <span className="blog-sag">
                <span className="blog-sayi" aria-live="polite">
                  {suzulmus.length} yazı
                </span>
                {/* ⚠️⚠️ BLOG PANELINE GIRIS. Yeni duzende ust blok ortali
                    oldugu icin sag ust koseden buraya tasindi; kaldirilmadi.
                    Kaldirilirsa panele ulasacak gorunur yol kalmiyor ve
                    `test/blog-paneli.test.js` kirmiziya doner. */}
                {panelGirisi}
              </span>
            </div>
            {izgara.length > 0 ? (
              <div className="blog-izgara">
                {izgara.map((y) => (
                  <Kart key={y.dilim} y={y} />
                ))}
              </div>
            ) : (
              <p className="blog-bos">“{sorgu}” için sonuç yok.</p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
