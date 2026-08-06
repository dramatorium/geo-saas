"use client";

import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { SectionHead, Reveal, RevealItem } from "@/components/ui/Reveal";
import { Button } from "@/components/ui/Button";
import { Check } from "@/components/ui/Icons";
import { useHoverLift } from "@/lib/motion";

/**
 * FİYATLANDIRMA — beş paket + aylık/yıllık anahtarı.
 *
 * ⚠️⚠️ RAKAMLAR ŞU AN `config/plans.js` İLE EŞLEŞMİYOR VE BU BİLİNÇLİ BİR ARA
 *    DURUM. Katalogda hâlâ eski iki paket var (`plan-pro` ₺2.990 ·
 *    `plan-agency` ₺9.990); yeni beşli merdiven (ücretsiz · 7.500 · 10.000 ·
 *    15.000 · teklif) kullanıcının verdiği ürün kararı ve backend'i ayrı bir
 *    turda taşınacak: Prisma `enum Plan` migration + `PLAN_LIMITS` + checkout
 *    paket kimlikleri + `test/billing-*`.
 *    ⚠️ BU YÜZDEN ÜCRETLİ KADEMELERİN CTA'SI `/register` DEĞİL `#iletisim`.
 *       Self-servis checkout'a bağlarsak müşteri ₺7.500 görüp katalogdaki
 *       ₺2.990'ı öder ya da eşleşen paket olmadığı için hiç ödeyemez.
 *       Backend taşınana kadar bu bağlantıları değiştirme.
 *    ⚠️ `test/landing-pricing.test.js` bu dosyayı DENETLEMİYOR — o test eski
 *       `public/index.html`i okuyor. Yani buradaki drift'i yakalayan bir
 *       bekçi YOK. Backend taşındığında testi bu dosyaya da bağla.
 *    Tarihçe: 07-26'da landing ₺4.999 ilan ederken katalog ₺2.990'dı ve
 *    "500 tarama/ay" yazarken gerçek limit 30'du (16 kat). Aynı tuzak.
 *
 * ⚠️ TASARIM KARARI — BU BÖLÜM SABİTLENMİYOR (sticky/pin YOK), bilerek.
 *    Sayfanın üç bölümü pinli; fiyat ise bir KARAR yüzeyi: kullanıcı ileri
 *    geri bakıp karşılaştırmak ister. Pin, karşılaştırmayı kaydırma sırasına
 *    hapseder. Hareket burada gösteri değil okuma sırası kuruyor: kartlar
 *    sırayla beliriyor, anahtar ve fiyatlar yumuşak geçiyor.
 *    ⚠️ 3B obje de EKLENMEDİ: bir önceki bölüm (Bağlantılar) zaten 3B dizilim;
 *       fiyatın yanında ikinci bir 3B sahne sayılarla yarışır. Premium hissi
 *       burada tipografi, boşluk ve mikro-etkileşim kalitesinden geliyor.
 */

/* ⚠️ YILLIKTA %20 İNDİRİM (12 ay yerine 9,6 ay ödenir). Katalogda yıllık diye
   bir şey YOK; bu oran benim koyduğum varsayılan. Tek yerden değişir ve
   backend'e yıllık abonelik eklenirken oradaki fiyatla eşitlenmeli.
   ⚠️ ORAN NEDEN %20, "iki ay bedava" (×10) DEĞİL: ×10'da aylık karşılıklar
      6.250 / 8.333 / 12.500 çıkıyordu — ortadaki kırık rakam fiyat sayfasında
      ucuz duruyor. %20'de üçü de yuvarlak: 6.000 / 8.000 / 12.000.
      Oranı değiştirirsen üç fiyatın da 12'ye tam bölündüğünü kontrol et. */
const YIL_CARPAN = 9.6;

const TL = (n: number) => "₺" + n.toLocaleString("tr-TR");

/* ⚠️ "TÜM RAKİPLER" HER KADEMEDE — kullanıcı kararı ("3,5,10 rakip değil,
   tüm rakipler gözükmeli"). Bugün kodda `competitorsPerSite` 0/5/10 ile
   kapılı; backend taşınırken o kapı kaldırılmalı, yoksa sayfa veremediğimiz
   bir şey vaat eder. */
