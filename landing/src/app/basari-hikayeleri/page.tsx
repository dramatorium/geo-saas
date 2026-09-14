import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { YaziSayfasi } from "@/components/ui/YaziSayfasi";
import { ArrowRight } from "@/components/ui/Icons";
import { VAKALAR } from "./vakalar";

export const metadata: Metadata = {
  title: "Başarı hikayeleri · Okami",
  description:
    "Ölçülmüş sonuçlar: hangi işletmede ne yapıldı, ne kadar sürdü, hangi araçla doğrulandı.",
  /* ⚠️⚠️ CANONICAL BURADA OLMAK ZORUNDA. Kök `layout.tsx` `canonical: "/"`
     taşıyor ve tanımlamayan sayfa onu MİRAS ALIYOR — yani Google'a "bu sayfa
     ana sayfanın kopyası" deniyor. 08-09'da beş sayfada birden ölçüldü
     (`/rehber`, `/blog`, `/basari-hikayeleri`, `/degisiklikler`,
     `/basari-hikayeleri/[dilim]`). Yeni sayfa eklerken ATLAMA. */
  alternates: { canonical: "/basari-hikayeleri" }
};

/* ——— VAKA LİSTESİ ———
   ⚠️ Kart üzerinde metriklerin YALNIZCA ilk ikisi gösteriliyor; dördünü birden
      koymak listeyi rakam çorbasına çeviriyor ve hiçbiri okunmuyor. Tamamı
      detay sayfasında, kaynaklarıyla birlikte.
   ⚠️ Boş durum metni bilerek duruyor: ilerde tek vaka kalmayacak, dizi
      boşalırsa (ör. bir vaka yayından kaldırılırsa) sayfa yine düzgün açılsın.
   ⚠️⚠️ GİRİŞ CÜMLESİNİN KAYNAĞI `vakalar.ts`TEKİ `kaynak` ALANLARI (2026-09-13
      denetim bulgusu). Cümle "sayılar panelin kendi kayıtlarından geliyor"
      diyordu; oysa tek vakanın dört metriği Search Console ve Google İşletme
      Profili'nden (`vakalar.ts`, `metrikler[].kaynak`), gövdedeki 480/38 de
      Search Console ekranının açıklamasında. Ana sayfadaki güven şeridi
      (`components/sections/Guvence.tsx`, "Yayımlanan vaka" maddesi) bu
      sayfaya "rakamların kaynağı yazılı" diye bağlanıyor; bu cümle yanlışsa
      şeridin tek bağlantısı yanlış kaynak söyleyen bir sayfaya iniyor.
      ⚠️ YENİ VAKA EKLERKEN ya da bir `kaynak` değişirken bu cümleyi oku: yeni
         bir araç gelirse (ör. panelin kendi ölçümü) cümleye onu da ekle.
      ⚠️ "Her rakamın hemen yanında" YAZMA: kaynak satırı yalnız dört
         metrikte var, gövdedeki rakamların kaynağı ekran görüntüsü
         açıklamasında. */
