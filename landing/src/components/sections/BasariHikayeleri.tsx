import Link from "next/link";
import { Reveal, RevealItem, SectionHead } from "@/components/ui/Reveal";
import { VAKALAR } from "@/app/basari-hikayeleri/vakalar";

/* ——— BAŞARI HİKAYELERİ (ana sayfa özeti, 2026-09-19) ———
   Kullanıcı isteği: "Başarı hikayeleri kısmı ana sayfaya eklenmeli."

   ⚠️⚠️ VERİ TEK KAYNAKTAN: `app/basari-hikayeleri/vakalar.ts`. Burada metin ya
      da sayı KOPYALAMA. Vaka sayfası ile ana sayfa ayrışırsa ikisinden biri
      eskiyor ve bu, sayıların DOĞRULANMIŞ olduğu iddiasını zedeler (o dosyanın
      başındaki kural: kaynaksız rakam yayımlanmaz).

   ⚠️⚠️ BUGÜN TEK VAKA VAR (Lagant Yapı). Bu yüzden düzen ızgara değil, tek
      geniş kart: tek elemanlı bir ızgara sayfada "diğerleri nerede" sorusunu
      doğuruyor. İkinci vaka eklenince `grid md:grid-cols-2`ye geçmek doğru
      olur; `VAKALAR.length` zaten burada okunuyor.

   ⚠️ METRİKLERDEN İLK ÜÇÜ gösteriliyor, hepsi değil: kartın işi merak
      uyandırmak, vakanın tamamını anlatmak değil. Sayılar `tabular-nums`,
      yoksa sütunlar birbirini tutmuyor.

   ⚠️ `kaynak` alanı BURADA DA GÖSTERİLİYOR (vaka sayfasındaki gibi). Sayıyı
      kaynaksız göstermek tam olarak eleştirdiğimiz şey; kart dar diye kaynağı
      atlama.

   ⚠️ BÖLÜMÜN YERİ: "Kimlerle çalışıyoruz" (`Buyume`) ile fiyat arasında.
      Brief'in sırası bu ve mantığı şu: ziyaretçi önce kime hitap ettiğimizi,
      sonra ne yaptığımızı, en son fiyatı görüyor. */

export function BasariHikayeleri() {
  const vakalar = VAKALAR.slice(0, 2);
  if (vakalar.length === 0) return null;

  return (
    <section className="band" id="basari-hikayeleri" aria-labelledby="basari-baslik">
      <div className="wrap">
        <Reveal>
          <SectionHead
            className="text-center"
            title="Başarı hikayeleri"
            ledeClass="mx-auto text-[0.9375rem]"
            lede="Ölçtüğümüz ve sonucunu kaynağıyla birlikte yayımladığımız işler. Rakamların hepsi Search Console ve Google İşletme Profili gibi araçların kendi ekranlarından."
          />

          <div
            className={
              vakalar.length > 1
                ? "mt-12 grid gap-6 md:grid-cols-2"
                : "mx-auto mt-12 max-w-[56rem]"
            }
          >
            {vakalar.map((v) => (
              <RevealItem key={v.dilim}>
                <Link
                  href={`/basari-hikayeleri/${v.dilim}`}
                  className="group block rounded-[var(--radius-card)] border border-line bg-raise p-6 transition-[background-color,border-color] duration-200 ease-out hover:border-line-2 hover:bg-elev md:p-8"
                >
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="rounded-full border border-line-2 px-2.5 py-0.5 text-[0.7rem] font-medium text-t2">
                      {v.sektor}
                    </span>
                    <span className="text-[0.8rem] text-t3">{v.donem}</span>
                  </div>

                  <h3 className="mt-3 font-display text-h3 font-semibold tracking-[-0.02em] text-t1">
                    {v.baslik}
                  </h3>
                  <p className="mt-1 text-sm font-semibold text-t1">{v.musteri}</p>
                  <p className="mt-3 max-w-prose text-sm leading-relaxed text-t2">{v.ozet}</p>

                  <dl className="mt-6 grid grid-cols-2 gap-x-8 gap-y-5 sm:grid-cols-3">
                    {v.metrikler.slice(0, 3).map((m) => (
                      <div key={m.etiket}>
                        <dt className="sr-only">{m.etiket}</dt>
                        <dd className="font-display text-h3 font-semibold tabular-nums text-t1">
                          {m.deger}
                        </dd>
                        <p className="mt-0.5 text-[0.8rem] text-t2">{m.etiket}</p>
                        <p className="mt-0.5 text-[0.72rem] text-t3">{m.kaynak}</p>
                      </div>
                    ))}
                  </dl>

                  <p className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-t1 underline-offset-[5px] group-hover:underline">
                    Vakanın tamamını okuyun
                  </p>
                </Link>
              </RevealItem>
            ))}
          </div>

          {/* Tüm liste bir tık ötede; vaka sayısı arttıkça bu bağlantı asıl
              yol olacak. Bugün tek vaka var, o yüzden ikincil. */}
          <RevealItem>
            <p className="mt-8 text-center text-sm text-t2">
              <Link
                href="/basari-hikayeleri"
                className="font-medium text-t1 underline underline-offset-2"
              >
                Bütün başarı hikayeleri
              </Link>
            </p>
          </RevealItem>
        </Reveal>
      </div>
    </section>
  );
}
