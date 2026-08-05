"use client";

import { SectionHead, Reveal, RevealItem } from "@/components/ui/Reveal";

/**
 * NASIL ÇALIŞIYORUZ — sabitlenen sahnede ANLATILAN panel.
 *
 * Kullanıcı Tabasco'nun biber sahnelerini referans verdi: obje ekranda kalıyor,
 * dönüşüyor, metin yanında değişiyor. Buradaki karşılığı panelin kendisi —
 * boş başlıyor, doluyor, kuruluyor, kanıtlanıyor. "Dönüşen obje" numara değil,
 * ürünün gerçek hikâyesi.
 *
 * ⚠️ AYRI BİR BÖLÜM OLARAK KURULMADI, MEVCUT BÖLÜM DÖNÜŞTÜ. Kullanıcı önce
 *    "motorların altına yeni bölüm" dedi; ama sayfada zaten sabitlenen panel +
 *    değişen metin olan bölüm burasıydı. İkincisini kurmak aynı şeyi iki kez
 *    anlatmak olurdu.
 *
 * ⚠️ PANEL ÇAPRAZ GEÇİŞLE KAYBOLMUYOR, YER DEĞİŞTİRİYOR. Referansın çekirdeği
 *    bu: obje sürekli ekranda, değişen şey metin ve objenin İÇİ. Paneli de
 *    fade-out/fade-in yapmak "slayt" hissi veriyordu; şimdi tek panel sağa-sola
 *    kayıyor, içindeki ekran çapraz geçiyor.
 *
 * ⚠️ VURGU KUTUSU tek kelimede ve terrakota dolgu üstünde BEYAZ metin
 *    (#bf4d24 + beyaz = 4,88:1, ölçüldü). Kutuyu açık renge çevirirsen metni
 *    de koyulaştırman gerekir.
 *
 * ⚠️ MOBİLDE YAN YANA DEĞİL, ALT ALTA ve sahne sabitlenmiyor. 390px'te panel
 *    yarım genişlikte okunmuyor; sabitlenmiş sahnede de dört adım tek ekrana
 *    sığmıyor. Mobil sürüm bilerek düz akıyor.
 */

const STAGES = [
  {
    n: "01",
    once: "Başlangıçta panel",
    vurgu: "BOŞ",
    title: "Tanışma görüşmesi",
    body: "Ne sattığınızı, hangi sorgularda anılmak istediğinizi ve bugün nerede olduğunuzu konuşuruz. Uygun değilsek bunu ilk görüşmede söyleriz.",
    when: "Tipik: 30 dakika · ücretsiz",
  },
  {
    n: "02",
    once: "Sonra her sorgu",
    vurgu: "ÖLÇÜLÜR",
    title: "Durum tespiti",
    body: "Hedef sorgularınız 6 AI motorunda ölçülür, sitenizin yapısal sinyalleri denetlenir. Çıktı: nerede anılıyorsunuz, nerede anılmıyorsunuz, neden.",
    when: "Tipik: 1 hafta",
  },
  {
    n: "03",
    once: "Eksik sinyal",
    vurgu: "YAYINLANIR",
    title: "Kurulum ve yayın",
    body: "Eksik yapısal varlıklar üretilir ve sitenizde yayına alınır. Kendi ekibiniz yapacaksa dosyaları ve kurulum yolunu devrederiz.",
    when: "Tipik: 2–4 hafta",
  },
  {
    n: "04",
    once: "Ve değişim",
    vurgu: "KANITLANIR",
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
        <Reveal className="max-w-[44rem]">
          <SectionHead
            title="Nasıl çalışıyoruz"
            lede="Ücretsiz tarama bir başlangıç noktası; asıl iş ondan sonrası. Panel dört adımda doluyor."
          />
        </Reveal>
      </div>

      {/* Adımlar — düz liste, sabitleme yok.
          ⚠️ Burada bir ara TAM EKRAN sabitlenen sinema sahnesi vardı (panel
             kenardan taşıyor, dört aşamada yer değiştiriyordu). Kullanıcı
             kaldırttı. Geri eklemeden önce iki şeyi düşün:
               · Panel anlatımını PanelProof'taki kamera turu ZATEN yapıyor;
                 ikisi arka arkaya gelince sayfa aynı şeyi iki kez anlatıyordu.
               · O sahne tek başına ~3.000px'ti; sayfa 16.000px'e çıkmıştı.
             Adımların METNİ burada duruyor, hiçbir bilgi kaybolmadı. */}
      <div className="wrap mt-12">
        <ol className="grid12 gap-y-14">
          {STAGES.map((x) => (
            <li key={x.n} className="col-span-full lg:col-span-6">
              <p className="font-mono text-xs font-bold tracking-[0.14em] text-ac">ADIM {x.n}</p>
              <h3 className="mt-3 font-display text-[clamp(1.7rem,3.4vw,2.4rem)] leading-[1.08] tracking-[-0.03em] text-t1">
                {x.once}{" "}
                <span className="inline-block bg-ac-fill px-2 pb-0.5 text-white">{x.vurgu}</span>
              </h3>
              <p className="mt-4 max-w-prose leading-relaxed text-t2">{x.body}</p>
              <p className="mt-4 text-sm font-semibold text-t1">{x.when}</p>
            </li>
          ))}
        </ol>
      </div>

      <div className="wrap">
        <Reveal className="grid12 mt-20 border-t border-line pt-12" stagger={0.07}>
          {SHAPES.map((x) => (
            <RevealItem key={x.title} className="col-span-full sm:col-span-3 lg:col-span-4">
              <h4 className="text-h4">{x.title}</h4>
              <p className="mt-2.5 text-[0.95rem] leading-relaxed text-t2">{x.body}</p>
            </RevealItem>
          ))}
          <RevealItem className="col-span-full">
            <p className="mt-4 text-t2">
              Rakamı görüşmede netleştiriyoruz — kapsamı bilmeden fiyat vermek ikimizi de yanıltır.
            </p>
          </RevealItem>
        </Reveal>
      </div>
    </section>
  );
}
