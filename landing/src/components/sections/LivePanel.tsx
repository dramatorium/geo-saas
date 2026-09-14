"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import Image from "next/image";
import {
  animate,
  motion,
  useInView,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "motion/react";
import { useYuklemedeGorunur } from "@/lib/motion";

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
 *    NOT (2026-09-14): "sektör %45" maketten ÇIKTI. Prototipten gelse de
 *    arkasında ölçüm yoktu; gerçek panelde o satır gizli
 *    (panel/05-genel-bakis.js:450-455). Yerine ölçülen bir referans geldi:
 *    rakip ortalaması, "Rakip farkı" kartından türetiliyor (RAKIP_ORTALAMASI
 *    notu). Bu maket yine de ÖRNEK ve landing'de öyle işaretli (Sonuc.tsx,
 *    turun altyazı etiketi).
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
  /* ⚠️⚠️ BAŞLANGIÇ DEĞERİ `reduce`'a BAĞLANAMAZ (bkz. `Pricing.tsx`'teki aynı
     tuzak): `useReducedMotion()` sunucuda HER ZAMAN false (matchMedia yok),
     reduce açık istemcide true. Sunucu "0" basarken istemci ilk render'da
     "24"/"38" basıyor ve React 19 hydration metin uyuşmazlığı veriyor.
     Doğrusu: iki tarafta da 0'dan başla, reduce'ta değeri aşağıdaki effect
     ata — effect yalnız istemcide çalışır. Bedeli tek karelik "0". */
  const mv = useMotionValue(0);
  const [shown, setShown] = useState(0);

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

/* ⚠️ 2026-08-28 (kullanıcı, sayfa 2): "Fazla teknik".
   Eski etiketler: "Taranan prompt" · "Aylık atıf" · "Rakip açığı".
   "Prompt" ve "atıf" sektör jargonu; ziyaretçi panelin ekran görüntüsüne
   bakıp ne ölçtüğümüzü ANLAMALI, terim öğrenmek zorunda kalmamalı.
   ⚠️ Sayılar ve eğriler DEĞİŞMEDİ, yalnız adlandırma. */
const KPI = [
  {
    label: "Sorulan soru",
    to: 24,
    delta: "6",
    up: true,
    points: "0,22 14,20 28,18 42,15 56,13 70,10 82,9 96,6",
  },
  {
    label: "Aylık anılma",
    to: 7,
    delta: "2",
    up: true,
    points: "0,24 14,22 28,21 42,17 56,15 70,12 82,11 96,8",
  },
  {
    label: "Rakip farkı",
    to: -12,
    delta: "3",
    up: false,
    points: "0,8 14,11 28,10 42,14 56,16 70,19 82,18 96,22",
  },
];

/* ⚠️ 2026-08-28 (kullanıcı, sayfa 5): "Çok fazla teknik kelime var, türkçe
   ve geleneksel şeyler kullan."
   Eski maddeler dosya adı ve şema adı söylüyordu:
     "FAQPage schema ekle (hizmet sayfaları)"
     "\"laminat parke\" promptuna içerik üret"
     "llms.txt'e hizmet kapsamı satırı ekle"
   Yenileri AYNI İŞİ tarif ediyor ama işletme sahibinin diliyle. Panelde
   işin teknik adı zaten görünüyor; buradaki LANDING MOCKUP'ı, ziyaretçiye
   "bana ne yapacağımı söylüyor" hissini vermeli.
   ⚠️ "Etki/Efor" da değişti → "Kazanç/Zahmet". */
const ACTIONS = [
  { t: "Sık sorulan sorular bölümü ekle", etki: "yüksek", efor: "düşük" },
  { t: '"laminat parke" sorusu için içerik yaz', etki: "yüksek", efor: "orta" },
  { t: "Hizmet kapsamını sitene tanıt", etki: "orta", efor: "düşük" },
];

