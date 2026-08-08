"use client";

import { SectionHead, Reveal, RevealItem } from "@/components/ui/Reveal";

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

const ROWS = [
  {
    title: "Marka ve büyüme ekipleri",
    body: "AI'ın kimi önerdiğini, rakiplerinizin nerede öne çıktığını ve hangi alanlarda fırsat olduğunu keşfedin.",
  },
  {
    title: "SEO ve içerik ajansları",
    body: "AI görünürlüğünü tek panelden takip edin, fırsatları bulun ve sonuçları kolayca raporlayın.",
  },
  {
    title: "Kurucular ve KOBİ'ler",
    body: "Teknik detaylarla uğraşmadan markanızı yapay zekâ çağına hazırlayın. Eksikleri biz bulalım ve doğru adımları birlikte atalım.",
  },
];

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
          {ROWS.map((r) => (
            <RevealItem
              key={r.title}
              className="col-span-full sm:col-span-2 lg:col-span-4"
            >
              <div className="h-full rounded-[var(--radius-surface)] border border-line bg-panel p-7">
                <h3 className="text-h4">{r.title}</h3>
                <p className="mt-3 leading-relaxed text-t2">{r.body}</p>
              </div>
            </RevealItem>
          ))}
        </Reveal>
      </div>
    </section>
  );
}
