"use client";

import { useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { SectionHead, Reveal, RevealItem } from "@/components/ui/Reveal";
import { Button } from "@/components/ui/Button";
import { Check, ChevronDown } from "@/components/ui/Icons";
import { useHoverLift } from "@/lib/motion";

/**
 * FİYATLANDIRMA — beş eşit kart + aylık/yıllık anahtarı.
 *
 * ⚠️ DÜZEN NOTION REFERANSINDAN, kullanıcı o ekran görüntüsünü verdi
 *    ("layoutu sevmedim, layout şunun gibi olsun"). Alınan altı şey:
 *      1 Ücretsiz AYRI ŞERİT DEĞİL, diğerleriyle EŞİT kart.
 *      2 Kartın tepesinde ikon (burada kil kütle merdiveni).
 *      3 "X'teki her şey +" listenin İÇİNDE madde değil, ÜSTÜNDE kalın başlık.
 *      4 Tik yerine sade nokta — tik, her satırı eşit ağırlıkta gösterip
 *        kademeler arasındaki farkı okunmaz kılıyordu.
 *      5 Popüler rozeti kartın üstünde yüzmüyor, ADIN YANINDA.
 *      6 Popüler kartın butonu DOLU, diğerleri çerçeveli.
 *    ⚠️ "İÇERİR" etiketi KALDIRILDI: işini artık "X'teki her şey +" başlığı
 *       yapıyor, ikisi birlikte gereksiz tekrar.
 *
 * ⚠️⚠️ RAKAMLAR `config/plans.js` İLE EŞLEŞMİYOR VE BU BİLİNÇLİ ARA DURUM.
 *    Katalogda hâlâ eski iki paket var (`plan-pro` ₺2.990 · `plan-agency`
 *    ₺9.990); yeni merdiven backend'e ayrı bir turda taşınacak: Prisma
 *    `enum Plan` migration + `PLAN_LIMITS` + checkout paket kimlikleri.
 *    ⚠️ BU YÜZDEN ÜCRETLİ KADEMELERİN CTA'SI `/register` DEĞİL `#iletisim`.
 *       Self-servis checkout'a bağlarsak müşteri ₺7.500 görüp katalogdaki
 *       ₺2.990'ı öder ya da eşleşen paket olmadığı için hiç ödeyemez.
 *    ⚠️ `test/landing-pricing.test.js` bu dosyayı DENETLEMİYOR — o test eski
 *       `public/index.html`i okuyor. Buradaki drift'i yakalayan bekçi YOK.
 *    Tarihçe: 07-26'da landing ₺4.999 ilan ederken katalog ₺2.990'dı ve
 *    "500 tarama/ay" yazarken gerçek limit 30'du (16 kat). Aynı tuzak.
 *
 * ⚠️ BÖLÜM SABİTLENMİYOR (sticky/pin YOK), bilerek. Fiyat bir KARAR yüzeyi;
 *    kullanıcı ileri geri bakıp karşılaştırır, pin bunu kaydırma sırasına
 *    hapseder. Hareket burada gösteri değil okuma sırası kuruyor.
 */

/* ⚠️ YILLIKTA %20 İNDİRİM (12 ay yerine 9,6 ay ödenir). Katalogda yıllık diye
   bir şey YOK; bu oran benim koyduğum varsayılan, tek yerden değişir.
   ⚠️ ORAN NEDEN %20, "iki ay bedava" (×10) DEĞİL: ×10'da aylık karşılıklar
      6.250 / 8.333 / 12.500 çıkıyordu — ortadaki kırık rakam ucuz duruyor.
      %20'de üçü de yuvarlak: 6.000 / 8.000 / 12.000. */
const YIL_CARPAN = 9.6;

const TL = (n: number) => "₺" + n.toLocaleString("tr-TR");

/* ⚠️ "TÜM RAKİPLER" HER KADEMEDE — kullanıcı kararı. Bugün kodda
   `competitorsPerSite` 0/5/10 ile kapılı; backend taşınırken o kapı
   kaldırılmalı, yoksa sayfa veremediğimiz bir şey vaat eder. */
const PAKETLER = [
  {
    ad: "Ücretsiz",
    ayl: 0,
    ikon: "/img/plan-1.webp",
    /* ⚠️ Ücretsizin CTA'sı `/register` — o akış GERÇEKTEN çalışıyor (FREE
       planı katalogda var). Ücretli kademelerinki çalışmıyor, onlar görüşmeye
       gidiyor; gerekçe dosya başında. */
    cta: { et: "Ücretsiz başla", href: "/register" },
    devam: null,
    ozet: ["6 AI motorunda ölçüm", "Görünürlük skoru", "Tüm rakipler", "Tek seferlik tarama"],
    yok: "Yapısal sinyal deploy yok",
  },
  {
    ad: "SEO",
    ayl: 7500,
    ikon: "/img/plan-2.webp",
    cta: { et: "Görüşme al", href: "#iletisim" },
    devam: "Ücretsiz'deki her şey",
    ozet: ["Genel SEO çalışması", "Haftalık otomatik tarama", "Tüm rakipler"],
    /* ⚠️ DEPLOY YOK — kullanıcı açıkça belirtti. Bu kademe insan işi; yapısal
       sinyal deploy'u (injector) GEO tarafı ve üst kademelerde.
       ⚠️ NE OLMADIĞINI DA YAZ: yazmazsak ₺2.500'luk farkın nedeni anlaşılmıyor. */
    yok: "Yapısal sinyal deploy yok",
  },
  {
    ad: "GEO + SEO",
    ayl: 10000,
    ikon: "/img/plan-3.webp",
    cta: { et: "Görüşme al", href: "#iletisim" },
    devam: "SEO'daki her şey",
    populer: true,
    ozet: [
      "Yapısal sinyal deploy (schema · llms.txt)",
      "Before/after kanıt",
      "AI motorlarında alıntılanma",
    ],
    yok: null,
  },
  {
    ad: "GEO + SEO üst",
    ayl: 15000,
    ikon: "/img/plan-4.webp",
    cta: { et: "Görüşme al", href: "#iletisim" },
    devam: "GEO + SEO'daki her şey",
    ozet: ["Daha geniş içerik kapsamı", "Günlük tarama", "Öncelikli destek"],
    yok: null,
  },
  {
    ad: "Ajans",
    ayl: null,
    ikon: "/img/plan-5.webp",
    cta: { et: "Teklif al", href: "#iletisim" },
    devam: "GEO + SEO üst'teki her şey",
    ozet: ["Çok kiracılı panel", "Ekip & roller", "White-label rapor", "Müşteri sayısına göre kapsam"],
    yok: null,
  },
];

/* ——— DETAYLI KARŞILAŞTIRMA ———
   ⚠️ SATIRLAR KARTLARLA BİREBİR OLMAK ZORUNDA. Otomatik türetmeyi denedim ve
      BIRAKTIM: kartlar "X'deki her şey +" ile kümülatif, yani bir özelliği
      göründüğü kademeden itibaren ✓ saymak mantıklı görünüyor — ama tarama
      SIKLIĞI eklenen değil DEĞİŞEN bir eksen (tek seferlik → haftalık →
      günlük). Kümülatif türetince ücretsizin "tek seferlik"i üst kademelerde
      de ✓ çıkıyordu. O yüzden matris elle yazılı; kart listesini
      değiştirirsen buraya da bak.
   ⚠️ KOTA SATIRI (site sayısı, tarama adedi) BİLEREK YOK: o rakamlar
      kullanıcıdan gelmedi ve uydurmak 07-26 hatasını tekrarlamak olurdu
      (dosya başındaki nota bak). Kotalar netleşince buraya satır eklenir. */
const SUTUNLAR = ["Ücretsiz", "SEO", "GEO + SEO", "GEO + SEO üst", "Ajans"];
type Hucre = boolean | string;
const MATRIS: { ad: string; d: Hucre[] }[] = [
  { ad: "6 AI motorunda ölçüm", d: [true, true, true, true, true] },
  { ad: "Görünürlük skoru", d: [true, true, true, true, true] },
  { ad: "Tüm rakipler", d: [true, true, true, true, true] },
  {
    ad: "Tarama sıklığı",
    d: ["Tek seferlik", "Haftalık", "Haftalık", "Günlük", "Kapsama göre"],
  },
  { ad: "Genel SEO çalışması", d: [false, true, true, true, true] },
  { ad: "Yapısal sinyal deploy (schema · llms.txt)", d: [false, false, true, true, true] },
  { ad: "Before/after kanıt", d: [false, false, true, true, true] },
  { ad: "AI motorlarında alıntılanma", d: [false, false, true, true, true] },
  { ad: "Daha geniş içerik kapsamı", d: [false, false, false, true, true] },
  { ad: "Öncelikli destek", d: [false, false, false, true, true] },
  { ad: "Çok kiracılı panel", d: [false, false, false, false, true] },
  { ad: "Ekip & roller", d: [false, false, false, false, true] },
  { ad: "White-label rapor", d: [false, false, false, false, true] },
];

function Fiyat({ ayl, yillik }: { ayl: number | null; yillik: boolean }) {
  const reduce = useReducedMotion();
  const buyuk =
    "font-display text-[clamp(1.6rem,2.1vw,2rem)] leading-none font-bold tracking-tight";

  if (ayl === null) return <span className={buyuk}>Teklif</span>;
  if (ayl === 0) return <span className={buyuk}>₺0</span>;

  const gosterilen = yillik ? Math.round((ayl * YIL_CARPAN) / 12) : ayl;
  return (
    /* ⚠️ `mode="popLayout"` olmadan eski ve yeni rakam bir kare üst üste binip
       kartı zıplatıyor. */
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.span
        key={gosterilen}
        initial={reduce ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={reduce ? undefined : { opacity: 0, y: -10 }}
        transition={reduce ? { duration: 0 } : { duration: 0.24, ease: [0.22, 0.61, 0.36, 1] }}
        className={`inline-block tabular-nums ${buyuk}`}
      >
        {TL(gosterilen)}
      </motion.span>
    </AnimatePresence>
  );
}

export function Pricing() {
  const [yillik, setYillik] = useState(false);
  const [acik, setAcik] = useState(false);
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
            ⚠️⚠️ KAYAN HAPA `-z-10` VERME. Öyle yazılmıştı ve ANAHTAR GÖRÜNMEZ
               OLMUŞTU: negatif z ile beyaz hap, kabın KENDİ arka planının
               (bg-panel, rgb(35,35,39)) ARKASINA düşüyor; seçili etiket de
               beyaz hap için `text-bg` (koyu) olduğundan koyu zemin üstünde
               koyu kalıyordu. Ölçüm: hap zemini beyaz, z-index −10, seçili
               metin rgb(27,27,30) — yani ikisi de vardı, ikisi de
               görünmüyordu. Kullanıcı "olmadı bu güzel değil" dedi.
               Doğrusu: hap normal akışta (z yok), ETİKET `relative z-10` ile
               onun üstüne alınıyor. Mutlak konumlu hap aksi hâlde metni örter.
            ⚠️ İndirim oranı seçeneğin İÇİNDE (referanstaki "save 20%" gibi):
               ayrı satıra yazılınca kimse okumuyor.
            ⚠️ İki durumda İKİ FARKLI vurgu rengi: beyaz hap üstünde #b8481f
               (beyazda 4,9:1), koyu zeminde --color-ac. Tek renk kullanırsan
               durumlardan birinde AA'nın altına düşüyor. */}
        <Reveal className="mt-9 flex justify-center">
          <div
            role="group"
            aria-label="Faturalandırma dönemi"
            className="inline-flex rounded-full border border-line bg-panel p-1"
          >
            {[
              { et: "Aylık öde", v: false, ek: null },
              { et: "Yıllık öde", v: true, ek: "%20 indirim" },
            ].map(({ et, v, ek }) => {
              const secili = yillik === v;
              return (
                <button
                  key={et}
                  type="button"
                  onClick={() => setYillik(v)}
                  aria-pressed={secili}
                  className={`relative cursor-pointer rounded-full px-5 py-2.5 text-sm font-semibold transition-colors duration-200 ${
                    secili ? "text-bg" : "text-t2 hover:text-t1"
                  }`}
                >
                  {secili && (
                    <motion.span
                      layoutId="fiyat-donem"
                      transition={
                        reduce ? { duration: 0 } : { type: "spring", stiffness: 380, damping: 32 }
                      }
                      className="absolute inset-0 rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,.35)]"
                    />
                  )}
                  <span className="relative z-10">
                    {et}
                    {ek && (
                      <span className={secili ? "ml-1.5 text-[#b8481f]" : "ml-1.5 text-ac"}>
                        {ek}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </Reveal>
        <Reveal className="mt-3 text-center">
          <p className="text-sm text-t3">Fiyatlar KDV hariç</p>
        </Reveal>

        {/* ——— BEŞ EŞİT KART ———
            ⚠️ 5 sütun yalnız xl'de; altında 2'ye, mobilde 1'e düşüyor.
               1512px'te sütun ~240px — referanstaki Notion kartlarıyla aynı
               bant. Daha dar bir kırılımda 5'te ısrar edersen fiyat taşıyor. */}
        <Reveal
          className="mt-10 grid grid-cols-1 items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-5"
          stagger={0.07}
        >
          {PAKETLER.map((p) => (
            <RevealItem key={p.ad}>
              <motion.div
                {...lift}
                className={`flex h-full flex-col rounded-[var(--radius-card)] bg-panel p-5 ${
                  p.populer ? "border-2 border-ac-fill" : "border border-line"
                }`}
              >
                {/* ikon — kil kütle merdiveni: kademe büyüdükçe kütle artıyor */}
                <Image
                  src={p.ikon}
                  alt=""
                  aria-hidden
                  width={512}
                  height={512}
                  className="size-14 shrink-0 object-contain"
                  sizes="56px"
                />

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <h3 className="text-h4">{p.ad}</h3>
                  {p.populer && (
                    <span className="rounded-full bg-ac-fill px-2 py-0.5 font-mono text-[0.62rem] font-bold tracking-[0.08em] text-white uppercase">
                      Popüler
                    </span>
                  )}
                </div>

                <p className="mt-3 flex items-baseline gap-1">
                  <Fiyat ayl={p.ayl} yillik={yillik} />
                  {p.ayl !== null && p.ayl > 0 && <span className="text-xs text-t2">/ay</span>}
                </p>
                <p className="mt-1.5 min-h-[1.1rem] text-xs text-t3">
                  {p.ayl === null
                    ? "Kapsama göre"
                    : p.ayl === 0
                      ? "Kredi kartı gerekmez"
                      : yillik
                        ? `Yıllık ${TL(p.ayl * YIL_CARPAN)}`
                        : "Aylık faturalandırılır"}
                </p>

                {/* ⚠️ POPÜLER BUTON YEREL OLARAK GEÇERSİZ KILINIYOR, `variant` ile
                    DEĞİL. Button.tsx'te `primary` ile `secondary` BİREBİR AYNI
                    stili taşıyor (ikisi de beyaz gradyan) — yani variant
                    vermek hiçbir şey değiştirmiyordu ve popüler kart
                    diğerlerinden ayrışmıyordu. Paylaşılan bileşeni
                    değiştirmek sayfadaki her butonu etkilerdi; burada yalnız
                    bu buton terrakotaya boyanıyor (rozet ve kart çerçevesiyle
                    aynı renk).
                    ⚠️ `!` ŞART. Önce önemsiz yazıldı ve BUTON BOMBOŞ ÇIKTI:
                       `bg-white` ile `bg-ac-fill` aynı türde yardımcı, kazananı
                       sınıf dizisindeki sıra değil üretilen CSS'teki sıra
                       belirliyor — beyaz zemin kaldı, üstüne beyaz metin
                       geldi, yazı görünmez oldu. `!bg-none` da şart, yoksa
                       variant'ın gradyanı düz rengin üstünü örtüyor. */}
                <Button
                  href={p.cta.href}
                  size="md"
                  className={
                    p.populer
                      ? "mt-5 w-full !bg-ac-fill !bg-none !text-white !shadow-none hover:!bg-ac"
                      : "mt-5 w-full"
                  }
                >
                  {p.cta.et}
                </Button>

                {/* ⚠️ Bu satır referansın kilit parçası: kademeler ARASINDAKİ
                    farkı okutuyor. Olmadan her kart sıfırdan bir liste gibi
                    okunuyor ve müşteri neyin eklendiğini çıkaramıyor. */}
                {/* ⚠️ EK ŞABLONLA ÜRETİLMİYOR, pakete yazılı. `${ad}'daki` diye
                    üretilince Türkçe ünlü/ünsüz uyumu bozuluyordu:
                    "Ücretsiz'daki" (doğrusu 'deki) ve "üst'daki" (doğrusu
                    'teki). Yeni paket eklerken eki elle doğru yaz. */}
                <p className="mt-6 text-[0.9rem] font-semibold text-t1">
                  {p.devam ? `${p.devam} +` : "Şunları içerir"}
                </p>
                <ul className="mt-3 flex flex-1 flex-col gap-2">
                  {p.ozet.map((f) => (
                    <li
                      key={f}
                      className="flex items-start gap-2 text-[0.9rem] leading-relaxed text-t2"
                    >
                      <span className="mt-[0.55em] size-1 shrink-0 rounded-full bg-t3" aria-hidden />
                      <span>{f}</span>
                    </li>
                  ))}
                  {p.yok && (
                    <li className="flex items-start gap-2 text-[0.9rem] leading-relaxed text-t3">
                      <span
                        className="mt-[0.55em] size-1 shrink-0 rounded-full bg-t3/50"
                        aria-hidden
                      />
                      <span>{p.yok}</span>
                    </li>
                  )}
                </ul>
              </motion.div>
            </RevealItem>
          ))}
        </Reveal>

        {/* ——— DETAYLI KARŞILAŞTIRMA ———
            ⚠️ Varsayılan KAPALI: beş kart zaten kararı verdiriyor, 13 satırlık
               tablo açıkken bölüm iki katına çıkıyor ve kartların üstündeki
               odağı dağıtıyor. İsteyen açıyor.
            ⚠️ Yükseklik animasyonu `height: auto` ile yazılamaz (tarayıcı
               interpolate etmiyor); Motion'ın `height: "auto"` desteği için
               `overflow-hidden` ŞART, yoksa açılırken içerik dışarı taşıyor. */}
        <div className="mt-10 flex justify-center">
          <button
            type="button"
            onClick={() => setAcik((v) => !v)}
            aria-expanded={acik}
            aria-controls="fiyat-karsilastirma"
            className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-line bg-panel px-5 py-2.5 text-sm font-semibold text-t1 transition-colors duration-200 hover:bg-raise"
          >
            Detaylı karşılaştırma
            <motion.span
              animate={{ rotate: acik ? 180 : 0 }}
              transition={reduce ? { duration: 0 } : { duration: 0.2 }}
              className="grid"
              aria-hidden
            >
              <ChevronDown className="size-4" />
            </motion.span>
          </button>
        </div>

        <AnimatePresence initial={false}>
          {acik && (
            <motion.div
              id="fiyat-karsilastirma"
              initial={reduce ? false : { height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={reduce ? undefined : { height: 0, opacity: 0 }}
              transition={reduce ? { duration: 0 } : { duration: 0.32, ease: [0.22, 0.61, 0.36, 1] }}
              className="overflow-hidden"
            >
              {/* ⚠️ 6 sütunlu tablo mobilde sığmaz; `scroll-x` ile yatay
                  kaydırılıyor. Sayfanın geri kalanında yatay taşma OLMAMALI,
                  taşma bu kabın İÇİNDE kalıyor. */}
              <div className="scroll-x mt-6">
                <table className="w-full min-w-[46rem] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-line">
                      <th scope="col" className="py-3 pr-4 font-semibold text-t2">
                        Özellik
                      </th>
                      {SUTUNLAR.map((c) => (
                        <th
                          key={c}
                          scope="col"
                          className="px-3 py-3 text-center font-semibold whitespace-nowrap text-t1"
                        >
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {MATRIS.map((r) => (
                      <tr key={r.ad} className="border-b border-line/60">
                        <th scope="row" className="py-3 pr-4 font-normal text-t2">
                          {r.ad}
                        </th>
                        {r.d.map((v, i) => (
                          <td key={SUTUNLAR[i]} className="px-3 py-3 text-center">
                            {typeof v === "string" ? (
                              <span className="text-t2">{v}</span>
                            ) : v ? (
                              <Check className="mx-auto size-4 text-ac" aria-label="var" />
                            ) : (
                              <span className="text-t3" aria-label="yok">
                                —
                              </span>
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
