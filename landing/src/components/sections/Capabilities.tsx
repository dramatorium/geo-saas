"use client";

import { motion } from "motion/react";
import { SectionHead, Reveal, RevealItem } from "@/components/ui/Reveal";
import { useHoverLift } from "@/lib/motion";

/* ⚠️ İKİ DEĞİŞİKLİK — geri alınabilir, ikisi de denetim bulgusuna dayanıyor:
   1) Başlık "Bunlar da var" idi. Bir bölümün adı bir editoryal karar verilmediğini
      ilan ediyordu. İçerik üçü de "Okami senin yığınına nasıl bağlanır" — başlık onu söylüyor.
   2) Kod, kil objelerin (laptop/monitör) EKRANINA basılıydı: masaüstünde 10px,
      mobilde 6px — bölümün tüm anlatımı okunamayan bir yazıdaydı. Kod artık gerçek,
      okunur bir blokta. Kil görselleri diskte duruyor (obj-clay-*.webp). */

const CARDS = [
  {
    title: "MCP sunucusu",
    body: "MCP konuşan ajanlar Okami'ye doğrudan bağlanır; geo_audit aracıyla siteni kendileri tarar.",
    code: [
      { t: "// AI ajanı Okami'ye bağlanır", c: "cm" },
      { t: "POST /mcp", c: "kw" },
      { t: '{ "method": "tools/call",', c: "" },
      { t: '  "params": { "name": "geo_audit",', c: "" },
      { t: '    "arguments": { "url": "orneksite.com" } } }', c: "" },
    ],
    span: "lg:col-span-6",
  },
  {
    title: "Search Console bağlantısı",
    body: "Google hesabını bir kez bağla; arama tarafındaki veri panele kendiliğinden akmaya başlasın.",
    chain: ["Okami", "Search Console", "Senkron"],
    meta: "tıklama · gösterim · ortalama sıra · sorgu",
    span: "lg:col-span-6",
  },
  {
    title: "Keşif dosyaları",
    body: "Motorların okuduğu yapısal dosyalar üretilir ve sitende yayına alınır — tahmine yer kalmaz.",
    code: [
      { t: "$ curl orneksite.com/llms.txt", c: "kw" },
      { t: "✓ llms.txt — hizmet kapsamı", c: "ok" },
      { t: "✓ ai-plugin.json — araç yüzeyi", c: "ok" },
      { t: "✓ JSON-LD — Organization", c: "ok" },
    ],
    span: "lg:col-span-12",
  },
];

function Code({ lines }: { lines: { t: string; c: string }[] }) {
  return (
    <pre className="scroll-x mt-5 rounded-[var(--radius-ctl)] bg-ink px-4 py-4 font-mono text-sm leading-relaxed text-[#e8ddd0]">
      <code>
        {lines.map((l, i) => (
          <div
            key={i}
            className={
              l.c === "cm"
                ? "text-[#a2917f]"
                : l.c === "kw"
                  ? "text-[#f0a878]"
                  : l.c === "ok"
                    ? "text-[#8fd6a8]"
                    : ""
            }
          >
            {l.t}
          </div>
        ))}
      </code>
    </pre>
  );
}

export function Capabilities() {
  const lift = useHoverLift();
  return (
    <section className="band">
      <div className="wrap">
        <Reveal>
          <SectionHead
            eyebrow="Panelin ötesinde."
            title="Bağlantılar ve çıktılar"
            className="max-w-[42rem]"
          />
        </Reveal>

        <Reveal className="grid12 mt-10">
          {CARDS.map((c) => (
            <RevealItem key={c.title} className={`col-span-full ${c.span}`}>
              <motion.article
                {...lift}
                className="flex h-full flex-col rounded-[var(--radius-card)] border border-line bg-card p-6 shadow-[var(--shadow-sm)] transition-shadow duration-200 hover:shadow-[var(--shadow-md)] sm:p-7"
              >
                <h3>{c.title}</h3>
                <p className="mt-3 max-w-prose text-sub">{c.body}</p>

                {c.chain && (
                  <>
                    <ul className="mt-5 flex flex-wrap items-center gap-2">
                      {c.chain.map((s, i) => (
                        <li key={s} className="flex items-center gap-2">
                          <span className="rounded-full border border-line bg-inset px-3 py-1.5 text-sm font-medium">
                            {s}
                          </span>
                          {i < c.chain!.length - 1 && (
                            <span className="text-faint" aria-hidden>
                              →
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                    <p className="mt-4 font-mono text-sm text-faint">{c.meta}</p>
                  </>
                )}

                {c.code && <Code lines={c.code} />}
              </motion.article>
            </RevealItem>
          ))}
        </Reveal>
      </div>
    </section>
  );
}
