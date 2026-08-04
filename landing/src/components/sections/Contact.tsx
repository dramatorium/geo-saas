"use client";

import { useState, type FormEvent } from "react";
import { motion } from "motion/react";
import { SectionHead, Reveal, RevealItem } from "@/components/ui/Reveal";
import { Mail, Phone, Pin, ArrowRight, Check } from "@/components/ui/Icons";
import { ease, usePress } from "@/lib/motion";

/* Denetim düzeltmeleri:
   · Sol kolon 279px, form 627px → 348px boş kolon. Sol kolon artık kanalların altında
     "ne olur" listesiyle doluyor (uydurma vaat değil; sayfada zaten söylenenler).
   · KVKK onay kutusu 16×16 ve <label for> BAĞI YOKTU — metne tıklayınca işaretlenmiyor,
     ekran okuyucu etiketi okumuyordu. 24×24 ve gerçek label.
   · <select> yerel görünümdeydi (kare köşe + OS oku); diğer alanlarla aynı kabuğa alındı.
   ⚠️ Form gerçekten POST /api/contact'a gidiyor (controllers/contactController.js). */

const TOPICS = [
  "Durum tespiti — tek seferlik denetim",
  "Sürekli çalışma — aylık",
  "Ajans / white-label",
  "Başka bir konu",
];

const field =
  "w-full min-h-12 rounded-[var(--radius-ctl)] border border-line bg-panel px-4 py-3 text-body text-t1 " +
  "placeholder:text-t3 transition-colors duration-200 hover:border-line-3";

