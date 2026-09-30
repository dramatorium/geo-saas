/* ═══════════════════════════════════════════════════════════════════════
   BASARI HIKAYELERI (ana sayfa ozeti) — maket dili.

   ⚠️⚠️ VERI TEK KAYNAKTAN: `app/basari-hikayeleri/vakalar.ts`. Burada metin
      ya da sayi KOPYALAMA. Vaka sayfasi ile ana sayfa ayrisirsa ikisinden
      biri eskiyor ve bu, sayilarin DOGRULANMIS oldugu iddiasini zedeliyor
      (o dosyanin kurali: kaynaksiz rakam yayimlanmaz).

   ⚠️⚠️ SUNUCU BILESENI, bilerek. `YeniLanding` istemci tarafinda; `VAKALAR`
      oradan cagrilsaydi vakanin TUM govdesi (bolum metinleri, sonuc
      gorselleri) her ziyaretcinin paketine girerdi, oysa ana sayfada
      yalniz ozet ve uc metrik goruinuyor. Bolum `page.tsx`te uretilip
      `YeniLanding`e dugum olarak veriliyor; ayni kalip blog panelinde de
      kullaniliyor (`BlogListe`, `panelGirisi`).

   ⚠️⚠️ BUGUN TEK VAKA VAR. Duzen bu yuzden izgara degil tek genis kart:
      tek elemanli bir izgara "digerleri nerede" sorusunu doguruyor.
      Ikinci vaka gelince `VAKALAR.length` zaten burada okunuyor.

   ⚠️ KARTIN KENDISI `VakaKart`ta ve `/basari-hikayeleri` listesiyle ORTAK:
      iki yerde ayri yazildigi surece ayrismislardi (gerekce o dosyada).
   ═══════════════════════════════════════════════════════════════════════ */
import Link from "next/link";

import { VakaKart } from "./VakaKart";
import { VAKALAR } from "@/app/basari-hikayeleri/vakalar";

export function MaketVaka() {
  const vakalar = VAKALAR.slice(0, 2);
  if (vakalar.length === 0) return null;

  return (
    <section className="vaka" id="basari-hikayeleri" aria-labelledby="vaka-baslik">
      <div className="ic">
        <div className="vaka-ust">
          <p className="hero-goz">ÖLÇÜLEN İŞLER</p>
          <h2 id="vaka-baslik">Başarı hikayeleri</h2>
          <p className="vaka-lede">
            Ölçtüğümüz ve sonucunu kaynağıyla birlikte yayımladığımız işler.
            Rakamların hepsi Search Console ve Google İşletme Profili gibi
            araçların kendi ekranlarından.
          </p>
        </div>

        <div className={`vaka-liste${vakalar.length > 1 ? " vaka-ikili" : ""}`}>
          {vakalar.map((v) => (
            <VakaKart key={v.dilim} v={v} />
          ))}
        </div>

        {/* Tum liste bir tik otede; vaka sayisi arttikca bu baglanti asil
            yol olacak. Bugun tek vaka var, o yuzden ikincil. */}
        <p className="vaka-hepsi">
          <Link href="/basari-hikayeleri">Bütün başarı hikayeleri</Link>
        </p>
      </div>
    </section>
  );
}