/* ——— SKOR KARTININ ÜÇ SAYISI ———
   ⚠️⚠️ ESKİDEN DÖRT YERE ELLE YAZILIYORDU (halkanın dolgusu 0.38, ortadaki
      `Counter to={38}`, "Bu dönem %38 / Sektör hedefi %45 / Geçen dönem %28"
      listesi ve delta rozeti "▲ 10"). Kart kendi kendini yalanlamaya bir
      unutulmuş satır uzaktaydı; sabitler tek yere alındı.
   ⚠️ Delta ARTIK TÜRETİLİYOR (38 − 28 = 10), elle yazılmıyor.
   NOT (2026-09-14): "SEKTÖR HEDEFİ" SATIRI "RAKİP ORTALAMASI" OLDU.
      Hedefin arkasında ölçüm yok: gerçek panelde satır gizli
      (panel/05-genel-bakis.js:450-455, panel/06-veri.js:342-344) ve ziyaretçi
      %45'in nereden geldiğini sordu (sentez 4.2, 4.7). Rakip ortalaması
      ölçülüyor: fark = skor eksi rakip ortalaması
      (controllers/insightsController.js:1070 ve :1411); panel onu zaman
      çizelgesinde gösteriyor (panel/05-genel-bakis.js:660).
      TÜRETİLİYOR, elle yazılmıyor: fark = skor − ortalama, yani
      ortalama = skor − fark = 38 − (−12) = 50. "Rakip farkı" kartı değişirse
      bu satır kendiliğinden uyar, kart kendini yalanlamaz.
      DİKKAT: KPI[2] SIRAYA BAĞLI ("Rakip farkı" üçüncü kart). KPI dizisinin
      sırası değişirse indeksi de değiştir.
      Geri almak için `const SEKTOR_HEDEFI = 45;` ve iki kullanım yerinde
      "Sektör hedefi"; ama arkasında ölçüm olmadığını unutma. */
const SKOR = 38;
const GECEN_DONEM = 28;
const RAKIP_ORTALAMASI = SKOR - KPI[2].to;

/* ——— EKRAN OKUYUCU ÖZETİ ———
   ⚠️⚠️ GÖRÜNEN VERİDEN TÜRETİLİYOR, ELLE YAZILMIYOR (2026-08-28 düzeltmesi).
      Eski hâli sayfanın ESKİ sürümünü anlatıyordu: "24 taranan prompt, 7 aylık
      atıf, -12 rakip açığı ... öncelikli aksiyonlar". Görünen etiketler 08-28'de
      "Sorulan soru / Aylık anılma / Rakip farkı" ve "Sırada ne var" oldu; özet
      güncellenmedi, yani ekran okuyucu kullanıcısı ürünün bir önceki sürümünü
      duyuyordu. Artık `KPI` + skor sabitlerinden üretiliyor: metin ayrışamaz.
   ⚠️ Sayılar SÖZLE yazılıyor ("yüzde 38"), "%38" değil: yüzde işareti
      okuyucudan okuyucuya farklı seslendiriliyor.
   ⚠️ Negatif değer "eksi" diye okunuyor; "−12" bazı okuyucularda tire olarak
      geçilip 12 diye duyuluyor.
   NOT (2026-09-14): özet "örnek görünüm" diye başlıyor; görünen tarafta turun
      altyazısı aynı işareti taşıyor (Sonuc.tsx). Ekran okuyucu kullanıcısı da
      bu sayıların bir müşterinin ölçümü olmadığını duymalı. */
const PANEL_OZETI =
  `Okami paneli, örnek görünüm, Genel Bakış: `
  + KPI.map((k) => `${k.label} ${k.to < 0 ? `eksi ${Math.abs(k.to)}` : k.to}`).join(", ")
  + `, görünürlük skoru yüzde ${SKOR} (rakip ortalaması yüzde ${RAKIP_ORTALAMASI}, `
  + `geçen dönem yüzde ${GECEN_DONEM}) ve ${ACTIONS.length} maddelik `
  + `"Sırada ne var" listesi.`;

