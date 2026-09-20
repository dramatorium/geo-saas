/* GEÇİCİ TEST YOLU — Anlat bloğunu hero'nun kaydırma sahnesine takılmadan
   incelemek için. Kipler:
     /anlat-test              → tüm blok (2026-09-13'ten beri kapanış kartı
                                bloğun dışında; kartı görmek için ?kip=cagri)
     /anlat-test?kip=surec    → yalnız süreç bölümü (2026-09-13'ten beri
                                sabitlenmiş kaydırma yok: düz liste ve düğme)
     /anlat-test?kip=ekranlar → dört telefon ekranı yan yana
     /anlat-test?kip=cagri    → yalnız çağrı bandı
     /anlat-test?kip=bento    → yalnız bento üçlüsü
   ⚠️ İŞ BİTİNCE SİLİNECEK. Sitemap elle tutuluyor, bu yol oraya girmedi. */
import { Anlat } from "@/components/sections/Anlat";
import { Surec } from "@/components/sections/anlat/Surec";
import { Telefon } from "@/components/sections/anlat/Telefon";
import { ADIMLAR } from "@/components/sections/anlat/surecAdimlari";
import { Cagri } from "@/components/sections/anlat/Cagri";
import { Bento } from "@/components/sections/anlat/Bento";

export const metadata = { robots: { index: false, follow: false } };

export default async function AnlatTest({
  searchParams,
}: {
  searchParams: Promise<{ kip?: string }>;
}) {
  const { kip } = await searchParams;

  return (
    <main className="bg-bg">
      {/* Çerez bandını YALNIZ bu test sayfasında gizliyor: tam boy ekran
          görüntülerinde bant sayfanın altını örtüyor. Rıza kaydı YAZMIYORUZ,
          yalnız görünümü kapatıyoruz; gerçek sayfada bant aynen çalışıyor. */}
      <style>{`.okc, .okc-dlg { display: none !important; }`}</style>

      {kip === "bento" ? (
        <div className="anlat-blok">
          <Bento />
        </div>
      ) : kip === "cagri" ? (
        <div className="anlat-blok">
          <Cagri />
        </div>
      ) : kip === "ekranlar" ? (
        <div className="anlat-blok flex flex-wrap justify-center gap-10 p-12">
          {ADIMLAR.map((a, i) => (
            <Telefon key={a.ad} adimNo={i + 1} perspektif>
              {a.ekran}
            </Telefon>
          ))}
        </div>
      ) : kip === "surec" ? (
        <div className="anlat-blok">
          <Surec />
        </div>
      ) : (
        <>
          <div className="h-24" />
          <Anlat />
          <div className="h-24" />
        </>
      )}
    </main>
  );
}