const PAKETLER = [
  {
    ad: "SEO",
    ayl: 7500,
    tag: "Genel SEO işi. Önce arama tarafını düzeltiyoruz.",
    ozet: ["Genel SEO çalışması", "6 AI motorunda ölçüm", "Tüm rakipler", "Haftalık otomatik tarama"],
    /* ⚠️ DEPLOY YOK — kullanıcı açıkça belirtti. Bu kademe insan işi;
       yapısal sinyal deploy'u (injector) GEO tarafı ve üst kademelerde. */
    deploy: false,
  },
  {
    ad: "GEO + SEO",
    ayl: 10000,
    tag: "SEO'nun üstüne yapısal sinyal: motorlar seni anlayıp alıntılasın.",
    ozet: [
      "SEO paketindeki her şey",
      "Yapısal sinyal deploy (schema · llms.txt)",
      "Before/after kanıt",
      "Tüm rakipler",
    ],
    deploy: true,
    populer: true,
  },
  {
    ad: "GEO + SEO üst",
    ayl: 15000,
    tag: "Daha geniş kapsam, daha sık ölçüm, öncelikli sıra.",
    ozet: [
      "GEO + SEO'daki her şey",
      "Daha geniş içerik kapsamı",
      "Günlük tarama",
      "Öncelikli destek",
    ],
    deploy: true,
  },
  {
    ad: "Ajans",
    ayl: null,
    tag: "Müşteri sayısına göre. Raporu kendi adınla sun.",
    ozet: [
      "Çok kiracılı panel",
      "Ekip & roller",
      "White-label rapor",
      "Müşteri sayısına göre kapsam",
    ],
    deploy: true,
  },
];

