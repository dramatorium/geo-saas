import type { Metadata } from "next";
import { YaziSayfasi } from "@/components/ui/YaziSayfasi";
import { VakaKart } from "@/components/landing/VakaKart";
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
   ⚠️⚠️ KART ARTIK ANA SAYFAYLA ORTAK (`components/landing/VakaKart`).
      Buradaki kart ayrı yazılmıştı ve ayrışmıştı: İKİ metrik gösteriyordu
      ve metriklerin `kaynak` satırı YOKTU, oysa ana sayfadaki üçünü
      kaynağıyla gösteriyordu. Aynı vakayı iki sayfada farklı okuyan
      ziyaretçi hangisinin doğru olduğunu bilemiyordu.
   ⚠️ Kart üzerinde metriklerin yalnızca ilk ÜÇÜ gösteriliyor; dördünü birden
      koymak listeyi rakam çorbasına çeviriyor ve hiçbiri okunmuyor. Tamamı
      detay sayfasında.
   ⚠️ Müşteri logosu YALNIZ BU SAYFADA (`logo`): ana sayfadaki özet kart dar,
      logo orada başlığı aşağı itiyordu.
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
      goz="ÖLÇÜLEN İŞLER"
      baslik="Başarı hikayeleri"
      ozet="Ölçülmüş sonuçlar: hangi işletmede ne yapıldı, ne kadar sürdü, hangi araçla doğrulandı."
      giris="Her vaka gerçek bir müşteriyle ve gerçek ölçümle yapıldı. Sayılar Search Console ve Google İşletme Profili kayıtlarından geliyor; kaynakları vaka sayfasında rakamların altında ve ekran görüntülerinin açıklamasında yazıyor. Ekran görüntüleri rötuşsuz. Listemiz kısa çünkü uydurmuyoruz; yenisi geldikçe buraya ekleyeceğiz."
      bosluk="Henüz yayımlanmış vaka yok."
    >
      {VAKALAR.length > 0 ? (
        <div className="vaka-liste vaka-sutun">
          {VAKALAR.map((v) => (
            <VakaKart key={v.dilim} v={v} logo />
          ))}
        </div>
      ) : null}
    </YaziSayfasi>
  );
}