/* AI GÖRÜNÜRLÜK AKTİVİTESİ: üç dönem, üç seri (başlıktaki süs çizgileri
   2026-09-14'te uzun tire yasağı yüzünden kalktı)
   Eğri önce elle yazılmış tek bir bezier `d` idi; arkasında VERİ YOKTU, o
   yüzden üstüne gelince gösterilecek bir sayı da yoktu. Artık her dönemin
   kendi serisi var ve çizgi de alan da bunlardan üretiliyor.

   ⚠️ HEPSİ 38'DE BİTMEK ZORUNDA. Başlıktaki %38 panelin gerçek değeri;
      hangi dönem seçilirse seçilsin "şu an" aynı yerde olmalı. Bir seriyi
      düzenlerken son elemanı bozma, yoksa sekme değiştirince büyük sayı
      zıplar ve kart kendi kendini yalanlar.
   ⚠️ Seriler BİRBİRİYLE TUTARLI (2026-09-14 kaydırmasından sonra yeniden
      hesaplandı): haftalıkların Tem ortalaması 34,5 (aylık Tem 35), Ağu 32
      (aylık 32), Eyl 37 (aylık 38); günlüklerin Eyl ortalaması 36,8 (aylık
      38). Rastgele sayı atma.
   NOT (2026-09-14): "YILLIK" SEKMESİ KALDIRILDI, SEKME SAYISI 4 -> 3.
      Gerçek panelde yıllık görünüm yok: Genel Bakış Haftalık/Aylık
      (panel/05-genel-bakis.js:261), AI Görünürlük Günlük/Haftalık/Aylık
      (:640). Maketteki "2025 %16" arkasında ölçüm olmayan bir sayıydı (bir
      ara seri 2022'den başlıyordu, o yıllar da uydurmaydı).
      Giden seri: { id: "yillik", ad: "Yıllık", veri: [{ et: "2025", v: 16 },
      { et: "2026", v: 38 }] }. Kuralı şuydu: 2025 değeri aylık serinin
      Ocak'ından (%18) düşük olmalı, yoksa "2025 daha iyiydi, düştük" hikâyesi
      çıkar. Geri eklenecekse önce panelde karşılığı olsun.
   NOT (2026-09-14): GÜNLÜK VE HAFTALIK ETİKETLER BİR ADIM GERİ KAYDI. İkisi
      de "15 Eyl"de bitiyordu, yani yayındaki günden (09-14) bir gün İLERİDE:
      maket geleceği gösteriyordu. Değerler aynı sırada kaldı, yalnız
      etiketler kaydı (günlük 31 Ağu - 14 Eyl, haftalık 16 Haz - 8 Eyl).
      Sabit tarihler zamanla eskir ama geleceği göstermez.
   ⚠️ Seriler temsilîdir; eski dekoratif eğri de öyleydi. Gerçek olan tek şey
      son nokta (%38); panelin kendi verisi buraya bağlanınca burası değişir. */
const SERILER = [
  {
    id: "gunluk",
    ad: "Günlük",
    veri: [
      { et: "31 Ağu", v: 34 }, { et: "1 Eyl", v: 36 }, { et: "2 Eyl", v: 33 },
      { et: "3 Eyl", v: 37 }, { et: "4 Eyl", v: 39 }, { et: "5 Eyl", v: 36 },
      { et: "6 Eyl", v: 34 }, { et: "7 Eyl", v: 37 }, { et: "8 Eyl", v: 40 },
      { et: "9 Eyl", v: 38 }, { et: "10 Eyl", v: 35 }, { et: "11 Eyl", v: 37 },
      { et: "12 Eyl", v: 36 }, { et: "13 Eyl", v: 39 }, { et: "14 Eyl", v: 38 },
    ],
  },
  {
    id: "haftalik",
    ad: "Haftalık",
    veri: [
      { et: "16 Haz", v: 29 }, { et: "23 Haz", v: 31 }, { et: "30 Haz", v: 33 },
      { et: "7 Tem", v: 36 }, { et: "14 Tem", v: 34 }, { et: "21 Tem", v: 35 },
      { et: "28 Tem", v: 33 }, { et: "4 Ağu", v: 31 }, { et: "11 Ağu", v: 30 },
      { et: "18 Ağu", v: 32 }, { et: "25 Ağu", v: 35 }, { et: "1 Eyl", v: 36 },
      { et: "8 Eyl", v: 38 },
    ],
  },
  {
    id: "aylik",
    ad: "Aylık",
    veri: [
      { et: "Oca", v: 18 }, { et: "Şub", v: 22 }, { et: "Mar", v: 26 },
      { et: "Nis", v: 45 }, { et: "May", v: 30 }, { et: "Haz", v: 27 },
      { et: "Tem", v: 35 }, { et: "Ağu", v: 32 }, { et: "Eyl", v: 38 },
    ],
  },
] as const;