function Fiyat({ ayl, yillik }: { ayl: number | null; yillik: boolean }) {
  const reduce = useReducedMotion();
  if (ayl === null) {
    return (
      <span className="font-display text-[clamp(1.9rem,2.6vw,2.4rem)] leading-none font-bold tracking-tight">
        Teklif
      </span>
    );
  }
  const gosterilen = yillik ? Math.round((ayl * YIL_CARPAN) / 12) : ayl;
  return (
    /* ⚠️ Fiyat DEĞİŞİRKEN yerinde kalmalı: `mode="popLayout"` olmadan eski ve
       yeni rakam bir kare üst üste binip kartı zıplatıyor. */
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.span
        key={gosterilen}
        initial={reduce ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={reduce ? undefined : { opacity: 0, y: -10 }}
        transition={reduce ? { duration: 0 } : { duration: 0.24, ease: [0.22, 0.61, 0.36, 1] }}
        className="inline-block font-display text-[clamp(1.9rem,2.6vw,2.4rem)] leading-none font-bold tracking-tight tabular-nums"
      >
        {TL(gosterilen)}
      </motion.span>
    </AnimatePresence>
  );
}

export function Pricing() {
  const [yillik, setYillik] = useState(false);
  const lift = useHoverLift();
  const reduce = useReducedMotion();

  return (
    <section className="band bg-deep" id="fiyat">
      <div className="wrap">
        <Reveal>
          <SectionHead
            title="Basit, dürüst fiyatlandırma"
            lede="Önce ücretsiz ölç. Sonra kapsamına göre paket seç — her pakette tüm rakiplerini görürsün."
          />
        </Reveal>

        {/* ——— AYLIK / YILLIK ———
            ⚠️ Anahtar `layoutId` ile kayan bir hap: iki ayrı arka plan yerine
               TEK bir öğe taşınıyor, o yüzden geçiş kesintisiz. */}
        <Reveal className="mt-9 flex justify-center">
          <div
            role="group"
            aria-label="Faturalandırma dönemi"
            className="inline-flex rounded-full border border-line bg-panel p-1"
          >
            {[
              { et: "Aylık", v: false },
              { et: "Yıllık", v: true },
            ].map(({ et, v }) => (
              <button
                key={et}
                type="button"
                onClick={() => setYillik(v)}
                aria-pressed={yillik === v}
                className={`relative cursor-pointer rounded-full px-5 py-2 text-sm font-semibold transition-colors duration-200 ${
                  yillik === v ? "text-bg" : "text-t2 hover:text-t1"
                }`}
              >
                {yillik === v && (
                  <motion.span
                    layoutId="fiyat-donem"
                    transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 380, damping: 32 }}
                    className="absolute inset-0 -z-10 rounded-full bg-white"
                  />
                )}
                {et}
              </button>
            ))}
          </div>
        </Reveal>
        <Reveal className="mt-3 text-center">
          <p className="text-sm text-t3">
            Yıllıkta <span className="font-semibold text-t2">%20 indirim</span> · fiyatlar KDV hariç
          </p>
        </Reveal>

        {/* ——— ÖNCE ÖLÇ: ÜCRETSİZ ———
            ⚠️ Ücretsiz, ücretli kartların EŞİTİ olarak dizilmiyor; kullanıcı
               "ücretsiz olan sadece ölçmek için" dedi. Beşinci bir sütun
               yapmak hem gridi 4'ten 5'e çıkarıp daraltıyor hem de ücretsizi
               satın alınacak bir paket gibi gösteriyordu. Şerit doğru yer. */}
        <Reveal className="mt-10">
          <div className="flex flex-col items-start gap-4 rounded-[var(--radius-card)] border border-line bg-panel px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="lab">Önce ölç</p>
              <p className="mt-2 text-lead">
                <span className="font-semibold text-t1">Ücretsiz</span> — 6 AI motorunda tek
                taramayla skorunu ve tüm rakiplerini gör. Deploy yok.
              </p>
            </div>
            <Button href="/register" variant="secondary" size="md" className="shrink-0">
              Ücretsiz başla
            </Button>
          </div>
        </Reveal>

        {/* ——— DÖRT PAKET ——— */}
        <Reveal className="grid12 mt-8 items-stretch" stagger={0.08}>
          {PAKETLER.map((p) => (
            <RevealItem key={p.ad} className="col-span-full sm:col-span-3">
              <motion.div
                {...lift}
                className={`relative flex h-full flex-col rounded-[var(--radius-card)] bg-panel p-6 ${
                  p.populer ? "border-2 border-ac-fill" : "border border-line"
                }`}
              >
                {p.populer && (
                  <span className="absolute -top-3 left-6 rounded-full bg-ac-fill px-3 py-1 font-mono text-[0.7rem] font-bold tracking-[0.1em] text-white uppercase">
                    Popüler
                  </span>
                )}
                <h3 className="text-h4">{p.ad}</h3>

                <p className="mt-4 flex items-baseline gap-1.5">
                  <Fiyat ayl={p.ayl} yillik={yillik} />
                  {p.ayl !== null && <span className="text-sm text-t2">/ay</span>}
                </p>
                {/* ⚠️ Yıllıkta AYLIK KARŞILIĞI gösteriliyor, yıllık toplam değil:
                    kademeler arası karşılaştırma aynı birimde kalsın diye.
                    Toplam hemen altında, küçük punto — saklamıyoruz. */}
                <p className="mt-2 min-h-[1.25rem] text-xs text-t3">
                  {p.ayl === null
                    ? "Kapsama göre"
                    : yillik
                      ? `Yıllık ${TL(p.ayl * YIL_CARPAN)} tek seferde`
                      : "Aylık faturalandırılır"}
                </p>

                <p className="mt-4 min-h-[3.5rem] text-[0.95rem] leading-relaxed text-t2">{p.tag}</p>

                <Button href="#iletisim" variant={p.populer ? "primary" : "secondary"} size="lg" className="mt-5 w-full">
                  {p.ayl === null ? "Teklif al" : "Görüşme al"}
                </Button>

                <p className="lab mt-7">İçerir</p>
                <ul className="mt-4 flex flex-1 flex-col gap-3">
                  {p.ozet.map((f) => (
                    <li key={f} className="flex items-start gap-2.5">
                      <Check className="mt-1 size-4 shrink-0 text-ac" />
                      <span className="text-[0.95rem]">{f}</span>
                    </li>
                  ))}
                  {!p.deploy && (
                    /* ⚠️ NE OLMADIĞINI DA YAZ. SEO kademesinde deploy yok ve bunu
                       söylememek, ₺10.000'lik farkın neden var olduğunu
                       anlaşılmaz kılıyor. Dürüstlük burada satış aracı. */
                    <li className="flex items-start gap-2.5 text-t3">
                      <span className="mt-1 grid size-4 shrink-0 place-items-center" aria-hidden>
                        —
                      </span>
                      <span className="text-[0.95rem]">Yapısal sinyal deploy yok</span>
                    </li>
                  )}
                </ul>
              </motion.div>
            </RevealItem>
          ))}
        </Reveal>
      </div>
    </section>
  );
}