export default function BasariHikayeleri() {
  return (
    <YaziSayfasi
      baslik="Başarı hikayeleri"
      ozet="Ölçülmüş sonuçlar: hangi işletmede ne yapıldı, ne kadar sürdü, hangi araçla doğrulandı."
      giris="Her vaka gerçek bir müşteriyle ve gerçek ölçümle yapıldı. Sayılar Search Console ve Google İşletme Profili kayıtlarından geliyor; kaynakları vaka sayfasında rakamların altında ve ekran görüntülerinin açıklamasında yazıyor. Ekran görüntüleri rötuşsuz. Listemiz kısa çünkü uydurmuyoruz; yenisi geldikçe buraya ekleyeceğiz."
      bosluk="Henüz yayımlanmış vaka yok."
    >
      {VAKALAR.length > 0 ? (
        <ul className="border-line/60 flex flex-col border-t">
          {VAKALAR.map((v) => (
            <li key={v.dilim} className="border-line/60 border-b">
              {/* ⚠️ Kart iki sütun: solda metin, sağda müşteri logosu. Logo
                  `lg:` altında GİZLİ — dar ekranda metnin altına düşüp kartın
                  ucuna asılı kalıyor, hiyerarşiyi bozuyor. */}
              <Link
                href={`/basari-hikayeleri/${v.dilim}`}
                className="group flex items-start justify-between gap-10 py-8"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="border-line-2 text-t2 rounded-full border px-2.5 py-0.5 text-[0.7rem] font-medium">
                      {v.sektor}
                    </span>
                    <span className="text-t3 text-[0.8rem]">{v.donem}</span>
                  </div>

                  <h2 className="baslik-duz text-t1 text-h3 mt-3 transition-colors duration-200">
                    {v.baslik}
                  </h2>
                  <p className="text-t1 mt-1 text-sm font-semibold">
                    {v.musteri}
                  </p>
                  <p className="text-t2 mt-3 max-w-prose text-sm leading-relaxed">
                    {v.ozet}
                  </p>

                  <div className="mt-5 flex flex-wrap gap-x-10 gap-y-3">
                    {v.metrikler.slice(0, 2).map((m) => (
                      <div key={m.etiket}>
                        <p className="baslik-duz text-t1 text-h3 tabular-nums">
                          {m.deger}
                        </p>
                        <p className="text-t2 text-[0.8rem]">{m.etiket}</p>
                      </div>
                    ))}
                  </div>

                  <span className="text-t1 mt-5 inline-flex items-center gap-2 text-sm font-semibold">
                    Vakayı oku
                    <ArrowRight className="size-4" />
                  </span>
                </div>

                {/* ⚠️ `brightness-0 invert` — güven şeridindeki işlemin aynısı:
                    logolar koyu metinli, koyu zeminde okunmuyor; siyaha
                    indirilip tersine çevrilince beyaz siluete dönüyor.
                    ⚠️ Boy 40px → 64px → 150px (kullanıcının istediği ölçü:
                       kartın sağındaki boşluğu kaplasın). Logo 720×271, yani
                       150px boyda ~399px genişliyor. Metin sütunu `flex-1
                       min-w-0` olduğu için kendini daraltıyor — 1512'de 700px
                       kalıyor, başlık iki satıra iniyor, taşma yok.
                       ⚠️ `lg`de (1024) wrap dar: orada 110px'e düşürülüyor,
                          yoksa metin sütunu 400px'in altına iniyor ve başlık
                          dört satıra bölünüyor. Tek ölçü İKİ kırılımda birden
                          çalışmıyor — büyütürken ikisini de ölç.
                    ⚠️ `self-center` — SABİT `mt-*` DEĞİL. Ata `items-start`,
                       logo kendini dikey ortalıyor. Sabit bir marj iki
                       kırılımda birden çalışmıyordu: `lg`de logo 110px,
                       `xl`de 150px, aynı marj ikisinde ayrı yere düşüyor.
                       `self-center` boydan bağımsız, ölçü değişse de ortada.
                    ⚠️ `mr-10` = soldaki `gap-10` ile aynı: logo kart kenarına
                       yapışmıyor, kendi bandının ortasında duruyor. Kaldırırsan
                       sağa yapışır ve künye şeridiyle hizası bozulur.
                    ⚠️ Opaklık 45 → 55 (hover 70 → 80): büyüyünce aynı
                       soluklukta lekeli duruyordu. Tam opak YAPMA — logo
                       müşterinin markası, bu sayfanın kahramanı değil; bu
                       boyutta zaten başlıkla eşit ağırlıkta duruyor. */}
                {v.logo && (
                  <Image
                    src={v.logo.src}
                    alt=""
                    aria-hidden
                    width={v.logo.en}
                    height={v.logo.boy}
                    className="mr-10 hidden h-[110px] w-auto shrink-0 self-center opacity-55 brightness-0 invert transition-opacity duration-200 group-hover:opacity-80 lg:block xl:h-[150px]"
                  />
                )}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </YaziSayfasi>
  );
}
