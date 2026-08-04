"use client";

import { SectionHead, Reveal, RevealItem } from "@/components/ui/Reveal";

/* Arketip A — 4 × 3 kolon.
   ⚠️ Eskisinde ilk iki adımın üst çizgisi kalın siyah, son ikisi ince açıktı
   (nth-child(n+3) → "ilk ikisi şimdi, son ikisi sonra"). Sayfada bunu açıklayan
   hiçbir şey yoktu; ziyaretçi kod olarak değil RENDER HATASI olarak okuyordu.
   Ayrım kaldırıldı — dört adım da eşit. Sıra bilgisini "Adım n" zaten taşıyor. */

const STEPS = [
  {
    n: "Adım 1",
    title: "Tanışma görüşmesi",
    body: "Ne sattığınızı, hangi sorgularda anılmak istediğinizi ve bugün nerede olduğunuzu konuşuruz. Uygun değilsek bunu ilk görüşmede söyleriz.",
    when: "Tipik: 30 dakika · ücretsiz",
  },
  {
    n: "Adım 2",
    title: "Durum tespiti",
    body: "Hedef sorgularınız 6 AI motorunda ölçülür, sitenizin yapısal sinyalleri denetlenir. Çıktı: nerede anılıyorsunuz, nerede anılmıyorsunuz, neden.",
    when: "Tipik: 1 hafta",
  },
  {
    n: "Adım 3",
    title: "Kurulum ve yayın",
    body: "Eksik yapısal varlıklar üretilir ve sitenizde yayına alınır. Kendi ekibiniz yapacaksa dosyaları ve kurulum yolunu devrederiz.",
    when: "Tipik: 2–4 hafta",
  },
  {
    n: "Adım 4",
    title: "Ölçüm ve rapor",
    body: "Aynı sorgular düzenli aralıkla yeniden ölçülür. Değişimi önce/sonra olarak raporlarız — arttıysa da artmadıysa da.",
    when: "Aylık · sürekli",
  },
];

const SHAPES = [
  {
    title: "Durum tespiti",
    body: "Tek seferlik proje. Ölçüm + denetim + ne yapılması gerektiği. Devamını getirmek zorunda değilsiniz.",
  },
  {
    title: "Sürekli çalışma",
    body: "Aylık. Üretim, yayın ve ölçüm birlikte yürür. Kapsam site sayısına ve hedef sorgu sayısına göre belirlenir.",
  },
  {
    title: "Ajans / white-label",
    body: "Müşteri sayısına göre. Panel sizin adınıza çalışır, raporu siz sunarsınız.",
  },
];

export function Process() {
  return (
    <section className="band" id="nasil">
      <div className="wrap">
        <Reveal>
          <SectionHead
            title="Nasıl çalışıyoruz"
            lede="Ücretsiz tarama bir başlangıç noktası; asıl iş ondan sonrası. Tipik bir çalışma dört adımda yürür."
          />
        </Reveal>

        <Reveal className="grid12 mt-12" stagger={0.07}>
          {STEPS.map((s) => (
            <RevealItem key={s.n} className="col-span-full border-t-2 border-ink pt-5 sm:col-span-3 lg:col-span-3">
              <span className="font-mono text-sm font-bold tracking-[0.08em] text-ac-ink">{s.n}</span>
              <h4 className="mt-2">{s.title}</h4>
              <p className="mt-2.5 text-sm leading-relaxed text-sub">{s.body}</p>
              <p className="mt-3.5 text-sm font-semibold">{s.when}</p>
            </RevealItem>
          ))}
        </Reveal>

        <Reveal className="grid12 mt-14 border-t border-line pt-10" stagger={0.07}>
          {SHAPES.map((s) => (
            <RevealItem key={s.title} className="col-span-full sm:col-span-3 lg:col-span-4">
              <h4 className="text-h4">{s.title}</h4>
              <p className="mt-2.5 text-[0.95rem] leading-relaxed text-sub">{s.body}</p>
            </RevealItem>
          ))}
          <RevealItem className="col-span-full">
            <p className="mt-4 text-sub">
              Rakamı görüşmede netleştiriyoruz — kapsamı bilmeden fiyat vermek ikimizi de yanıltır.
            </p>
          </RevealItem>
        </Reveal>
      </div>
    </section>
  );
}