/* ⚠️ VARSAYILAN AYLIK, yani ilk sekme DEĞİL. Sekmeler borsa grafiklerindeki
   gibi ince→kalın sıralı (G · H · A; "Y" 2026-09-14'te kalktı, SERILER
   notu); varsayılanı Günlük yapmak 15 günlük
   bir pencereyi "ürünün hikâyesi" diye göstermek olurdu. Aylık, hem eksende
   Oca–Eyl'i hem tepe/çukur ritmini gösteren tek pencere. */
const VARSAYILAN_DONEM = SERILER.findIndex((x) => x.id === "aylik");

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
    d += ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
  }
  return d;
}

/* Her seri KENDİ aralığına ölçekleniyor, ortak bir [15,48] skalasına değil.
   ⚠️ Sebep: günlük değerler 33–40 arasında geziniyor; ortak skalada o sekme
      düz bir çizgiye dönüyor ve "veri yok" gibi duruyordu. Bunun bedeli,
      dikey konumun sekmeler arasında karşılaştırılabilir OLMAMASI — sayı ve
      ipucu her zaman gerçek değeri yazdığı için bilgi kaybı yok. */
function hesapla(veri: readonly { et: string; v: number }[]) {
  const son = veri.length - 1;
  const dizi = veri.map((d) => d.v);
  const alt = Math.min(...dizi);
  const ust = Math.max(...dizi);
  const pay = Math.max((ust - alt) * 0.18, 1.5);
  const enAlt = alt - pay;
  const aralik = ust + pay - enAlt;
  const gx = (i: number) => (i / son) * 320;
  const gy = (v: number) => 82 - ((v - enAlt) / aralik) * 74;
  const cizgi = egri(veri.map((d, i) => ({ x: gx(i), y: gy(d.v) })));
  /* eksende 5 etiket: justify-between %0/25/50/75/100'e koyuyor, indeksler de
     aynı oranlardan geliyor — böylece seri kaç noktalı olursa olsun hizalı. */
  /* ⚠️ TEKİLLEŞTİRME ŞART. 5 oran her zaman 5 ayrı indeks vermiyor: yıllık
     seri 2 noktalıydı, Math.round 0,0,1,1,1 üretiyordu; tekrar eden React
     anahtarı ve aynı etiketin beş kez basılması demek.
     NOT (2026-09-14): yıllık seri kalktı; bugünkü seriler 9/13/15 noktalı ve
     beşer ayrı indeks veriyor. Koruma yine de kalsın: 5'ten az noktalı bir
     seri eklenirse aynı hata döner. */
  const tikler = [...new Set([0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(f * son)))];
  return { son, gx, gy, cizgi, alan: `${cizgi} L320,90 L0,90 Z`, tikler };
}

const HESAP = SERILER.map((s) => hesapla(s.veri));

