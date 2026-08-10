import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight } from "@/components/ui/Icons";
import { AltSayfa } from "@/components/ui/AltSayfa";
import { SonucDestesi } from "@/components/ui/SonucDestesi";
import { VAKALAR, vakaBul } from "../vakalar";

/* ——— VAKA DETAYI ———
   ⚠️⚠️ HER METRİĞİN ALTINDA KAYNAĞI YAZIYOR ve bu gizlenemez. Sayfanın işi
      rakam göstermek değil, rakamın NEREDEN geldiğini göstermek: "154 organik
      tıklama" tek başına iddia, "Search Console · son 6 ay" ile birlikte
      ölçüm. Bu ürünün tüm konumlandırması buna dayanıyor; kaynağı tasarım
      gerekçesiyle küçültme ya da kaldırma.

   ⚠️ `generateStaticParams` — vakalar veri dosyasından geliyor, hepsi build'de
      statik üretiliyor. Yeni vaka eklemek yalnız `vakalar.ts`'e bir nesne
      yazmak demek. */

export function generateStaticParams() {
  return VAKALAR.map((v) => ({ dilim: v.dilim }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ dilim: string }>;
}): Promise<Metadata> {
  const { dilim } = await params;
  const v = vakaBul(dilim);
  if (!v) return {};
  return {
    title: `${v.baslik} · ${v.musteriKisa}`,
    description: v.metaOzet,
    /* ⚠️ Kök layout'un `canonical: "/"`unu ez — yoksa her vaka sayfası
       ana sayfanın kopyası sayılıyor (08-09'da ölçüldü). */
    alternates: { canonical: `/basari-hikayeleri/${v.dilim}` },
  };
}

export default async function VakaDetay({
  params,
}: {
  params: Promise<{ dilim: string }>;
}) {
  const { dilim } = await params;
  const v = vakaBul(dilim);
  if (!v) notFound();

  return (
    /* ⚠️ Nav + footer `AltSayfa` kabuğundan geliyor; footer bindirmesi orada
       KAPALI veriliyor. Gerekçesi kabuk dosyasında.
       ⚠️⚠️ NAV YAPIŞKAN (`sticky top-0`) VE BU SAYFADA YAPIŞKAN SONUÇ DESTESİ
          VAR. İkisi çakışmıyor çünkü kartların `top`u zaten `--nav-h`ten
          başlıyor. Ama bu bölümü ya da atalarını `overflow` veya `transform`
          taşıyan bir kaba alırsan deste sessizce ölür — nav'ı eklerken bir kap
          eklemedim, sen de ekleme. */
    <AltSayfa>
      <main id="main" className="band bg-bg izgara-hafif min-h-svh">
        <div className="wrap">
          <Link
            href="/basari-hikayeleri"
            className="text-t3 hover:text-t1 inline-flex min-h-11 items-center text-sm transition-colors duration-200"
          >
            ← Başarı hikayeleri
          </Link>

          <header className="mt-8">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="border-line-2 text-t2 rounded-full border px-2.5 py-0.5 text-[0.7rem] font-medium">
                {v.sektor}
              </span>
              <span className="text-t3 text-[0.8rem]">{v.donem}</span>
            </div>
            <p className="text-ac mt-4 text-sm font-semibold">{v.musteri}</p>
            <h1 className="baslik-duz text-h2 text-t1 mt-1">
              {v.baslik}
            </h1>
            <p className="text-lead text-t2 measure-wide mt-5 leading-relaxed">
              {v.ozet}
            </p>

            <ul className="mt-6 flex flex-wrap gap-2">
              {v.hizmetler.map((h) => (
                <li
                  key={h}
                  className="border-line-2 text-t2 rounded-full border px-3 py-1.5 text-[0.8rem]"
                >
                  {h}
                </li>
              ))}
            </ul>

            {/* ⚠️ `rel="noopener"`: dış site, yeni sekme. `nofollow` YOK —
              müşteri sitesine verilen bağlantı gerçek bir referans. */}
            <a
              href={`https://${v.site}`}
              target="_blank"
              rel="noopener"
              className="text-t2 hover:text-ac mt-5 inline-flex min-h-11 items-center gap-2 text-sm transition-colors duration-200"
            >
              {v.site}
              <ArrowRight className="size-4 -rotate-45" />
            </a>
          </header>

          {/* ——— ÖLÇÜLEBİLİR SONUÇLAR ——— */}
          <section
            aria-label="Ölçülebilir sonuçlar"
            className="border-line/60 mt-14 border-t pt-10"
          >
            <h2 className="lab">Ölçülebilir sonuçlar</h2>
            <div className="grid12 mt-6 gap-y-8">
              {v.metrikler.map((m) => (
                <div
                  key={m.etiket}
                  className="col-span-3 sm:col-span-3 lg:col-span-3"
                >
                  <p className="baslik-duz text-ac text-[clamp(2rem,3.4vw,2.75rem)] leading-none tabular-nums">
                    {m.deger}
                  </p>
                  <p className="text-t1 mt-2 text-sm font-medium">{m.etiket}</p>
                  {/* ⚠️ KAYNAK SATIRI — kaldırma. Gerekçe dosya başında. */}
                  <p className="text-t3 mt-1 font-mono text-[0.66rem] tracking-[0.04em]">
                    {m.kaynak}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* ——— ANLATI ——— */}
          <div className="measure-wide mt-16 flex flex-col gap-12">
            {v.bolumler.map((b) => (
              <section key={b.baslik}>
                <h2 className="baslik-duz text-h4 text-t1">{b.baslik}</h2>
                <p className="text-t2 mt-3 leading-relaxed">{b.metin}</p>
              </section>
            ))}
          </div>

          {/* ——— SONUÇ ———
              ⚠️ Deste `SonucDestesi` bileşenine taşındı: yapışkan kartlara
                 hareket eklendi (giriş + örtülme) ve bu `motion` istiyor,
                 yani istemci bileşeni. Sayfanın geri kalanı sunucuda kalsın
                 diye yalnız o parça ayrıldı.
              ⚠️⚠️ MEKANİĞİN KURALLARI ORADA YAZILI, DEĞİŞTİRMEDEN ÖNCE OKU:
                 opak zemin, atada `overflow`/`transform` yasağı, `top`
                 artışı, son kart için alt boşluk. */}
          {v.sonuc.length > 0 && (
            <section
              aria-label="Ekran görüntüleri"
              className="border-line/60 mt-16 border-t pt-10"
            >
              <h2 className="lab">Ekran görüntüleri</h2>
              <SonucDestesi sonuc={v.sonuc} />
            </section>
          )}

          <Link
            href="/"
            className="text-ac hover:text-ac-dim mt-16 inline-flex min-h-11 items-center gap-2 text-sm font-semibold transition-colors duration-200"
          >
            Ana sayfaya dön
            <ArrowRight className="size-4" />
          </Link>
        </div>
      </main>
    </AltSayfa>
  );
}
