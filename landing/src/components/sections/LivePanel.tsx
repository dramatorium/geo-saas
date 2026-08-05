"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import Image from "next/image";
import {
  animate,
  motion,
  useInView,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "motion/react";

/**
 * CANLI PANEL — ekran görüntüsünün yerine gerçek DOM.
 *
 * Neden: kullanıcı "sayılar falan çizgiler çıksın yukarı, canlı gözüksün" dedi.
 * Statik .webp'nin içi oynatılamaz; bu blok panelin üst yarısını DOM olarak
 * yeniden kuruyor, böylece sayaçlar sayabiliyor ve çizgiler çizilebiliyor.
 *
 * ⚠️ RAKAMLAR UYDURMA DEĞİL: prototype-panel-demo.html'in Genel Bakış
 *    ekranındaki değerlerin aynısı (24 · 7 · −12 · %38 · sektör %45 ·
 *    geçen dönem %28). Sparkline noktaları da panelin kendi <polyline>'ından.
 *
 *    TEK İSTİSNA — GÖRÜNÜRLÜK SKORU: prototipte %32, burada %38.
 *    Kullanıcının kararı ("sayı 32 değil 38 olmalı"): iki büyük yüzde yan yana
 *    duruyor ve farklı olmaları hata gibi okunuyordu. Skor artık aktivite
 *    oranıyla aynı. Bunun ZORUNLU sonucu: delta rozeti de yeniden hesaplandı,
 *    38 − 28 = 10, yani "▲ 4,2" -> "▲ 10". Rozet elle yazılan bir süs değil,
 *    "bu dönem" ile "geçen dönem" farkı; 4,2 bırakılsaydı kart yalan söylerdi.
 *    Prototip HENÜZ %32'de — orayı da taşımak ayrı bir karar.
 * ⚠️ SAYI YAZIMI TÜRKÇE, İSTİSNASIZ: yüzde işareti sayıdan ÖNCE (%38),
 *    ondalık ayracı VİRGÜL (4,2 · %3,45). Panelde bir ara "32%" ve "3.45%"
 *    vardı; ikisi de yanlarındaki "%32"/"%38" ile aynı satırda çelişiyordu.
 *    Nokta bu projede binlik ayracı (₺2.990) — ondalıkta kullanılamaz.
 *    Aynı düzeltme prototype-panel-demo.html'e de uygulandı, ikisi eşleşiyor.
 * ⚠️ REDUCE-MOTION — İKİ AYRI SINIF, KARIŞTIRMA:
 *    · Açılıştaki sayma, çizgi çizimi ve halka OTONOM (zamana bağlı) —
 *      reduce'ta çalışmaz, her şey doğrudan son değerinde render edilir.
 *    · Aktivite grafiğindeki gezinme KULLANICININ EYLEMİ — reduce'ta da
 *      çalışır, yalnız aradaki geçiş süresi 0'a iner. Sonucu gizlemek
 *      erişilebilirlik değil, işlev kaybı olurdu. (Ölçüldü: reduce'ta
 *      imleç Nis'e gelince %45 ▲19 puan görünüyor.)
 * ⚠️ Ekran okuyucu: açılış sayacı yalnız görsel, sayılar son metin hâlinde.
 *    Aktivite serisinin tamamı ayrıca sr-only <ul> olarak veriliyor —
 *    ekran okuyucu kullanıcısı gezinmeye MECBUR kalmadan bütün veriyi alıyor.
 */

const EASE = [0.19, 1, 0.22, 1] as const;

/* ——— sayaç ——— */
function Counter({
  to,
  play,
  prefix = "",
  suffix = "",
  duration = 1.1,
}: {
  to: number;
  play: boolean;
  prefix?: string;
  suffix?: string;
  duration?: number;
}) {
  const reduce = useReducedMotion();
  const mv = useMotionValue(reduce ? to : 0);
  const [shown, setShown] = useState(reduce ? to : 0);

  useEffect(() => {
    /* ⚠️ reduce'ta ERKEN DÖNME — `to` değişebilir bir değer. Eskiden burada
       doğrudan return vardı; sayaç grafiğe bağlanınca reduce-motion'daki
       kullanıcı için sayı 38'de DONUYORDU, imleç gezdirse de değişmiyordu.
       Gezinme otonom animasyon değil, kullanıcının kendi eylemi: reduce'ta
       da sonuç görünmeli — sadece aradaki sayma atlanıyor. */
    if (reduce) {
      mv.set(to);
      setShown(to);
      return;
    }
    if (!play) return;
    const controls = animate(mv, to, { duration, ease: EASE });
    const unsub = mv.on("change", (v) => setShown(Math.round(v)));
    return () => {
      controls.stop();
      unsub();
    };
  }, [play, to, duration, mv, reduce]);

  return (
    <span>
      {prefix}
      {String(shown).replace("-", "\u2212")}
      {suffix}
    </span>
  );
}

/* ——— çizilen sparkline ——— */
function Spark({ points, play, tone }: { points: string; play: boolean; tone: "pos" | "neg" }) {
  const reduce = useReducedMotion();
  return (
    <svg viewBox="0 0 96 30" fill="none" className="h-[26px] w-24 overflow-visible">
      <motion.polyline
        points={points}
        stroke={tone === "pos" ? "var(--color-pos)" : "var(--color-neg)"}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={reduce ? { pathLength: 1 } : { pathLength: 0 }}
        animate={{ pathLength: play || reduce ? 1 : 0 }}
        transition={{ duration: 0.9, ease: EASE }}
      />
    </svg>
  );
}

const KPI = [
  {
    label: "Taranan prompt",
    to: 24,
    delta: "6",
    up: true,
    points: "0,22 14,20 28,18 42,15 56,13 70,10 82,9 96,6",
  },
  {
    label: "Aylık atıf",
    to: 7,
    delta: "2",
    up: true,
    points: "0,24 14,22 28,21 42,17 56,15 70,12 82,11 96,8",
  },
  {
    label: "Rakip açığı",
    to: -12,
    delta: "3",
    up: false,
    points: "0,8 14,11 28,10 42,14 56,16 70,19 82,18 96,22",
  },
];

const ACTIONS = [
  { t: "FAQPage schema ekle (hizmet sayfaları)", etki: "yüksek", efor: "düşük" },
  { t: '"laminat parke" promptuna içerik üret', etki: "yüksek", efor: "orta" },
  { t: "llms.txt'e hizmet kapsamı satırı ekle", etki: "orta", efor: "düşük" },
];

/* ——— AI Görünürlük Aktivitesi: gezilebilir seri ———
   Eğri önce elle yazılmış tek bir bezier `d` idi — güzel duruyordu ama ARKASINDA
   VERİ YOKTU, o yüzden üstüne gelince gösterilecek bir sayı da yoktu. Seri
   buraya taşındı; çizgi de alan da bu diziden üretiliyor (aşağıdaki egri()).

   ⚠️ Silüet bilerek eski elle çizilmiş eğriyle aynı: düşük başlangıç → Nis'te
      tepe → May/Haz'da çukur → Tem'de toparlanma → Eyl'de %38. Eksendeki
      Oca/Mar/May/Tem/Eyl etiketleri 0/2/4/6/8 indekslerine birebir oturuyor
      (justify-between ile %0/25/50/75/100 → x 0/80/160/240/320).
   ⚠️ SON NOKTA 38 OLMAK ZORUNDA: başlıktaki %38 prototype-panel-demo.html'den
      gelen gerçek değer ve imleç çekilince geri dönülen varsayılan o.
      Seriyi değiştirirken son elemanı bozma.
   ⚠️ Aylık seri temsilîdir — eski dekoratif eğri de öyleydi. Gerçek olan tek
      şey başlıktaki %38 ve ▲%3,45; imleç çekildiğinde ekran onlara döner. */
const AKTIVITE = [
  { ay: "Oca", v: 18 },
  { ay: "Şub", v: 22 },
  { ay: "Mar", v: 26 },
  { ay: "Nis", v: 45 },
  { ay: "May", v: 30 },
  { ay: "Haz", v: 27 },
  { ay: "Tem", v: 35 },
  { ay: "Ağu", v: 32 },
  { ay: "Eyl", v: 38 },
];
const SON = AKTIVITE.length - 1;

/* viewBox 0 0 320 90; değer aralığı [15,48] → y [82,8] */
const gx = (i: number) => (i / SON) * 320;
const gy = (v: number) => 82 - ((v - 15) / 33) * 74;

/* Catmull-Rom → kübik bezier. Eski eğrinin yumuşaklığını korur; köşeli
   polyline "grafik" değil "tablo" gibi okunuyordu. */
function egri(pts: { x: number; y: number }[]) {
  let d = `M${pts[0].x},${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2.x},${p2.y.toFixed(1)}`;
  }
  return d;
}

