/* ═══════════════════════════════════════════════════════════════════════
   VAKA KARTI — ana sayfa ozeti ile `/basari-hikayeleri` listesi ORTAK.

   ⚠️⚠️ IKI YERDE AYRI AYRI YAZILIYORDU ve ayrismislardi: liste sayfasindaki
      kart IKI metrik gosteriyordu ve metriklerin `kaynak` satiri YOKTU, ana
      sayfadaki ise UC metrigi kaynagiyla gosteriyordu. Ayni vakayi iki
      sayfada farkli okuyan bir ziyaretci hangisinin dogru oldugunu
      bilemiyor. Tek bilesen bunu bitiriyor.

   ⚠️⚠️ `kaynak` SATIRI KALDIRILAMAZ. Sayiyi kaynaksiz gostermek tam olarak
      elestirdigimiz sey; `vakalar.ts`in basindaki kural da bu. Yer darsa
      punto kucultulur, satir silinmez.

   ⚠️ MUSTERI LOGOSU ISTEGE BAGLI ve yalniz LISTE sayfasinda veriliyor:
      ana sayfadaki ozet kart dar, logo orada basligi asagi itiyordu.
      Guven seridiyle AYNI dosya, yeni varlik uretme.
   ⚠️ Logo `brightness-0 invert`: logolar koyu metinli, koyu zeminde
      okunmuyor; siyaha indirilip tersine cevrilince beyaz siluet oluyor.
      Tam opak YAPMA, logo musterinin markasi, bu sayfanin kahramani degil.
   ═══════════════════════════════════════════════════════════════════════ */
import Image from "next/image";
import Link from "next/link";

import type { Vaka } from "@/app/basari-hikayeleri/vakalar";

export function VakaKart({ v, logo = false }: { v: Vaka; logo?: boolean }) {
  return (
    <Link className="vaka-kart" href={`/basari-hikayeleri/${v.dilim}`}>
      <div className="vaka-govde">
        <div className="vaka-etiketler">
          <span className="vaka-sektor">{v.sektor}</span>
          <span className="vaka-donem">{v.donem}</span>
        </div>

        <h3>{v.baslik}</h3>
        <p className="vaka-musteri">{v.musteri}</p>
        <p className="vaka-ozet">{v.ozet}</p>

        {/* ⚠️ UC METRIK, hepsi degil: kartin isi merak uyandirmak, vakayi
            anlatmak degil. Dorduncusu vaka sayfasinda. */}
        <dl className="vaka-metrikler">
          {v.metrikler.slice(0, 3).map((m) => (
            <div key={m.etiket}>
              <dt className="sr-only">{m.etiket}</dt>
              <dd>{m.deger}</dd>
              <p className="vaka-metrik-ad">{m.etiket}</p>
              <p className="vaka-metrik-kaynak">{m.kaynak}</p>
            </div>
          ))}
        </dl>

        <span className="vaka-bag">
          Vakanın tamamını okuyun<i aria-hidden="true">→</i>
        </span>
      </div>

      {logo && v.logo && (
        <Image
          className="vaka-logo"
          src={v.logo.src}
          alt=""
          aria-hidden
          width={v.logo.en}
          height={v.logo.boy}
        />
      )}
    </Link>
  );
}
