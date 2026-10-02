"use client";

import { SectionHead, Reveal, RevealItem } from "@/components/ui/Reveal";
import { KITLELER } from "@/lib/kitleler";

/**
 * KİMLERLE ÇALIŞIYORUZ — üç kitle, yan yana.
 *
 * ⚠️ "ELİNİZE NE GEÇER" MADDELERİ KALDIRILDI (kullanıcı isteği). Üç kitlenin
 *    her birinde dört madde vardı — toplam 12 madde, 166 kelime, 1.102px,
 *    yani sayfanın %8,7'si. Bölümün işi "bu bana mı?" sorusunu cevaplamak;
 *    o iş üç başlık ve üç cümleyle zaten yapılıyor.
 *
 * ⚠️ ÜST CÜMLE DE DEĞİŞTİ, ŞART. Eski hâli "…Farklı olan, elinize ne geçtiği."
 *    diye bitiyordu — o cümle kaldırılan madde listelerini kuruyordu. Kalsaydı
 *    bölüm göstermediği bir şeyi vaat ediyor olurdu.
 *
 * ⚠️ TABLETTE DE ÜÇLÜ (sm:col-span-2). Önce sm:col-span-3 idi ve 820pxde
 *    2+1 diye kırılıyordu — üçüncü kart tek başına alt satırda kalıyordu.
 * ⚠️ ALT ALTA DEĞİL YAN YANA. Eskiden her kitle tam genişlikte bir satırdı ve
 *    satırın yüksekliğini SAĞDAKİ dört maddelik liste belirliyordu; soldaki
 *    başlık+cümle kısa kaldığı için altında koca boşluklar oluşuyordu
 *    (kullanıcının karesinde net görülüyor). Üç kart eşit sütunda olunca o
 *    boşluk yapısal olarak imkânsız.
 */

/* ⚠️⚠️ YEREL `ROWS` DİZİSİ KALDIRILDI (2026-10-02 kullanıcı bulgusu). Burada
   üç başlık ve üç cümle KOPYA duruyordu ve 08-28 yeniden adlandırmasını
   kaçırmıştı: bu dosya hâlâ "Marka ve büyüme ekipleri" / "SEO ve içerik
   ajansları" / "Kurucular ve KOBİ'ler" diyordu, canlı metinler ise
   "Startup ve kuruluş aşamasındaki ekipler" / "KOBİ'ler" / "Büyük ve
   kurumsal şirketler".
   Bölüm bugün SAYFADA DEĞİL, yani kimse yanlış metni görmüyordu; ama geri
   açıldığı anda sitede iki farklı kitle adlandırması olacaktı. Eski kopya
   zaten bir kez ayrışmıştı, ikinci kez ayrışmasın diye tek kaynağa bağlandı.
   ⚠️ `lib/kitleler.ts` TEK KAYNAK: aynı metinler maket bölümünde
      (`Buyume.tsx` üzerinden) de oradan okunuyor. Metni değiştireceksen
      orada değiştir, iki yüzey birden değişsin.
   ⚠️ `KITLELER` görsel alanları da taşıyor (`gorsel`, `olcek`, `dip`); bu
      bölüm onları KULLANMIYOR (burada kart düzeni var, sahne değil). Kullanılmayan
      alan kopya üretmekten iyidir; görseli de göstermek istersen maket
      bölümündeki yerleşimi oradan al, yeniden ölçmeden kart içine koyma. */

export function Audiences() {
  return (
    <section className="band" id="kimler">
      <div className="wrap">
        <Reveal>
          <SectionHead
            title="Kimlerle çalışıyoruz"
            lede="Üçünde de iş aynı: AI cevaplarında görünürlüğü ölçmek, eksik yapısal sinyalleri üretip yayına almak, değişimi raporlamak."
          />
        </Reveal>

        <Reveal className="grid12 mt-12" stagger={0.08}>
          {KITLELER.map((k) => (
            <RevealItem
              key={k.baslik}
              className="col-span-full sm:col-span-2 lg:col-span-4"
            >
              <div className="h-full rounded-[var(--radius-surface)] border border-line bg-panel p-7">
                <h3 className="text-h4">{k.baslik}</h3>
                <p className="mt-3 leading-relaxed text-t2">{k.metin}</p>
              </div>
            </RevealItem>
          ))}
        </Reveal>
      </div>
    </section>
  );
}