const NOKTALAR = AKTIVITE.map((a, i) => ({ x: gx(i), y: gy(a.v) }));
const CIZGI = egri(NOKTALAR);
const ALAN = `${CIZGI} L320,90 L0,90 Z`;

export function LivePanel() {
  const ref = useRef<HTMLDivElement>(null);
  const play = useInView(ref, { once: true, amount: 0.25 });
  const reduce = useReducedMotion();

  /* Skor halkası: 38/100 → çevrenin %38'i.
     ⚠️ BU DEĞER ÜÇ YERDE AYNI OLMAK ZORUNDA: halkanın dolgusu (burası),
        ortadaki sayı ve "Bu dönem" satırı. Biri unutulursa kart kendi kendini
        yalanlar. Delta rozeti de bu değerden türer: 38 − 28 = 10. */
  const ring = useMotionValue(reduce ? 0.38 : 0);
  const dash = useTransform(ring, (v) => `${v} 1`);
  useEffect(() => {
    if (reduce || !play) return;
    const c = animate(ring, 0.38, { duration: 1.2, ease: EASE });
    return () => c.stop();
  }, [play, ring, reduce]);

  /* ——— grafik gezinmesi ———
     secili === null → varsayılan: %38 + ▲%3,45 (prototipten gelen gerçek
     değerler) ve nokta son ayda. Seçim varken o ayın değeri ve bir önceki aya
     göre puan farkı gösteriliyor.
     ⚠️ Bu ETKİLEŞİM, otonom animasyon değil — reduce-motion'da da ÇALIŞIR;
        reduce yalnız noktanın kayma süresini 0'a indiriyor. */
  const grafikRef = useRef<HTMLDivElement>(null);
  const [secili, setSecili] = useState<number | null>(null);
  /* Sayaç ilk açılışta 1,1sn'de sayıyor; gezinme başladıktan sonra her adım
     0,22sn. ⚠️ Sayaç KOŞULLU RENDER EDİLMEMELİ — bir ara denendi ve imleç her
     çekildiğinde bileşen yeniden monte olup 0'dan saymaya başlıyordu. Hep
     monte kalıyor, yalnız `to` değişiyor; böylece mevcut değerden yenisine
     geçiyor. */
  const [gezildi, setGezildi] = useState(false);
  const sec = (i: number | null) => {
    setSecili(i);
    if (i !== null) setGezildi(true);
  };

  const indeksBul = (clientX: number) => {
    const r = grafikRef.current?.getBoundingClientRect();
    if (!r || r.width === 0) return null;
    const oran = (clientX - r.left) / r.width;
    return Math.min(SON, Math.max(0, Math.round(oran * SON)));
  };

  const tusaBas = (e: KeyboardEvent) => {
    const t = e.key;
    if (t !== "ArrowRight" && t !== "ArrowLeft" && t !== "Home" && t !== "End" && t !== "Escape")
      return;
    e.preventDefault();
    if (t === "Escape") return sec(null);
    if (t === "Home") return sec(0);
    if (t === "End") return sec(SON);
    sec(Math.min(SON, Math.max(0, (secili ?? SON) + (t === "ArrowRight" ? 1 : -1))));
  };

  const fark: { metin: string; ton: "pos" | "neg" | "notr" } = (() => {
    /* ⚠️ "%3,45" — "3.45%" DEĞİL. Rozet, başlıktaki %38'in TAM YANINDA duruyor;
       biri "%38" biri "3.45%" olunca aynı satırda iki ayrı yazım oluyordu.
       Nokta da bilerek virgül: sayfada ₺2.990 var, orada nokta BİNLİK ayracı —
       aynı sayfada nokta hem binlik hem ondalık olamaz. Aynı düzeltme
       public/prototype-panel-demo.html'e de uygulandı, ikisi eşleşiyor. */
    if (secili === null) return { metin: "▲ %3,45", ton: "pos" };
    if (secili === 0) return { metin: "serinin başı", ton: "notr" };
    const d = AKTIVITE[secili].v - AKTIVITE[secili - 1].v;
    return { metin: `${d >= 0 ? "▲" : "▼"} ${Math.abs(d)} puan`, ton: d >= 0 ? "pos" : "neg" };
  })();
  const farkCls =
    fark.ton === "pos"
      ? "bg-pos/15 text-pos"
      : fark.ton === "neg"
        ? "bg-neg/15 text-neg"
        : "bg-white/[0.08] text-white/60";

  const rise = (i: number) =>
    reduce
      ? {}
      : {
          initial: { opacity: 0, y: 14 },
          animate: play ? { opacity: 1, y: 0 } : { opacity: 0, y: 14 },
          transition: { duration: 0.5, ease: EASE, delay: 0.06 * i },
        };

  return (
    <div ref={ref} className="overflow-hidden rounded-[var(--radius-big)] bg-[#0b0f16]">
      {/* ⚠️ Bu kapta ÖNCE role="img" + aria-label vardı. Grafik gezilebilir
          olunca kaldırıldı: role="img" tüm alt ağacı sunumsal yapar, yani
          içindeki odaklanılabilir grafik ekran okuyucuya hiç görünmezdi.
          Özet metni kayboldu diye silinmedi — sr-only olarak aşağıda duruyor. */}
      <p className="sr-only">
        Okami paneli — Genel Bakış: 24 taranan prompt, 7 aylık atıf, −12 rakip açığı, %38 birleşik
        atıf oranı, görünürlük skoru %38 (sektör hedefi %45, geçen dönem %28) ve öncelikli
        aksiyonlar.
      </p>

      {/* üst bar */}
      <div className="flex items-center gap-3 border-b border-white/[0.07] px-5 py-3.5">
        <span className="flex items-center gap-2">
          <Image src="/img/logo-okami-mark-moon.svg" alt="" width={134} height={134} className="size-5" />
          <span className="text-sm font-semibold text-white/90">Okami</span>
        </span>
        <span className="rounded-lg bg-white/[0.06] px-2.5 py-1 text-xs font-medium text-white/85">
          Genel Bakış
        </span>
        {["AI Görünürlük", "SEO", "İçerik", "Rakipler"].map((t) => (
          <span key={t} className="hidden text-xs text-white/55 sm:inline">
            {t}
          </span>
        ))}
        <span className="ml-auto flex items-center gap-2">
          <span className="hidden h-6 w-32 rounded-md bg-white/[0.05] md:block" />
          <span className="grid size-6 place-items-center rounded-full bg-pos text-[10px] font-bold text-black">
            DH
          </span>
        </span>
      </div>

      <div className="grid gap-4 p-5 lg:grid-cols-[1.55fr_1fr]">
        {/* SOL */}
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-3 gap-3">
            {KPI.map((k, i) => (
              <motion.div
                key={k.label}
                {...rise(i)}
                className="rounded-xl bg-white/[0.03] p-4"
              >
                <p className="font-mono text-[10px] tracking-[0.1em] text-white/55 uppercase">
                  {k.label}
                </p>
                <p className="mt-2 font-display text-[1.9rem] leading-none font-semibold text-white tabular-nums">
                  <Counter to={k.to} play={play} />
                </p>
                <div className="mt-3 flex items-end justify-between">
                  <Spark points={k.points} play={play} tone={k.up ? "pos" : "neg"} />
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                      k.up ? "bg-pos/15 text-pos" : "bg-neg/15 text-neg"
                    }`}
                  >
                    {k.up ? "▲" : "▼"} {k.delta}
                  </span>
                </div>
              </motion.div>
            ))}
          </div>

          {/* alan grafiği */}
          <motion.div {...rise(3)} className="rounded-xl bg-white/[0.03] p-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm font-semibold text-white/90">AI Görünürlük Aktivitesi</p>
                <p className="mt-0.5 text-xs text-white/55">Haftalık birleşik atıf oranı · 6 motor</p>
              </div>
              <span className="rounded-md bg-white/[0.06] px-2 py-1 font-mono text-[10px] text-white/70">
                1Y
              </span>
            </div>

            <p className="mt-3 flex items-baseline gap-2">
              <span className="font-display text-2xl font-semibold text-white tabular-nums">
                %
                <Counter
                  to={secili === null ? 38 : AKTIVITE[secili].v}
                  play={play}
                  duration={gezildi ? 0.22 : 1.1}
                />
              </span>
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold ${farkCls}`}
              >
                {fark.metin}
              </span>
            </p>

            {/* Gezilebilir alan. touch-pan-y ŞART: touch-action:none verilirse
                telefonda grafiğin üstünden sayfa kaydırılamıyor. Böylece dikey
                kaydırma sayfaya, yatay sürükleme grafiğe gidiyor. */}
            <div
              ref={grafikRef}
              role="group"
              tabIndex={0}
              aria-label="AI Görünürlük Aktivitesi grafiği. Sol ve sağ ok tuşlarıyla aylar arasında gezinebilirsiniz."
              onPointerMove={(e) => sec(indeksBul(e.clientX))}
              onPointerDown={(e) => sec(indeksBul(e.clientX))}
              /* ⚠️ SADECE FARE. Dokunmada pointerleave, parmak kalkar kalkmaz
                 ateşleniyor — koşulsuz bırakılınca dokunuşla seçilen ay aynı
                 karede siliniyordu ve telefonda grafik hiç çalışmıyor gibi
                 görünüyordu. Dokunuşta seçim, başka bir yere dokunana kadar
                 duruyor (mobil grafiklerde beklenen davranış). */
              onPointerLeave={(e) => {
                if (e.pointerType === "mouse") sec(null);
              }}
              onBlur={() => sec(null)}
              onKeyDown={tusaBas}
              className="relative mt-3 cursor-crosshair touch-pan-y rounded-md outline-offset-4 focus-visible:outline-2 focus-visible:outline-[var(--color-pos)]"
            >
              {/* ⚠️ overflow-visible ŞART: son nokta x=320'de, yani viewBox'ın tam
                  kenarında. Kırpılınca varsayılan durumdaki daire yarım daire
                  olarak çiziliyordu. Kart p-4 dolgulu, taşan yarıçapa yer var. */}
              <svg viewBox="0 0 320 90" className="block w-full overflow-visible" fill="none" aria-hidden>
                <defs>
                  <linearGradient id="okami-area" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="var(--color-pos)" stopOpacity="0.28" />
                    <stop offset="1" stopColor="var(--color-pos)" stopOpacity="0" />
                  </linearGradient>
                  <clipPath id="okami-clip">
                    <motion.rect
                      x="0"
                      y="0"
                      height="90"
                      initial={reduce ? { width: 320 } : { width: 0 }}
                      animate={{ width: play || reduce ? 320 : 0 }}
                      transition={{ duration: 1.35, ease: EASE }}
                    />
                  </clipPath>
                </defs>
                <g clipPath="url(#okami-clip)">
                  <path d={ALAN} fill="url(#okami-area)" />
                  <path d={CIZGI} stroke="var(--color-pos)" strokeWidth="2" strokeLinecap="round" />
                </g>

                {/* imleç kılavuzu — yalnız seçim varken */}
                {secili !== null && (
                  <line
                    x1={gx(secili)}
                    y1="0"
                    x2={gx(secili)}
                    y2="90"
                    stroke="rgba(255,255,255,.22)"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                  />
                )}

                <motion.circle
                  r={secili === null ? 4 : 5}
                  fill="var(--color-pos)"
                  stroke="#0b0f16"
                  strokeWidth={secili === null ? 0 : 2}
                  initial={reduce ? { opacity: 1 } : { opacity: 0 }}
                  animate={{
                    opacity: play || reduce ? 1 : 0,
                    cx: gx(secili ?? SON),
                    cy: gy(AKTIVITE[secili ?? SON].v),
                  }}
                  transition={{
                    opacity: { duration: 0.3, delay: reduce ? 0 : 0.75 },
                    cx: { duration: reduce ? 0 : 0.18, ease: EASE },
                    cy: { duration: reduce ? 0 : 0.18, ease: EASE },
                  }}
                />
              </svg>

              {/* ipucu — kenarlarda taşmasın diye uçlarda hizası değişiyor */}
              {secili !== null && (
                <span
                  className="pointer-events-none absolute -top-1 z-10 rounded-md border border-white/10 bg-[#161b24] px-2 py-1 font-mono text-[10px] whitespace-nowrap text-white/90 shadow-lg"
                  style={{
                    left: `${(secili / SON) * 100}%`,
                    transform: `translateX(${secili === 0 ? "0" : secili === SON ? "-100%" : "-50%"})`,
                  }}
                >
                  {AKTIVITE[secili].ay} · %{AKTIVITE[secili].v}
                </span>
              )}
            </div>

            <div className="mt-1 flex justify-between font-mono text-[10px] text-white/50">
              {["Oca", "Mar", "May", "Tem", "Eyl"].map((m, i) => (
                <span
                  key={m}
                  className={secili === i * 2 ? "text-white/90" : undefined}
                >
                  {m}
                </span>
              ))}
            </div>

            {/* Ekran okuyucu, gezinmeye MECBUR olmadan tüm seriyi alsın. */}
            <ul className="sr-only">
              {AKTIVITE.map((a) => (
                <li key={a.ay}>
                  {a.ay}: yüzde {a.v}
                </li>
              ))}
            </ul>
            <p className="sr-only" aria-live="polite">
              {secili === null ? "" : `${AKTIVITE[secili].ay}: yüzde ${AKTIVITE[secili].v}`}
            </p>
          </motion.div>
        </div>

        {/* SAĞ */}
        <div className="flex flex-col gap-4">
          <motion.div {...rise(1)} className="rounded-xl bg-white/[0.03] p-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-white/90">Görünürlük Skoru</p>
              <span className="rounded-full bg-pos/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-pos">
                ▲ 10
              </span>
            </div>

            <div className="mt-4 flex items-center gap-4">
              <div className="relative size-[92px] shrink-0">
                <svg viewBox="0 0 36 36" className="size-full -rotate-90">
                  <circle cx="18" cy="18" r="15.9" fill="none" stroke="rgba(255,255,255,.09)" strokeWidth="3.4" />
                  <motion.circle
                    cx="18"
                    cy="18"
                    r="15.9"
                    fill="none"
                    stroke="var(--color-pos)"
                    strokeWidth="3.4"
                    strokeLinecap="round"
                    pathLength={1}
                    style={{ strokeDasharray: dash }}
                  />
                </svg>
                <span className="absolute inset-0 grid place-items-center text-center">
                  <span className="font-display text-xl leading-none font-semibold text-white tabular-nums">
                    {/* ⚠️ prefix, suffix DEĞİL. Burası bir ara suffix="%" idi ve
                        halkanın ortası "38%" yazarken hemen yanındaki satır
                        "%38" yazıyordu — aynı kartta iki ayrı yazım. Sayfadaki
                        bütün yüzdeler Türkçe sırayla (%45, %38, %41...); tek
                        istisna burasıydı. suffix'e geri dönme. */}
                    <Counter to={38} play={play} prefix="%" />
                  </span>
                </span>
              </div>

              <ul className="flex-1 text-xs">
                {[
                  ["Bu dönem", "%38", "bg-pos"],
                  ["Sektör hedefi", "%45", "bg-white"],
                  ["Geçen dönem", "%28", "bg-white/30"],
                ].map(([l, v, dot], i) => (
                  <li
                    key={l}
                    className={`flex items-center justify-between py-1.5 ${i < 2 ? "border-b border-white/[0.06]" : ""}`}
                  >
                    <span className="flex items-center gap-2 text-white/60">
                      <span className={`size-1.5 rounded-full ${dot}`} />
                      {l}
                    </span>
                    <span className="font-medium text-white/90 tabular-nums">{v}</span>
                  </li>
                ))}
              </ul>
            </div>
          </motion.div>

          <motion.div {...rise(2)} className="rounded-xl bg-white/[0.03] p-4">
            <p className="text-sm font-semibold text-white/90">Öncelikli Aksiyonlar</p>
            <p className="mt-0.5 text-xs text-white/55">Skoru en çok yükseltecek işler</p>
            <ul className="mt-3 flex flex-col gap-3">
              {ACTIONS.map((a, i) => (
                <motion.li
                  key={a.t}
                  {...(reduce
                    ? {}
                    : {
                        initial: { opacity: 0, x: -8 },
                        animate: play ? { opacity: 1, x: 0 } : { opacity: 0, x: -8 },
                        transition: { duration: 0.45, ease: EASE, delay: 0.5 + i * 0.12 },
                      })}
                  className="flex items-start gap-2.5"
                >
                  <span className="mt-0.5 size-3.5 shrink-0 rounded border border-white/20" />
                  <span>
                    <span className="block text-xs leading-snug text-white/85">{a.t}</span>
                    <span className="mt-1 flex gap-1.5">
                      <span className="rounded bg-pos/12 px-1.5 py-0.5 font-mono text-[9px] text-pos">
                        Etki: {a.etki}
                      </span>
                      <span className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[9px] text-white/50">
                        Efor: {a.efor}
                      </span>
                    </span>
                  </span>
                </motion.li>
              ))}
            </ul>
          </motion.div>
        </div>
      </div>
    </div>
  );
}