export function LivePanel({ hemenOynat = false }: { hemenOynat?: boolean } = {}) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.25 });
  /* ⚠️ Yenilemede KPI sayaçları 0'da donuyordu — bkz. useYuklemedeGorunur. */
  const yuklemede = useYuklemedeGorunur(ref);
  /* ⚠️⚠️ `hemenOynat` MİNYATÜR İÇİN ŞART — KALDIRMA. Mobil minyatürde panel
     `zoom: ~0.27` ile küçültülüyor ve BU, görünürlük tespitini bozuyor:
     `useInView` de `useYuklemedeGorunur` de tetiklenmiyor, sonuçta KPI
     kartları `opacity: 0`da kalıp panel BOŞ görünüyordu (ölçüldü 08-11:
     dört kartın dördü de opacity 0, sayaçlar 0'da donmuş).
     Minyatürde zaten tek tek rakam okunmuyor; önemli olan panelin DOLU
     görünmesi, o yüzden orada animasyon beklemeden başlatılıyor. */
  const play = hemenOynat || inView || yuklemede;
  const reduce = useReducedMotion();

  /* Skor halkası: SKOR/100 → çevrenin o kadarı.
     ⚠️ DEĞER ARTIK TEK YERDE (`SKOR`, dosyanın üstünde) ve halkanın dolgusu,
        ortadaki sayı, "Bu dönem" satırı, delta rozeti ve ekran okuyucu özeti
        hepsi ondan türüyor. Buraya sabit sayı yazma. */
  const ring = useMotionValue(reduce ? SKOR / 100 : 0);
  const dash = useTransform(ring, (v) => `${v} 1`);
  useEffect(() => {
    if (reduce || !play) return;
    const c = animate(ring, SKOR / 100, { duration: 1.2, ease: EASE });
    return () => c.stop();
  }, [play, ring, reduce]);

  /* ——— dönem seçimi + grafik gezinmesi ———
     secili === null → varsayılan: serinin SON noktası (büyük sayı hep %38) ve
     pencerenin toplam değişimi. Seçim varken o noktanın değeri ve bir öncekine
     göre puan farkı.
     ⚠️ Dönem değişince secili SIFIRLANIR — indeksler serilere göre farklı
        (9 / 13 / 15 nokta), taşınırsa yanlış noktayı gösterir ya da patlar.
     ⚠️ Bu ETKİLEŞİM otonom animasyon değil, kullanıcının eylemi — reduce-motion'da
        da çalışır; reduce yalnız geçiş süresini 0'a indiriyor. */
  /* ⚠️ SVG id'leri BENZERSİZ OLMAK ZORUNDA. Bileşen sayfada İKİ KEZ render
     ediliyor (masaüstü kamera turu + mobil düz kopya; biri hep display:none).
     Sabit "okami-area"/"okami-clip" kullanılınca iki aynı id oluşuyor ve
     url(#...) referansı belgedeki İLK öğeye bağlanıyor — o da gizli olan
     kopya olabiliyor, gradyan/kırpma sessizce bozuluyor. useId bunu kökten
     çözüyor; geri sabit stringe dönme. */
  const kid = useId().replace(/:/g, "");
  const gradId = `okami-area-${kid}`;
  const clipId = `okami-clip-${kid}`;

  const grafikRef = useRef<HTMLDivElement>(null);
  const [donem, setDonem] = useState(VARSAYILAN_DONEM);
  const [secili, setSecili] = useState<number | null>(null);
  const seri = SERILER[donem];
  const h = HESAP[donem];

  /* Sayaç ilk açılışta 1,1sn'de sayıyor; gezinme başladıktan sonra her adım
     0,22sn. ⚠️ Sayaç KOŞULLU RENDER EDİLMEMELİ — bir ara denendi ve imleç her
     çekildiğinde bileşen yeniden monte olup 0'dan saymaya başlıyordu. Hep
     monte kalıyor, yalnız `to` değişiyor. */
  const [gezildi, setGezildi] = useState(false);
  const sec = (i: number | null) => {
    setSecili(i);
    if (i !== null) setGezildi(true);
  };
  const donemSec = (i: number) => {
    setDonem(i);
    setSecili(null);
    setGezildi(true);
  };

  const indeksBul = (clientX: number) => {
    const r = grafikRef.current?.getBoundingClientRect();
    if (!r || r.width === 0) return null;
    const oran = (clientX - r.left) / r.width;
    return Math.min(h.son, Math.max(0, Math.round(oran * h.son)));
  };

  const tusaBas = (e: KeyboardEvent) => {
    const t = e.key;
    if (t !== "ArrowRight" && t !== "ArrowLeft" && t !== "Home" && t !== "End" && t !== "Escape")
      return;
    e.preventDefault();
    if (t === "Escape") return sec(null);
    if (t === "Home") return sec(0);
    if (t === "End") return sec(h.son);
    sec(Math.min(h.son, Math.max(0, (secili ?? h.son) + (t === "ArrowRight" ? 1 : -1))));
  };

  /* ⚠️ Rozet TÜRETİLİYOR, elle yazılmıyor. Bir ara sabit "▲ %3,45" idi;
     dönem seçici gelince üç sekmede de aynı kalıyordu — yani üçünden en az
     ikisi yalan oluyordu. Artık: seçim yokken pencerenin ilk→son değişimi,
     seçim varken bir öncekine göre fark. İkisi de aynı birimde (puan). */
  const fark: { metin: string; ton: "pos" | "neg" | "notr" } = (() => {
    const d =
      secili === null
        ? seri.veri[h.son].v - seri.veri[0].v
        : secili === 0
          ? null
          : seri.veri[secili].v - seri.veri[secili - 1].v;
    if (d === null) return { metin: "pencerenin başı", ton: "notr" };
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
      <p className="sr-only">{PANEL_OZETI}</p>

      {/* üst bar */}
      <div className="flex items-center gap-3 border-b border-white/[0.07] px-5 py-3.5">
        <span className="flex items-center gap-2">
          <Image src="/img/logo-okami-mark-moon.svg" alt="" width={134} height={134} className="size-5" />
          {/* Marka kelimesi Outfit + bold (08-15 kullanıcı kararı, ekran
              görüntüsü tam bu yüzeydendi). Gerekçe layout.tsx Outfit kaydında. */}
          <span className="font-marka text-sm font-bold text-white/90">Okami</span>
        </span>
        <span className="rounded-lg bg-white/[0.06] px-2.5 py-1 text-xs font-medium text-white/85">
          Genel Bakış
        </span>
        {/* ⚠️ 2026-08-28 (kullanıcı, sayfa 2): "'AI Görünürlülüğü' yazsın,
            çeviri ile çevirilmiş gibi duruyor." */}
        {["AI Görünürlülüğü", "SEO", "İçerik", "Rakipler"].map((t) => (
          <span key={t} className="text-xs text-white/55">
            {t}
          </span>
        ))}
        <span className="ml-auto flex items-center gap-2">
          <span className="h-6 w-32 rounded-md bg-white/[0.05]" />
          <span className="grid size-6 place-items-center rounded-full bg-pos text-[10px] font-bold text-black">
            DH
          </span>
        </span>
      </div>

      <div className="grid grid-cols-[1.55fr_1fr] gap-4 p-5">
        {/* SOL */}
        <div className="flex flex-col gap-4">
          {/* ⚠️⚠️ BU BİLEŞENDE RESPONSIVE PREFİKS (sm:/md:/lg:) YOK, BİLEREK.
              Panel artık HER genişlikte masaüstü düzeninde render ediliyor ve
              mobile `Sonuc.tsx` onu bir bütün olarak KÜÇÜLTEREK (minyatür)
              sığdırıyor — kullanıcı kararı: "masaüstündeki panel görünümünün
              küçük bir varyasyonunu mobilde kullanalım".
              ⚠️ Buraya `md:`/`lg:` geri eklersen minyatür bozulur: Tailwind
                 breakpoint'leri VIEWPORT'a bakar, panelin kendi 1262px'lik
                 genişliğine değil. Yani 375px'lik ekranda `lg:` kuralları
                 çalışmaz ve panel mobil düzenine düşer. Düzeni değiştirmek
                 gerekirse container query (`@container`) kullan. */}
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
            {/* ⚠️ Dar ekranda ALT ALTA. Yan yana bırakılınca dört sekme
                genişliği yiyor, "AI Görünürlük Aktivitesi" üç satıra ve
                altyazı dört satıra kırılıyordu (390px'te ölçüldü). Sekme
                sayısı artarsa bu kırılım noktasını yeniden bak.
                NOT (2026-09-14): bu not iki yönden eskidi. Kap bugün önek
                taşımayan `flex-row`: panel her genişlikte masaüstü düzeninde
                çiziliyor ve mobilde bütün olarak küçültülüyor (yukarıdaki
                önek yasağı notu). Sekme sayısı da 4'ten 3'e indi (Yıllık
                kalktı, SERILER notu), yani yan yana düzen daha az yer istiyor. */}
            <div className="flex flex-row items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-white/90">AI Görünürlülüğü</p>
                {/* ⚠️ Altyazı seçili dönemi İZLER. Sabitken "Haftalık ... oranı"
                    yazıyordu ama eksende aylar vardı — kartın kendi içinde
                    çelişiyordu. Artık tek kaynak seri adı. */}
                <p className="mt-0.5 text-xs text-white/55">
                  {/* ⚠️ "birleşik atıf oranı" jargondu (kullanıcı sayfa 2:
                      "fazla teknik").
                      ⚠️⚠️ SAYI 8 VE ELLE YAZILI, AMA NÖBETÇİLİ. Landing derleme
                         zamanında üretiliyor, çalışma anındaki anahtarları
                         bilemez; buradaki iddia ürünün DESTEKLEDİĞİ küme.
                         `motor-sayisi-iddiasi` testi landing'deki her "N motor"
                         yazısını `ALL_ENGINES.length` ile karşılaştırıyor, yani
                         9. motor eklenirse bu satır KIRMIZI verir.
                      ⚠️ Kullanıcı 08-28'de "bizde 6 ai motoru yok mu?" diye
                         sordu; ÖLÇÜLDÜ, kayıtta 8 motor var (Gemini · ChatGPT ·
                         Perplexity · Claude · Google AI Overviews · Google AI
                         Mode · Copilot · Grok). 6'ya düşürme, sayı yanlış olur. */}
                  {seri.ad} görünürlük oranı · 8 yapay zekâ motoru
                </p>
              </div>

              {/* Dönem seçici — "1Y" çipinin yerine geçti.
                  ⚠️ min-h-[26px] ÖLÇÜLEREK seçildi: WCAG 2.5.8 dokunma hedefi
                     24×24 ister. Dolgudan gelen yükseklik 390px'te 23px'ti,
                     min-h-6 (24px) de yuvarlanmayla 23px ölçüldü. Küçültme. */}
              <div
                role="group"
                aria-label="Zaman aralığı"
                className="flex w-fit shrink-0 gap-0.5 rounded-lg bg-white/[0.05] p-0.5"
              >
                {SERILER.map((x, i) => (
                  <button
                    key={x.id}
                    type="button"
                    onClick={() => donemSec(i)}
                    aria-pressed={donem === i}
                    className={`min-h-[26px] cursor-pointer rounded-md px-2 font-mono text-[10px] transition-colors duration-150 ${
                      donem === i
                        ? "bg-white/[0.14] font-semibold text-white"
                        : "text-white/55 hover:text-white/80"
                    }`}
                  >
                    {x.ad}
                  </button>
                ))}
              </div>
            </div>

            <p className="mt-3 flex items-baseline gap-2">
              <span className="font-display text-2xl font-semibold text-white tabular-nums">
                %
                <Counter
                  to={seri.veri[secili ?? h.son].v}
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
              aria-label={`AI görünürlülüğü grafiği, ${seri.ad.toLowerCase()}. Sol ve sağ ok tuşlarıyla noktalar arasında gezinebilirsiniz.`}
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
              /* ⚠️ BURAYA focus-visible SINIFI EKLEME: odak rengi sayfa
                 genelinde tek olsun, bu öğe globals.css'teki genel
                 `:focus-visible` kuralının terrakota halkasını alıyor.
                 ⚠️ 2026-09-13'TE GEREKÇE DEĞİŞTİ. Bu not "kural katmansız,
                    Tailwind'in odak sınıfları sessizce hiçbir şey yapmıyor"
                    diyordu (bir ara yeşil halka verilmiş, ölçünce turuncu
                    çıkmıştı). O gün kural `@layer base`e alındı: artık bir
                    sınıf yazarsan GERÇEKTEN uygulanır ve bu grafik sayfanın
                    geri kalanından ayrışır. */
              className="relative mt-3 cursor-crosshair touch-pan-y rounded-md"
            >
              {/* ⚠️ overflow-visible ŞART: son nokta x=320'de, yani viewBox'ın tam
                  kenarında. Kırpılınca varsayılan durumdaki daire yarım daire
                  olarak çiziliyordu. Kart p-4 dolgulu, taşan yarıçapa yer var. */}
              <svg viewBox="0 0 320 90" className="block w-full overflow-visible" fill="none" aria-hidden>
                <defs>
                  <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="var(--color-pos)" stopOpacity="0.28" />
                    <stop offset="1" stopColor="var(--color-pos)" stopOpacity="0" />
                  </linearGradient>
                  <clipPath id={clipId}>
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
                <g clipPath={`url(#${clipId})`}>
                  <path d={h.alan} fill={`url(#${gradId})`} />
                  <path d={h.cizgi} stroke="var(--color-pos)" strokeWidth="2" strokeLinecap="round" />
                </g>

                {/* imleç kılavuzu — yalnız seçim varken */}
                {secili !== null && (
                  <line
                    x1={h.gx(secili)}
                    y1="0"
                    x2={h.gx(secili)}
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
                  /* ⚠️ cx/cy `initial`de de OLMAK ZORUNDA. Yalnız `animate`de
                     tanımlıyken ilk render'da SVG'ye cx="undefined" basılıyor
                     ve tarayıcı her yüklemede hata veriyordu:
                     `<circle> attribute cx: Expected length, "undefined"`
                     (tam sayfa taramasında 16 kez). Görsel bir bozulma
                     yaratmıyordu ama konsolu kirletiyor ve gerçek hataları
                     gömüyordu. */
                  initial={{
                    opacity: reduce ? 1 : 0,
                    cx: h.gx(h.son),
                    cy: h.gy(seri.veri[h.son].v),
                  }}
                  animate={{
                    opacity: play || reduce ? 1 : 0,
                    cx: h.gx(secili ?? h.son),
                    cy: h.gy(seri.veri[secili ?? h.son].v),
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
                    left: `${(secili / h.son) * 100}%`,
                    transform: `translateX(${secili === 0 ? "0" : secili === h.son ? "-100%" : "-50%"})`,
                  }}
                >
                  {seri.veri[secili].et} · %{seri.veri[secili].v}
                </span>
              )}
            </div>

            {/* Eksen etiketleri seriden türüyor: 5 tik, %0/25/50/75/100.
                Sabit ["Oca","Mar",...] dizisi 9 noktalı seriye göre yazılmıştı,
                13 ve 15 noktalı serilerde yanlış aya işaret ederdi. */}
            <div className="mt-1 flex justify-between font-mono text-[10px] text-white/50">
              {h.tikler.map((t) => (
                <span key={t} className={secili === t ? "text-white/90" : undefined}>
                  {seri.veri[t].et}
                </span>
              ))}
            </div>

            {/* Ekran okuyucu, gezinmeye MECBUR olmadan tüm seriyi alsın. */}
            <ul className="sr-only">
              {seri.veri.map((d) => (
                <li key={d.et}>
                  {d.et}: yüzde {d.v}
                </li>
              ))}
            </ul>
            <p className="sr-only" aria-live="polite">
              {secili === null ? "" : `${seri.veri[secili].et}: yüzde ${seri.veri[secili].v}`}
            </p>
          </motion.div>
        </div>

        {/* SAĞ */}
        <div className="flex flex-col gap-4">
          <motion.div {...rise(1)} className="rounded-xl bg-white/[0.03] p-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-white/90">Görünürlük Skoru</p>
              {/* ⚠️ Delta TÜRETİLİYOR: skor eksi geçen dönem. Sabit "▲ 10" idi
                  ve skoru değiştiren biri burayı unutunca kart iki farklı
                  hikâye anlatıyordu. */}
              <span className="rounded-full bg-pos/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-pos">
                ▲ {SKOR - GECEN_DONEM}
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
                    <Counter to={SKOR} play={play} prefix="%" />
                  </span>
                </span>
              </div>

              <ul className="flex-1 text-xs">
                {[
                  ["Bu dönem", `%${SKOR}`, "bg-pos"],
                  /* 2026-09-14: "Sektör hedefi" %45 idi; gerekçe RAKIP_ORTALAMASI notunda. */
                  ["Rakip ortalaması", `%${RAKIP_ORTALAMASI}`, "bg-white"],
                  ["Geçen dönem", `%${GECEN_DONEM}`, "bg-white/30"],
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
            {/* ⚠️ "Öncelikli Aksiyonlar" → "Sırada ne var" (kullanıcı sayfa 5:
                "türkçe ve geleneksel şeyler kullan"). "Aksiyon" İngilizceden
                doğrudan alınmış; karşılığı zaten var. */}
            <p className="text-sm font-semibold text-white/90">Sırada ne var</p>
            <p className="mt-0.5 text-xs text-white/55">En çok işe yarayacak işler</p>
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
                        Kazanç: {a.etki}
                      </span>
                      <span className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[9px] text-white/50">
                        Zahmet: {a.efor}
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
