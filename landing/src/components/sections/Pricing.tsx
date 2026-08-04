"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { SectionHead, Reveal, RevealItem } from "@/components/ui/Reveal";
import { Button } from "@/components/ui/Button";
import { Check, ChevronDown } from "@/components/ui/Icons";
import { ease, useHoverLift } from "@/lib/motion";

/* ⚠️ RAKAMLAR config/plans.js İLE BİREBİR (BILLING_PACKAGES.priceTRY: 2990 / 9990)
   ve layout.tsx'teki JSON-LD offers ile aynı. Üçü birlikte değişir.
   Denetim: kartlar farklı yüksekliklerde bitiyordu → h-full + flex ile taban hizalandı. */

const PLANS = [
  {
    name: "Ücretsiz",
    price: "₺0",
    per: null,
    tag: "Tek site, ilk skorunu gör.",
    cta: { label: "Ücretsiz başla", href: "/register", variant: "secondary" as const },
    note: "Kredi kartı gerekmez",
    features: ["1 site", "1 manuel tarama · tek seferlik", "6 AI motorunda ölçüm", "Görünürlük skoru"],
  },
  {
    name: "Pro",
    price: "₺2.990",
    per: "/ay",
    tag: "Ölçmekle kalma: deploy et, before/after ile kanıtla.",
    cta: { label: "Pro'ya geç", href: "/register", variant: "primary" as const },
    note: "Aylık faturalandırılır",
    popular: true,
    features: [
      "3 site",
      "30 manuel tarama / ay",
      "Haftalık otomatik tarama",
      "Site başına 5 rakip takibi",
      "Yapısal sinyal deploy",
      "Before/after kanıt",
    ],
  },
  {
    name: "Ajans",
    price: "₺9.990",
    per: "/ay",
    tag: "Müşterilerini tek panelden yönet, raporu kendi adınla sun.",
    cta: { label: "Görüşme al", href: "#iletisim", variant: "secondary" as const },
    note: "Aylık faturalandırılır",
    features: [
      "25 site",
      "300 manuel tarama / ay",
      "Site başına 10 rakip takibi",
      "White-label rapor",
      "Çok kiracılı panel · ekip & roller",
    ],
  },
];

const MATRIX: [string, string, string, string][] = [
  ["6 AI motorunda ölçüm", "✓", "✓", "✓"],
  ["Görünürlük skoru", "✓", "✓", "✓"],
  ["Site sayısı", "1", "3", "25"],
  ["Manuel tarama", "1 · tek seferlik", "30 / ay", "300 / ay"],
  ["Haftalık otomatik tarama", "—", "✓", "✓"],
  ["Rakip takibi · site başına", "—", "5", "10"],
  ["Yapısal sinyal deploy (schema · llms.txt)", "—", "✓", "✓"],
  ["Before/after kanıt", "—", "✓", "✓"],
  ["White-label rapor", "—", "—", "✓"],
  ["Ekip & roller · çok kiracılı", "—", "—", "✓"],
];

