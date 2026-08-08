import { KurtKlip } from "@/components/ui/KurtKlip";

/* ——— FOOTER'DAKİ İŞARET EDEN KURT ———
   Odak bölümündeki kurt karakterinin aynısı; oradaki klibin ilk karesi
   başlangıç görseli olarak verilip Higgsfield (kling3_0_turbo) ile 5 sn'lik
   yeni bir çekim üretildi: yukarı bakıyor → parmağıyla yukarıyı gösteriyor →
   sonra bize dönüp bakıyor → kola indirip başlangıç pozuna dönüyor.
   Son kare ilk kareyle aynı poz olduğu için `loop` dikişsiz.

   ⚠️ OYNATMA VE MASKELEME MANTIĞI BURADA DEĞİL, `ui/KurtKlip.tsx`'te —
      404'teki üzgün kurt da aynı bileşeni kullanıyor, gerekçeler orada yazılı.

   ⚠️⚠️ BU KLİBİN ZEMİNİ `panel` (#232327) İÇİN KALİBRE EDİLDİ (girdi
      33,32,35). Başka bir yüzeye taşırsan kutu görünür hâle gelir; yeniden
      kalibre etmeden taşıma. 404'teki klip aynı sebeple ayrı bir dosya.

   ⚠️ Genişlik 210px: klip 420×562, yani tam 2× — 2x ekranda birebir piksel.
      Büyütürsen yumuşar, küçültürsen boşuna bant iner.

   ⚠️ Ayak altındaki gölge KARELERE GÖMÜLÜ, CSS değil. Video zemini opak:
      altına konan gölge arkada kalır, üstüne konan ayakları karartır.
      Elips ayak bandına göre ölçüldü (kaynak karede x 271→536, taban y=994). */

export function KurtIsaret() {
  return (
    <KurtKlip
      webm="/vid/kurt-isaret.webm"
      mp4="/vid/kurt-isaret.mp4"
      afis="/img/kurt-isaret-afis.webp"
      en={420}
      boy={562}
      /* ⚠️ Yatay pay ÖLÇÜLDÜ: sol %10,6 · sağ %15,0 (kol yukarı kalkıyor,
         sol dar taraf). 9 onun biraz altında. */
      tuyX={9}
      className="w-[210px] shrink-0"
    />
  );
}
