"use client";

import { SectionHead, Reveal, RevealItem } from "@/components/ui/Reveal";
import { Check } from "@/components/ui/Icons";

/* Arketip A — tam ölçü editoryal, 5/7.
   Denetimde sayfanın en tutarlı bölümü buydu; sistemin omurgası olarak seçildi.
   Tek değişiklik: kolonlar ızgaraya oturdu (429/668 → 461/655). */

const ROWS = [
  {
    title: "Marka ve büyüme ekipleri",
    body: "Kendi kategorinizde AI'ın kimi andığını bilmek, rakibin önde olduğu yerleri kapatmak istiyorsunuz.",
    gets: [
      "6 AI motorunda hedef sorgu bazlı görünürlük ölçümü",
      "Eksik yapısal sinyaller üretilip sitenizde yayına alınır",
      "Rakip kıyası — pazar payı ve sizi geçtiği promptlar",
      "Aylık önce/sonra raporu",
    ],
  },
  {
    title: "SEO ve içerik ajansları",
    body: "GEO'yu yeni bir hizmet kalemi olarak müşterinize satmak ve birden çok müşteriyi tek yerden yönetmek istiyorsunuz.",
    gets: [
      "Çoklu müşteri paneli — her müşteri ayrı çalışma alanı",
      "Müşteriye sunulabilir rapor çıktısı",
      "Yapısal varlıkların müşteri sitesine deploy'u",
      "Ekibinize devir — süreci siz yürütecekseniz kurulum ve eğitim",
    ],
  },
  {
    title: "Kurucular ve KOBİ'ler",
    body: "Teknik ekibiniz yok; sitenizin AI'a hazır olmasını istiyorsunuz ama bunu kendiniz kurmak istemiyorsunuz.",
    gets: [
      "Sitenizin AI görünürlük durum tespiti",
      "Gereken dosyalar üretilip sizin yerinize yayına alınır",
      "WordPress eklentisi ya da doğrudan kurulum — hangisi uygunsa",
      "Sade aylık özet: skor arttı mı, nerede",
    ],
  },
];

export function Audiences() {
  return (
    <section className="band" id="kimler">
      <div className="wrap">
        <Reveal>
          <SectionHead
            title="Kimlerle çalışıyoruz"
            lede="Üçünde de iş aynı: AI cevaplarında görünürlüğü ölçmek, eksik yapısal sinyalleri üretip yayına almak, değişimi raporlamak. Farklı olan, elinize ne geçtiği."
          />
        </Reveal>

        <Reveal className="mt-12 flex flex-col" stagger={0.08}>
          {ROWS.map((r) => (
            <RevealItem key={r.title} className="grid12 border-t border-line py-8 first:border-t-0 md:py-10">
              <div className="col-span-full lg:col-span-5">
                <h3>{r.title}</h3>
                <p className="mt-3 max-w-prose text-sub">{r.body}</p>
              </div>
              <div className="col-span-full lg:col-span-7">
                <p className="lab">Elinize ne geçer</p>
                <ul className="mt-4 flex flex-col gap-3.5">
                  {r.gets.map((g) => (
                    <li key={g} className="flex items-start gap-3">
                      <Check className="mt-1 size-4 shrink-0 text-ac-ink" />
                      <span className="text-[0.95rem] leading-relaxed">{g}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </RevealItem>
          ))}
        </Reveal>
      </div>
    </section>
  );
}
