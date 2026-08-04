"use client";

import Image from "next/image";
import { SectionHead, Reveal, RevealItem } from "@/components/ui/Reveal";

/* Arketip B — 4/8. ⚠️ items-start ŞART:
   denetimde yan metin panel görselinin 132px ALTINDAN başlayıp 131px üstünde bitiyordu
   (dikey ortalanmıştı) — iki kolon arasında hiçbir hat tutmuyordu. */

const PANEL_ITEMS = [
  "Rakip görünürlüğü karşılaştırması",
  "Pazar payı (SoV) dağılımı",
  "Seni geçtiği promptlar · motoruyla",
  "Sıra farkı · senin poz. / onun poz.",
];

export function Competitors() {
  return (
    <section className="band">
      <div className="wrap grid12 items-start">
        <div className="col-span-full lg:col-span-4">
          <Reveal>
            <SectionHead eyebrow="Rakip nerede kazanıyor?" title="Prompt prompt gör." />
            <RevealItem as="p">
              <span className="mt-5 block text-lead leading-relaxed text-sub">
                Her hedef sorguda kim önde — pazar payı, sıra farkı ve seni geçtiği promptlar,
                hangi motorda olduğuyla birlikte.
              </span>
            </RevealItem>
            <RevealItem>
              <p className="lab mt-8">Panelde</p>
              <ul className="mt-4 flex flex-col gap-3 border-t border-line pt-4">
                {PANEL_ITEMS.map((t) => (
                  <li key={t} className="border-b border-line pb-3 text-[0.95rem] text-ink">
                    {t}
                  </li>
                ))}
              </ul>
            </RevealItem>
          </Reveal>
        </div>

        <div className="col-span-full lg:col-span-8">
          <Reveal>
            <RevealItem>
              <div className="overflow-hidden rounded-[var(--radius-surface)] border border-line bg-card shadow-[var(--shadow-lg)]">
                <Image
                  src="/img/panel-rakip-live.webp"
                  alt="Okami paneli — Rakipler ekranı: rakip görünürlüğü, pazar payı (SoV) ve seni geçtiği promptlar tablosu"
                  width={2000}
                  height={1550}
                  sizes="(max-width: 1024px) 100vw, 752px"
                  className="block h-auto w-full"
                />
              </div>
            </RevealItem>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
