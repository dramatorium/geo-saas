import Image from "next/image";
import { Button } from "@/components/ui/Button";

/* ESKİ FOOTER'IN GEOMETRİSİ — ölçüldü (public/index.html, 1440×900):
     kap        1200px, ortalanmış (sol 120)
     yarıçap    34px 34px 0 0   → sayfanın dibine yapışan yuvarlak kart
     iç dolgu   56px
     ızgara     4 kolon, gap 24
     h5         12px, letter-spacing 1,32px (0,11em)
   Kremde kartın zemini --inset (#f4f1ea) idi; gecede karşılığı `panel`.

   ⚠️ Eski footer'da kil manzara VARDI ama kartın kenarından ortadan kesiliyordu
   (sağdaki bitki ikiye bölünmüştü). Burada gece sürümü (footer-scene-night.webp)
   KAPSANMIŞ hâlde: kartın dibine oturuyor, üstten panel rengine eriyor.
   Kırpılan bir dekor değil, biten bir sahne. */

const COLS = [
  {
    head: "Ürün",
    links: [
      { t: "Nasıl çalışır", h: "#nasil" },
      { t: "Fiyatlandırma", h: "#fiyat" },
      { t: "SSS", h: "/sss.html" },
    ],
  },
  {
    head: "Hesap",
    links: [
      { t: "Giriş", h: "/login" },
      { t: "Ücretsiz başla", h: "/register" },
    ],
  },
  {
    head: "Şirket",
    links: [
      { t: "İletişim", h: "#iletisim" },
      { t: "KVKK Aydınlatma", h: "/kvkk.html" },
      { t: "Gizlilik", h: "/gizlilik.html" },
      { t: "Kullanım Şartları", h: "/sozlesme" },
    ],
  },
];

export function Footer() {
  return (
    <footer className="pt-24 md:pt-32">
      <div className="wrap">
        <div className="relative mx-auto max-w-[1200px] overflow-hidden rounded-t-[34px] border border-b-0 border-line-2 bg-panel">
          {/* Gece sahnesi — kartın dibinde, üstten panel rengine eriyor.
              object-top → gökyüzü (ay + yıldızlar). object-bottom denendi: yeşil
              tepeler %40 opaklıkta bulanık bir lekeye dönüştü. Ay ayrıca logo
              rozetiyle aynı öğe, anlam bağı da kuruyor. */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[45%] select-none"
          >
            <Image
              src="/img/footer-scene-night.webp"
              alt=""
              width={2560}
              height={1464}
              sizes="1200px"
              className="size-full object-cover object-top opacity-35"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-panel via-panel/60 to-transparent" />
          </div>

          <div className="relative p-8 sm:p-12 lg:p-14">
            <div className="grid12">
              {COLS.map((c) => (
                <div key={c.head} className="col-span-1 sm:col-span-3 lg:col-span-3">
                  <h2 className="lab">{c.head}</h2>
                  <ul className="mt-4 flex flex-col gap-1">
                    {c.links.map((l) => (
                      <li key={l.t}>
                        <a
                          href={l.h}
                          className="inline-flex min-h-11 items-center text-t2 transition-colors duration-200 hover:text-t1"
                        >
                          {l.t}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}

              <div className="col-span-full sm:col-span-3 lg:col-span-3">
                <h2 className="lab">Başla</h2>
                <div className="mt-4 flex flex-col items-start gap-3">
                  <Button href="#iletisim" variant="primary" className="w-full sm:w-auto">
                    Görüşme al
                  </Button>
                  <Button href="/login" variant="secondary" className="w-full sm:w-auto">
                    Giriş yap
                  </Button>
                </div>
              </div>
            </div>

            <div className="mt-16 flex flex-col items-center justify-between gap-6 border-t border-line pt-8 sm:flex-row">
              <span className="flex items-center gap-2">
                <Image
                  src="/img/logo-okami-mark-moon.svg"
                  alt=""
                  width={134}
                  height={134}
                  className="size-[26px]"
                />
                <span className="font-head text-sm font-semibold tracking-[-0.025em] text-t1">
                  Okami
                </span>
              </span>

              <p className="text-center text-sm text-t2">
                <span className="font-semibold text-t1">Türkiye&rsquo;de doğdu</span>
                <span className="mx-2 text-t3" aria-hidden>
                  ·
                </span>
                © {new Date().getFullYear()} Okami
              </p>

              <ul className="flex items-center gap-2">
                <li>
                  <a
                    href="https://x.com/okamigeo"
                    aria-label="Okami — X"
                    className="grid size-11 place-items-center rounded-xl border border-line text-t2 transition-colors duration-200 hover:bg-raise hover:text-t1"
                  >
                    <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden>
                      <path d="M18.24 2.25h3.31l-7.23 8.26 8.5 11.24h-6.66l-5.22-6.82-5.96 6.82H1.66l7.73-8.84L1.25 2.25h6.83l4.71 6.23 5.45-6.23Zm-1.16 17.52h1.83L7.01 4.13H5.05l12.03 15.64Z" />
                    </svg>
                  </a>
                </li>
                <li>
                  <a
                    href="mailto:info@okamihub.com"
                    aria-label="Okami — e-posta"
                    className="grid size-11 place-items-center rounded-xl border border-line text-t2 transition-colors duration-200 hover:bg-raise hover:text-t1"
                  >
                    <svg
                      viewBox="0 0 24 24"
                      width="18"
                      height="18"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden
                    >
                      <rect x="2" y="4" width="20" height="16" rx="2" />
                      <path d="m2 7 10 6 10-6" />
                    </svg>
                  </a>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
