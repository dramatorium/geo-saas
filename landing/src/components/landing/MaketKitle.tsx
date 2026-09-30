/* ═══════════════════════════════════════════════════════════════════════
   KIMLERLE CALISIYORUZ — maket dili.

   Kullanicinin icerik plani bu bolumu bir h2 olarak istedi. Canli sayfadaki
   eski karsiligi (`sections/Buyume.tsx`) TASINMADI: o bolum sayfanin tek
   aydinlik kati, kaydirmaya bagli sahnelenen bir ok grafigi ve 320svh'lik
   bir pistle geliyordu. Maketin dili sakin ve koyu; o sahne buraya konsaydi
   sayfanin ortasinda ayri bir urun gibi duracakti. Metin ve gorseller ayni
   (`lib/kitleler.ts`), anlatim maketin dilinde.

   ⚠️⚠️ UC CISIM ORTAK BIR ZEMIN CIZGISINE OTURUYOR ve bu bolumun TEK SAVI
      bu: dukkandan gokdelene buyuyen bir olcek. Cizgi ya da olcekler
      kalkarsa geriye "uc kil bina" kalir, yani sus.
   ⚠️ Olcuk SAYILARI BURADA DEGIL, ozel ozellik olarak veriliyor
      (`--olcek`, `--dip`). Sebebi dar ekran: orada ayni oranlar daha
      kucuk bir tabanla kullaniliyor ve piksel yazilmis olsaydi CSS'in
      bunu geri alabilmesi icin `!important` gerekirdi.
   ⚠️ Hiza matematigi: kare gorselde cismin alti `dip` oraninda duruyor,
      yani gorseli alta yaslayinca cisim cizginin (1 - dip) x boy kadar
      USTUNDE kaliyor. Itme tam o kadar. Uc gorselin `dip` degeri ayni
      olmadigi icin sabit bir pay ise yaramiyordu.
   ⚠️ Kart YOK, bilerek: sayfada zaten dort kart ailesi var (bento, akis,
      is-akisi, fiyat). Besinci bir kutu ritmi bozuyordu.
   ⚠️ `loading="lazy"` + `width/height`: bolum ilk ekranin cok altinda.
   ═══════════════════════════════════════════════════════════════════════ */
import type { CSSProperties } from "react";

import { KITLELER } from "@/lib/kitleler";

export function MaketKitle() {
  return (
    <section className="kitle" id="kimler" aria-labelledby="kitle-baslik">
      <div className="ic">
        <div className="kitle-ust">
          {/* ⚠️ Ust etiket basligi TEKRAR ETMIYOR: once "KIMLERLE
              CALISIYORUZ" yaziyordu ve hemen altindaki h2 ile kelimesi
              kelimesine ayniydi, yani bir satir bosa gidiyordu. Yenisi
              asagidaki uc sutunu adlandiriyor. */}
          <p className="hero-goz">ÜÇ FARKLI ÖLÇEK</p>
          <h2 id="kitle-baslik">Kimlerle çalışıyoruz?</h2>
          <p className="kitle-lede">
            Tek kişilik bir ekiple de çalışıyoruz, yüz kişilik bir pazarlama
            birimiyle de. Değişen şey ölçtüğümüz soru sayısı ve raporun kime
            gittiği; yöntem aynı.
          </p>
        </div>

        <div className="kitle-izgara">
          {KITLELER.map((k) => (
            <article
              className="kitle-oge"
              key={k.baslik}
              style={{ "--olcek": k.olcek, "--dip": k.dip } as CSSProperties}
            >
              <div className="kitle-kare">
                <img
                  src={k.gorsel}
                  alt=""
                  aria-hidden="true"
                  width={1024}
                  height={1024}
                  loading="lazy"
                  decoding="async"
                />
              </div>
              <div className="kitle-govde">
                <h3>{k.baslik}</h3>
                <p>{k.metin}</p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