export function Pricing() {
  const [open, setOpen] = useState(false);
  const lift = useHoverLift();

  return (
    /* Tonal bant burada başlıyor: "ürün ne yapar" yarısı bitti, "nasıl alınır" başladı.
       Denetim: sayfa 9.300px boyunca tek tondaydı — hiç ritim değişimi yoktu. */
    <section className="band bg-deep" id="fiyat">
      <div className="wrap">
        <Reveal>
          <SectionHead
            title="Basit, dürüst fiyatlandırma"
            lede="Danışmanlıkta kapsam görüşmede netleşir; paneli kendi başına kullanacaksan planlar sabit ve şeffaf."
          />
        </Reveal>

        <Reveal className="grid12 mt-12 items-stretch" stagger={0.08}>
          {PLANS.map((p) => (
            <RevealItem key={p.name} className="col-span-full sm:col-span-3 lg:col-span-4">
              <motion.div
                {...lift}
                className={`relative flex h-full flex-col rounded-[var(--radius-card)] bg-panel p-7 ${
                  p.popular
                    ? "border-2 border-ac-fill"
                    : "border border-line"
                }`}
              >
                {p.popular && (
                  <span className="absolute -top-3 left-7 rounded-full bg-ac-fill px-3 py-1 font-mono text-[0.7rem] font-bold tracking-[0.1em] text-white uppercase">
                    Popüler
                  </span>
                )}
                <h3 className="text-h3">{p.name}</h3>
                <p className="mt-3 flex items-baseline gap-1">
                  <span className="font-display text-[2.6rem] leading-none font-bold tracking-tight">
                    {p.price}
                  </span>
                  {p.per && <span className="text-lead text-t2">{p.per}</span>}
                </p>
                <p className="mt-3 min-h-[3.25rem] text-[0.95rem] leading-relaxed text-t2">
                  {p.tag}
                </p>

                <Button
                  href={p.cta.href}
                  variant={p.cta.variant}
                  size="lg"
                  className="mt-5 w-full"
                >
                  {p.cta.label}
                </Button>
                <p className="mt-3 text-center text-sm text-t3">{p.note}</p>

                <p className="lab mt-7">İçerir</p>
                <ul className="mt-4 flex flex-1 flex-col gap-3">
                  {p.features.map((f) => (
                    <li key={f} className="flex items-start gap-2.5">
                      <Check className="mt-1 size-4 shrink-0 text-ac" />
                      <span className="text-[0.95rem]">{f}</span>
                    </li>
                  ))}
                </ul>
              </motion.div>
            </RevealItem>
          ))}
        </Reveal>

        <div className="mt-10 flex justify-center">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls="ozellik-tablosu"
            className="inline-flex cursor-pointer items-center gap-2 rounded-[10px] bg-white bg-gradient-to-b from-white to-[#e6e4df] px-5 py-3 font-semibold text-bg shadow-[inset_0_1px_0_rgba(255,255,255,.9),0_1px_2px_rgba(0,0,0,.4)] transition-[background] duration-200 hover:to-white"
          >
            Detaylı özellikleri {open ? "gizle" : "göster"}
            <motion.span animate={{ rotate: open ? 180 : 0 }} transition={ease} className="grid">
              <ChevronDown className="size-5" />
            </motion.span>
          </button>
        </div>

        <AnimatePresence initial={false}>
          {open && (
            <motion.div
              id="ozellik-tablosu"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={ease}
              className="overflow-hidden"
            >
              <div className="scroll-x mt-8 rounded-[var(--radius-card)] border border-line bg-panel">
                <table className="w-full min-w-[42rem] border-collapse text-[0.95rem]">
                  <thead>
                    <tr>
                      {["Özellik", "Ücretsiz", "Pro", "Ajans"].map((h, i) => (
                        <th
                          key={h}
                          scope="col"
                          className={`border-b border-line-3 px-5 py-4 font-mono text-[0.7rem] font-medium tracking-[0.11em] text-t3 uppercase ${
                            i === 0 ? "text-left" : "text-center"
                          }`}
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {MATRIX.map((row) => (
                      <tr key={row[0]}>
                        <th
                          scope="row"
                          className="border-b border-line px-5 py-3.5 text-left font-medium"
                        >
                          {row[0]}
                        </th>
                        {row.slice(1).map((cell, i) => (
                          <td
                            key={i}
                            className={`border-b border-line px-5 py-3.5 text-center ${
                              cell === "—" ? "text-t3" : ""
                            }`}
                          >
                            {cell === "✓" ? (
                              <>
                                <Check className="mx-auto size-4 text-ac" />
                                <span className="sr-only">var</span>
                              </>
                            ) : cell === "—" ? (
                              <>
                                <span aria-hidden>—</span>
                                <span className="sr-only">yok</span>
                              </>
                            ) : (
                              cell
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}