export function Contact() {
  const press = usePress();
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [msg, setMsg] = useState("");

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    setState("sending");
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error();
      setState("done");
      setMsg("Aldık. En kısa sürede dönüş yapacağız.");
      form.reset();
    } catch {
      setState("error");
      setMsg("Gönderilemedi. Doğrudan info@okamihub.com adresine yazabilirsiniz.");
    }
  }

  return (
    <section className="band bg-deep" id="iletisim">
      <div className="wrap grid12 items-start">
        <div className="col-span-full lg:sticky lg:top-24 lg:col-span-5 lg:self-start">
          <Reveal>
            <SectionHead
              title="Konuşalım"
              lede="Sitenizi tarayıp ne çıktığını birlikte okuyalım. Uygun olmadığımızı düşünürsek bunu ilk görüşmede söyleriz — kimsenin vakti boşa gitmesin."
            />
            <RevealItem>
              <ul className="mt-8 flex flex-col gap-4">
                <li className="flex items-center gap-3">
                  <Mail className="size-[18px] shrink-0 text-ac" />
                  <a
                    href="mailto:info@okamihub.com"
                    className="min-h-11 py-2.5 font-medium underline decoration-line-3 underline-offset-4 transition-colors duration-200 hover:text-ac"
                  >
                    info@okamihub.com
                  </a>
                </li>
                <li className="flex items-center gap-3">
                  <Phone className="size-[18px] shrink-0 text-ac" />
                  <a
                    href="tel:+905313182005"
                    className="min-h-11 py-2.5 font-medium underline decoration-line-3 underline-offset-4 transition-colors duration-200 hover:text-ac"
                  >
                    +90 531 318 20 05
                  </a>
                </li>
                <li className="flex items-center gap-3">
                  <Pin className="size-[18px] shrink-0 text-ac" />
                  <span className="font-medium">Rize/Merkez, Türkiye</span>
                </li>
              </ul>
            </RevealItem>
            <RevealItem>
              {/* Sol kolonun boş kalan alt yarısı — uydurma vaat yok, ilk görüşmenin
                  sayfada zaten anlatılan içeriği. */}
              <div className="mt-10 border-t border-line-3 pt-6">
                <p className="lab">İlk görüşmede</p>
                <ul className="mt-4 flex flex-col gap-3">
                  {[
                    "Hangi sorgularda anılmak istediğinizi konuşuruz",
                    "Bugün nerede olduğunuza birlikte bakarız",
                    "Uygun değilsek bunu ilk görüşmede söyleriz",
                  ].map((t) => (
                    <li key={t} className="flex items-start gap-2.5">
                      <Check className="mt-1 size-4 shrink-0 text-ac" />
                      <span className="text-[0.95rem] leading-relaxed text-t2">{t}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </RevealItem>
          </Reveal>
        </div>

        <div className="col-span-full lg:col-span-7">
          <motion.form
            onSubmit={onSubmit}
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={ease}
            className="rounded-[var(--radius-surface)] border border-line bg-panel p-6 sm:p-8"
          >
            <div className="grid gap-5 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <label htmlFor="cf-name" className="text-sm font-semibold">
                  Ad soyad
                </label>
                <input id="cf-name" name="name" required autoComplete="name" placeholder="Adınız" className={field} />
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="cf-email" className="text-sm font-semibold">
                  E-posta
                </label>
                <input
                  id="cf-email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="siz@sirketiniz.com"
                  className={field}
                />
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="cf-company" className="text-sm font-semibold">
                  Şirket <span className="font-normal text-t3">· isteğe bağlı</span>
                </label>
                <input id="cf-company" name="company" autoComplete="organization" placeholder="Şirket adı" className={field} />
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="cf-site" className="text-sm font-semibold">
                  Site <span className="font-normal text-t3">· isteğe bağlı</span>
                </label>
                <input id="cf-site" name="website" autoComplete="url" placeholder="siteniz.com" className={field} />
              </div>
            </div>

            <div className="mt-5 flex flex-col gap-2">
              <label htmlFor="cf-topic" className="text-sm font-semibold">
                Ne konuşmak istiyorsunuz?
              </label>
              <div className="relative">
                <select id="cf-topic" name="topic" className={`${field} appearance-none pr-11`} defaultValue={TOPICS[0]}>
                  {TOPICS.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
                <span className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-t3" aria-hidden>
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </span>
              </div>
            </div>

            <div className="mt-5 flex flex-col gap-2">
              <label htmlFor="cf-msg" className="text-sm font-semibold">
                Mesaj
              </label>
              <textarea
                id="cf-msg"
                name="message"
                required
                rows={4}
                placeholder="Hangi sorgularda anılmak istiyorsunuz? Bugün nerede olduğunuzu biliyor musunuz?"
                className={`${field} resize-y`}
              />
            </div>

            {/* bal kabı — Express tarafındaki mevcut alanla aynı ad */}
            <input
              type="text"
              name="website2"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden
              className="absolute -left-[9999px] size-0"
            />

            <div className="mt-6 flex items-start gap-3">
              <input
                id="cf-consent"
                name="consent"
                type="checkbox"
                required
                className="mt-0.5 size-6 shrink-0 cursor-pointer accent-[var(--color-ac)]"
              />
              <label htmlFor="cf-consent" className="cursor-pointer text-sm leading-relaxed text-t2">
                <a href="/kvkk.html" className="font-medium text-ac underline underline-offset-2">
                  KVKK aydınlatma metnini
                </a>{" "}
                okudum; mesajımdaki bilgilerin bana dönüş yapılması amacıyla işlenmesini kabul
                ediyorum.
              </label>
            </div>

            <motion.button
              type="submit"
              disabled={state === "sending"}
              {...press}
              className="mt-7 inline-flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] bg-white bg-gradient-to-b from-white to-[#e6e4df] px-6 font-semibold text-bg shadow-[inset_0_1px_0_rgba(255,255,255,.9),0_1px_2px_rgba(0,0,0,.4)] transition-[background] duration-200 hover:to-white disabled:cursor-wait disabled:opacity-70"
            >
              {state === "sending" ? "Gönderiliyor…" : "Gönder"}
              {state !== "sending" && <ArrowRight className="size-[18px]" />}
            </motion.button>

            {msg && (
              <p
                role="status"
                className={`mt-4 text-center text-sm font-medium ${state === "error" ? "text-neg" : "text-pos"}`}
              >
                {msg}
              </p>
            )}
          </motion.form>
        </div>
      </div>
    </section>
  );
}
