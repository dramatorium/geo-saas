"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  animate,
  motion,
  useInView,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "motion/react";
import { SectionHead, Reveal, RevealItem } from "@/components/ui/Reveal";
import { Button } from "@/components/ui/Button";
import { Check } from "@/components/ui/Icons";
import { useHoverLift } from "@/lib/motion";

/**
 * FİYATLANDIRMA — beş eşit kart + aylık/yıllık anahtarı.
 *
 * ⚠️ DÜZEN NOTION REFERANSINDAN, kullanıcı o ekran görüntüsünü verdi
 *    ("layoutu sevmedim, layout şunun gibi olsun"). Alınan altı şey:
 *      1 Deneme (eski adı "Ücretsiz") AYRI ŞERİT DEĞİL, diğerleriyle EŞİT kart.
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
 *    ⚠️ 08-09'da ÇÖZÜLDÜ: katalog (`config/plans.js`) artık bu üç paketi
 *       birebir aynı ad ve fiyatla taşıyor (SEO ₺10.000 · Yapay Zeka ₺15.000 ·
 *       Kurumsal ₺20.000) ve `test/billing-landing-fiyat.test.js` eşitliği her
 *       koşuda doğruluyor. Fiyatı burada değiştirirsen katalogda da değiştir.
 *    `enum Plan` migration + `PLAN_LIMITS` + checkout paket kimlikleri.
 *    ⚠️ ETİKET "Hemen başla", HEDEF `#iletisim` — kullanıcı kararı. Etiket
 *       self-servis ima ediyor ama form satış görüşmesine gidiyor; hizmet
 *       satan bir kademede "başla" = süreci başlat okuması makul, yine de
 *       bilinçli bir gerilim. Backend taşınıp checkout açılınca hedefi
 *       `/register`a çevirmek gerekecek.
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

/* ——— İNDİRİM MODELİ ———
   `PAKETLER[].ayl` LİSTE FİYATIDIR, ödenen fiyat DEĞİL. İki dönemin ikisi de
   listenin altında duruyor:
     liste             → 10.000 / 15.000 / 20.000
     aylık  → %10 indirim →  9.000 / 13.500 / 18.000   (YALNIZ İLK 3 AY)
     yıllık → %20 indirim →  8.000 / 12.000 / 16.000   (12 ay yerine 9,6 ay)
   Kartlarda liste fiyatı ÜSTÜ ÇİZİLİ olarak görünüyor; görünmezse "%10
   indirim" rozeti neyin indirimi olduğunu söylemeyen boş bir iddia olur.

   ⚠️ AYLIK EskiDEN TAM FİYATTI (rozetsiz, 7.500). Kullanıcı "aylıkta %10
      indirim olsun" dedi ve tabanı seçti: liste sabit kalsın, aylık insin.
      Alternatifler elendi — (a) aylık tabanın kendisini düşürüp yıllığı da
      onun %20 altına indirmek yıllıkta 5.400/7.200/10.800 gibi kırık
      rakamlar üretiyordu, (b) görünen fiyatı 7.500'de tutup listeyi 8.333'e
      çıkarmak kimsenin ödemediği uydurma bir liste fiyatı yaratıyordu.
   ⚠️ ARADAKİ FARK KORUNMALI: yıllık, aylıktan hâlâ %11 ucuz. İki oranı
      birbirine yaklaştırırsan yıllığa geçmenin sebebi kalmıyor.
   ⚠️ ORANLAR NEDEN BUNLAR: üçü de yuvarlak rakam veriyor. Yıllıkta "iki ay
      bedava" (×10) denenmişti, 6.250 / 8.333 / 12.500 çıkıyordu — ortadaki
      kırık rakam ucuz duruyor.
   ⚠️ Katalogda (`config/plans.js`) ne yıllık ne de indirim var; ikisi de
      benim koyduğum varsayılan, backend'e taşınırken oraya da geçmeli. */
const YIL_CARPAN = 9.6;
const AY_CARPAN = 0.9;
/* ⚠️ AYLIK İNDİRİM SÜRELİ, YILLIK DEĞİL. 4. aydan itibaren liste fiyatı
   (₺7.500 / 10.000 / 15.000) işliyor. Yıllık %20 ise dönem boyunca geçerli. */
const AY_INDIRIM_AY = 3;

const TL = (n: number) => "₺" + n.toLocaleString("tr-TR");

/* ⚠️ "TÜM RAKİPLER" HER KADEMEDE — kullanıcı kararı. Bugün kodda
   `competitorsPerSite` 0/5/10 ile kapılı; backend taşınırken o kapı
   kaldırılmalı, yoksa sayfa veremediğimiz bir şey vaat eder. */
const PAKETLER = [
  {
    /* ⚠️ AD "Ücretsiz" İDİ, "Deneme" OLDU (kullanıcı kararı). Kart artık
       fiyatla (₺0) değil KAPSAMLA adlandırılıyor; "ücretsiz" bilgisi büyük
       ₺0 rakamında ve CTA'da zaten var, üç yerde tekrar ediyordu.
       ⚠️ Değiştirirsen ÜÇ YERİ birden değiştir: buradaki `ad`, SEO kartının
          `devam` metni ("Deneme'deki her şey") ve `SUTUNLAR` başlığı.
          Tablo başlığı kart adından TÜRETİLMİYOR, elle yazılı. */
    ad: "Deneme",
    ayl: 0,
    ikon: "/img/plan-lego-1.webp",
    /* ⚠️ Deneme kartının CTA'sı `/register` — o akış GERÇEKTEN çalışıyor (FREE
       planı katalogda var). Ücretli kademelerinki çalışmıyor, onlar görüşmeye
       gidiyor; gerekçe dosya başında. */
    cta: { et: "Ücretsiz dene", href: "/register" },
    /* ⚠️ TEKLİF SATIRI YALNIZ BU KARTTA (kullanıcı isteği, 08-08). Fiyat notu
       ile buton arasında duruyor; butonun etiketi kısa kalsın diye cümle
       butona değil üstüne konuldu ("Ücretsiz AEO ve GEO Raporunuzu bugün alın"
       41 karakter, dar kartta butonu üç satıra bölüyordu).
       ⚠️ Alan opsiyonel: diğer kartlarda `undefined`, o yüzden onlarda hiçbir
          şey render edilmiyor ve buton hizası bozulmuyor (kartlar `flex-col`
          + butonda `mt-auto` yok ama kart yüksekliği grid'den geliyor;
          ölçüldü, beş butonun üstü aynı hizada). Yeni bir karta eklersen
          hizayı YENİDEN ÖLÇ.
       ⚠️ "AEO ve GEO" ikilisi Odak bölümüyle tutarlı; orada da iki terim
          birlikte anlatılıyor. Birini kaldırırsan diğerine de bak. */
    teklif: "Ücretsiz AEO ve GEO Raporunuzu bugün alın",
    devam: null,
    ozet: ["6 AI motorunda ölçüm", "Görünürlük skoru", "Tüm rakipler", "Tek seferlik tarama"],
    yok: "Yapısal sinyal deploy yok",
  },
  {
    ad: "SEO Danışmanlığı",
    ayl: 10000,
    ikon: "/img/plan-lego-2.webp",
    cta: { et: "Hemen başla", href: "#iletisim" },
    devam: "Deneme'deki her şey",
    ozet: ["Genel SEO çalışması", "Haftalık otomatik tarama", "Tüm rakipler"],
    /* ⚠️ DEPLOY YOK — kullanıcı açıkça belirtti. Bu kademe insan işi; yapısal
       sinyal deploy'u (injector) GEO tarafı ve üst kademelerde.
       ⚠️ NE OLMADIĞINI DA YAZ: yazmazsak ₺2.500'luk farkın nedeni anlaşılmıyor. */
    yok: "Yapısal sinyal deploy yok",
  },
  {
    ad: "Yapay Zeka Danışmanlığı",
    ayl: 15000,
    ikon: "/img/plan-lego-3.webp",
    cta: { et: "Hemen başla", href: "#iletisim" },
    devam: "SEO Danışmanlığı'ndaki her şey",
    populer: true,
    ozet: [
      "Yapısal sinyal deploy (schema · llms.txt)",
      "Öncesi ve sonrası",
      "AI motorlarında alıntılanma",
    ],
    yok: null,
  },
  {
    /* ⚠️ "Yapay Zeka Danışmanlığı Pro" İDİ. "Pro" bu kademenin ne kattığını
       söylemiyordu (geniş içerik kapsamı + günlük tarama + öncelikli destek)
       ve dört kelime kartta iki satıra sarıyordu. "Kurumsal" üçünü birden
       ima ediyor.
       ⚠️ 5. KADEMEDEN AYRIMI KORU: Kurumsal = kendi markası için yaptıran
          şirket, Ajans Ortaklığı = müşterisine satan ajans (çok kiracılı
          panel + white-label onda). İkisini "kurumsal" diye birleştirme. */
    ad: "Kurumsal Danışmanlık",
    ayl: 20000,
    ikon: "/img/plan-lego-4.webp",
    cta: { et: "Hemen başla", href: "#iletisim" },
    devam: "Yapay Zeka Danışmanlığı'ndaki her şey",
    ozet: ["Daha geniş içerik kapsamı", "Günlük tarama", "Öncelikli destek"],
    yok: null,
  },
  {
    ad: "Ajans Ortaklığı",
    ayl: null,
    ikon: "/img/plan-lego-5.webp",
    cta: { et: "Teklif al", href: "#iletisim" },
    devam: "Kurumsal Danışmanlık'taki her şey",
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
/* ⚠️ KART ADLARINDAN TÜRETİLMİYOR, elle yazılı — `PAKETLER[].ad` değişince
   burası sessizce eskiyor. İlk sütun "Ücretsiz" idi, kartla birlikte
   "Deneme" oldu. */
const SUTUNLAR = [
  "Deneme",
  "SEO Danışmanlığı",
  "Yapay Zeka Danışmanlığı",
  "Kurumsal Danışmanlık",
  "Ajans Ortaklığı",
];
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
  { ad: "Öncesi ve sonrası", d: [false, false, true, true, true] },
  { ad: "AI motorlarında alıntılanma", d: [false, false, true, true, true] },
  { ad: "Daha geniş içerik kapsamı", d: [false, false, false, true, true] },
  { ad: "Öncelikli destek", d: [false, false, false, true, true] },
  { ad: "Çok kiracılı panel", d: [false, false, false, false, true] },
  { ad: "Ekip & roller", d: [false, false, false, false, true] },
  { ad: "White-label rapor", d: [false, false, false, false, true] },
];

function Fiyat({ ayl, yillik }: { ayl: number | null; yillik: boolean }) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  /* ⚠️ `once: false` DEĞİL: sayaç her kaydırışta baştan saymamalı, bir kez
     dolup orada kalmalı. `amount` düşük tutuldu (0,4) çünkü fiyat satırı
     kartın üst kısmında ve yüksek eşikte kart ekrana girse bile tetiklenmiyor. */
  const gorunur = useInView(ref, { once: true, amount: 0.4 });

  const sayi = ayl ?? 0;
  const hedef = Math.round(yillik ? (sayi * YIL_CARPAN) / 12 : sayi * AY_CARPAN);

  /* ⚠️⚠️ BAŞLANGIÇ DEĞERİ `reduce`'a BAĞLANAMAZ — `useMotionValue(reduce ?
     hedef : 0)` yazılmıştı ve bu SUNUCU/İSTEMCİ UYUŞMAZLIĞI üretiyor:
     `useReducedMotion()` sunucuda her zaman false (matchMedia yok), reduce
     açık bir istemcide true. Sunucu "₺0" basıp istemci "₺7.500" basınca
     React hydration hatası veriyor.
     Doğrusu: her iki tarafta da 0'dan başla, reduce'ta değeri EFFECT'te
     ata — effect yalnız istemcide çalışıyor. Bedeli tek karelik "₺0". */
  const mv = useMotionValue(0);
  /* ⚠️⚠️ ADIM 50, 100 DEĞİL. Sayarken yuvarlanıyor çünkü ham değer her karede
     altı basamağı birden değiştirip okunmaz bir titreşim üretiyor. Ama adım
     100 İKEN AYLIK %10 İNDİRİM YANLIŞ RAKAMDA BİTİYORDU: eski ₺7.500'lük
     kademede 6.750 / 100 = 67,5 → yuvarlanıp ₺6.800 basıyordu, yani sayfa
     ödenmeyecek bir fiyat gösteriyordu. Bugünkü altı hedef (9.000 · 13.500 ·
     18.000 · 8.000 · 12.000 · 16.000) 50'ye de 100'e de tam bölünüyor ama
     adımı 100'e ÇEVİRME: liste fiyatları değişince yine yarım yüzlük
     çıkabilir, 50 güvenli taraf.
     ⚠️ ORAN/FİYAT DEĞİŞTİRİRKEN BUNU DOĞRULA: yeni hedeflerin hepsi adıma tam
        bölünmeli, yoksa sayaç sessizce komşu rakamda durur. */
  const metin = useTransform(mv, (v) => TL(Math.round(v / 50) * 50));

  useEffect(() => {
    if (reduce) {
      mv.set(hedef);
      return;
    }
    if (!gorunur) return;
    const k = animate(mv, hedef, { duration: 0.75, ease: [0.22, 0.61, 0.36, 1] });
    return () => k.stop();
  }, [hedef, gorunur, mv, reduce]);

  const buyuk =
    "font-display text-[clamp(1.6rem,2.1vw,2rem)] leading-none font-bold tracking-tight";

  /* ⚠️ "Teklif" İDİ, "Özel fiyat" OLDU (kullanıcı kararı). Butondaki "Teklif
     al" AYNEN KALIYOR: rakamın yeri fiyatın NE OLDUĞUNU söylüyor (sana özel),
     buton NE YAPACAĞINI söylüyor (teklif iste). İkisini eşitleme.
     ⚠️ Diğer dördünden uzun bir metin: `buyuk` içindeki `clamp` üst sınırı
        2rem ve kart xl'de ~240px. Punto büyütürsen bu kartta taşar. */
  if (ayl === null) return <span className={buyuk}>Özel fiyat</span>;
  if (ayl === 0) return <span className={buyuk}>₺0</span>;

  /* ⚠️ `tabular-nums` ŞART: orantılı rakamlarda sayarken genişlik her karede
     değişiyor ve fiyatın yanındaki "/ay" sağa sola zıplıyor. */
  return (
    <motion.span ref={ref} className={`inline-block tabular-nums ${buyuk}`}>
      {metin}
    </motion.span>
  );
}

/* ⚠️⚠️ #fiyat YÜZEYİ `deep` DEĞİL `panel` — TEK RENK OLAYI DEĞİL, KADEME.
   Sorun sayfada renk azlığı değildi (Statement terrakota, Büyüme krem — iki
   güçlü olay var); sorun DAĞILIM: ikisi de %15-55 arasında sıkışmış, son %45
   (fiyat + SSS + iletişim) tek parça `deep` idi ve bölüm sınırları
   görünmüyordu.
   Yeni renk EKLENMEDİ; zaten tanımlı beş kademeli yüzey rampası
   (deep→bg→panel→raise→elev) kullanıldı — bölüm düzeyinde yalnız ikisi
   kullanılıyordu. `deep`ten `panel`e 15 basamak: bu oturumda 1-2 basamağın
   görünmez, 5-7'nin zar zor seçildiği ölçüldü, 15 net.
   ⚠️ NEDEN TAM BU BÖLÜM: son üçlü içinde sakinleşmesi GEREKMEYEN tek yer
      burası — karar anı. SSS ve iletişim denouement.
   ⚠️ Terrakotaya ya da yeni bir renge ÇEVİRME: Statement panelinin gücü
      sayfadaki tek renk olayı olmasından geliyor; ikincisi ikisini de
      zayıflatır.
   ⚠️ Kartlar `bg-panel` idi — bölüm de panel olunca kart/zemin ayrımı
      kalktı, kartlar `bg-raise`e çıkarıldı. */
export function Pricing() {
  const [yillik, setYillik] = useState(false);
  const lift = useHoverLift();
  const reduce = useReducedMotion();

  return (
    <section className="band bg-panel" id="fiyat" data-bolum="fiyat">
      <div className="wrap">
        <Reveal>
          {/* ⚠️⚠️ TİRE (—) KULLANMA. Metin bir kez kaldırılıp geri istendi ve
              kullanıcı tek şartı bu koydu: "sakın — şunu kullanma". İki cümle
              nokta ile ayrılıyor, kısa çizgi/uzun çizgi hiç geçmiyor.
              ⚠️ SİZ dili: sayfanın geri kalanı (SSS "alırsınız", iletişim
                 "Adınız") sizli. Eski metin senli idi ("ölç/seç/görürsün") ve
                 tek başına ayrı bir sesten geliyor gibi duruyordu. */}
          <SectionHead
            title="Fiyatlandırma"
            /* ⚠️ YALNIZ BU BÖLÜMDE 15px (varsayılan `text-lead` 17px). Kullanıcı
               "biraz küçült" dedi. Token'ı ya da SectionHead varsayılanını
               değiştirme — aynı bileşen yedi bölümde lede basıyor, hepsi
               birden küçülür. */
            ledeClass="text-[0.9375rem]"
            lede="Ücretsiz ölçün, sonra kapsamınıza göre paket seçin. Her pakette tüm rakiplerinizi görürsünüz."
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
              { et: "Aylık öde", v: false, ek: `ilk ${AY_INDIRIM_AY} ay %10 indirim` },
              { et: "Yıllık öde", v: true, ek: "%20 indirim" },
            ].map(({ et, v, ek }) => {
              const secili = yillik === v;
              return (
                <button
                  key={et}
                  type="button"
                  onClick={() => setYillik(v)}
                  aria-pressed={secili}
                  className={`relative cursor-pointer rounded-full px-3.5 py-2.5 text-sm font-semibold transition-colors duration-200 sm:px-5 ${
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
                    {/* ⚠️ MOBİLDE ROZET ALT SATIRDA, `block` İLE — bilinçli.
                        390px'te kap 342px, iki butona 167'şer düşüyor;
                        "Aylık öde" + "ilk 3 ay %10 indirim" tek satırda
                        ~249px istiyor. Sınıf yokken satır KENDİLİĞİNDEN
                        kırılıyordu ve "…%10 / indirim" diye ortasından
                        bölünüyordu — kaza gibi duruyordu. Şimdi kırılma
                        etiket ile rozet ARASINDA, ikisi de bütün kalıyor.
                        ⚠️ İki seçenekte de rozet var, yani ikisi de iki satır
                           → butonlar eşit yükseklikte. Birinin rozetini
                           kaldırırsan kayan hap yamuk oturur.
                        ⚠️ `sm:inline` OLMAZSA masaüstünde de alt satıra
                           düşer; oradaki yatay okuma kasıtlı. */}
                    {ek && (
                      <span
                        className={`block text-[0.7rem] sm:ml-1.5 sm:inline sm:text-sm ${
                          secili ? "text-[#b8481f]" : "text-ac"
                        }`}
                      >
                        {ek}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </Reveal>
        {/* ⚠️ "KDV HARİÇ" İDİ, "KDV dahil" OLDU VE RAKAMLAR AYNI KALDI —
            yani ₺7.500 artık müşterinin ödediği TOPLAM, net karşılığı
            ₺6.250 (%20 KDV). Alternatif okuma rakamları %20 büyütmekti
            (9.000 / 12.000 / 18.000); kullanıcının seçtiği yuvarlak fiyat
            noktalarını bozmamak için bu yol seçildi.
            ⚠️ Backend'e taşınırken `config/plans.js`teki tutarların da
               KDV DAHİL mi hariç mi olduğu netleşmeli: katalog bugün
               ₺2.990/₺9.990 yazıyor ve hangi taban olduğu belirsiz.
               Checkout KDV'yi bir kez daha eklerse müşteri iki kat öder. */}
        <Reveal className="mt-3 text-center">
          <p className="text-sm text-t3">Fiyatlara KDV dahildir</p>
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
                className={`relative flex h-full flex-col rounded-[var(--radius-card)] bg-raise p-5 ${
                  p.populer ? "border-2 border-ac-fill" : "border border-line"
                }`}
              >
                {/* ikon — lego merdiveni: kademe büyüdükçe tuğla sayısı artıyor
                    ⚠️ DOSYA ADLARI `plan-lego-*` (eskiden `plan-*`). ADI
                       DEĞİŞTİRMEDEN görseli değiştirirsen SAYFADA ESKİSİ
                       KALIR: Next `_next/image` çıktısını (src, genişlik,
                       kalite) anahtarıyla önbelleğe alıyor, aynı yola yeni
                       dosya koymak onu geçersiz kılmıyor. Bir kez yaşandı —
                       diskteki dosya yeniyken sayfa eskisini gösterdi ve
                       "ham dosyayı" doğrulamak da yanılttı, çünkü ham dosya
                       optimizasyon yolundan geçmiyor. Görsel değişince
                       DOSYA ADINI da değiştir. */}
                <Image
                  src={p.ikon}
                  alt=""
                  aria-hidden
                  width={512}
                  height={512}
                  className="size-14 shrink-0 object-contain"
                  sizes="56px"
                />

                {/* ⚠️⚠️ POPÜLER ROZETİ KARTIN SAĞ ÜSTÜNDE, BAŞLIK SATIRINDA
                    DEĞİL. Başlıkla aynı satırdaydı ve adlar uzayınca
                    (`flex-wrap`) alt satıra düşüyordu: popüler kartın başlık
                    bloğu 81px, diğerlerininki 54px oluyordu ve o kartın
                    fiyatı 28px aşağıda, beş kartın rakamları hizasız
                    kalıyordu (ölçüldü). Mutlak konumda rozet başlığın
                    yüksekliğini hiç etkilemiyor.
                    ⚠️ Kart kabında `relative` VAR, kaldırma — rozet o
                       olmadan sayfaya göre konumlanıp uçar.
                    ⚠️ İkon sol üstte, rozet sağ üstte; ikisi çakışmıyor.

                    ⚠️ BAŞLIK BLOĞU `min-h` İLE SABİT: "Yapay Zeka Danışmanlığı"
                       iki satır, "Deneme" tek satır. Ölçü olmazsa kısa
                       adlı kartlarda fiyat yukarı kayıyor. Ad değiştirirken
                       en uzun ad iki satırı AŞMAMALI, yoksa aynı hizasızlık
                       geri gelir. */}
                {p.populer && (
                  <span className="absolute top-4 right-4 rounded-full bg-ac-fill px-2 py-0.5 font-mono text-[0.62rem] font-bold tracking-[0.08em] text-white uppercase">
                    Popüler
                  </span>
                )}
                <div className="mt-4 flex min-h-[3.4rem] items-center">
                  <h3 className="text-h4">{p.ad}</h3>
                </div>

                {/* ⚠️ ÜSTÜ ÇİZİLİ LİSTE FİYATI — anahtardaki "%10/%20 indirim"
                    rozetinin karşılığı bu. Kaldırırsan rozet neye göre indirim
                    olduğunu söylemeyen bir iddiaya dönüşür.
                    ⚠️ Rakam DÖNEME GÖRE DEĞİŞMİYOR: liste iki durumda da aynı,
                       değişen ödenen fiyat. Buraya `yillik` sokma.
                    ⚠️ `min-h` boşken de yer tutuyor: Deneme ve Ajans
                       kartlarında çizili fiyat yok, ölçü olmazsa o iki kartın
                       büyük rakamı diğer üçünden yukarıda kalıyor.
                    ⚠️ `aria-hidden` DEĞİL: ekran okuyucu indirimli fiyatı
                       tek başına duyarsa listeyi hiç duymuyor. */}
                <p className="mt-3 min-h-[1.05rem] text-xs text-t3">
                  {p.ayl !== null && p.ayl > 0 && (
                    <s className="tabular-nums">{TL(p.ayl)}</s>
                  )}
                </p>

                <p className="mt-0.5 flex items-baseline gap-1">
                  <Fiyat ayl={p.ayl} yillik={yillik} />
                  {p.ayl !== null && p.ayl > 0 && <span className="text-xs text-t2">/ay</span>}
                </p>
                {/* ⚠️⚠️ AYLIKTA SÜREYİ BURASI SÖYLÜYOR — "Aylık faturalandırılır"
                    İDİ ve indirim süresiz sanılıyordu. Aylık %10 yalnız ilk
                    3 ay geçerli; büyük rakam ₺6.750 iken alt not sussa kart
                    4. aydan sonra ödenecek fiyatı gizlemiş olur. Üstü çizili
                    ₺7.500 tek başına YETMİYOR: o "eski fiyat" diye okunuyor,
                    "3 ay sonra geri döneceğin fiyat" diye değil.
                    ⚠️ YILLIKTA SÜRE YOK: %20 dönem boyunca geçerli, o yüzden
                       not yıllık toplamı yazıyor. İkisini aynı metne bağlama. */}
                <p className="mt-1.5 min-h-[1.1rem] text-xs text-t3">
                  {p.ayl === null
                    ? "Kapsama göre"
                    : p.ayl === 0
                      ? "Ödeme gerekmez"
                      : yillik
                        ? `Yıllık ${TL(p.ayl * YIL_CARPAN)}`
                        : `İlk ${AY_INDIRIM_AY} ay, sonra ${TL(p.ayl)}/ay`}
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
                {/* ⚠️ Teklif satırı butonun HEMEN ÜSTÜNDE: kartın vaadi, tıklama
                    kararının verildiği yerde okunuyor. `text-t1` bilerek —
                    üstündeki fiyat notu `text-t3`, ikisi aynı tonda olursa
                    teklif not gibi okunuyor.

                    ⚠️⚠️ YUVA HER KARTTA AYRILIYOR (`min-h`), yalnız Deneme'de
                       DOLU. Koşullu render denendi ve BUTON HİZASINI BOZDU:
                       ölçüldü, Deneme'nin butonu diğer dördünden 55px aşağı
                       düştü (kartlar grid'de eşit yükseklikte ama butonun yeri
                       ÜSTÜNDEKİ içerikten geliyor, kart yüksekliğinden değil).
                       Aynı desen fiyat notunda da var (`min-h-[1.1rem]`), aynı
                       sebeple.
                    ⚠️ `min-h` İKİ SATIRA GÖRE: kart 1400px'te ~180px genişliğe
                       düşüyor, 14px puntoda satır başına ~25 karakter, cümle 41
                       karakter. Metni uzatırsan üç satıra çıkar ve hiza yine
                       bozulur; uzatmadan önce ÖLÇ. */}
                <p className="mt-4 min-h-[2.4rem] text-sm leading-snug font-medium text-t1">
                  {p.teklif ?? ""}
                </p>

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
            ⚠️ SÜREKLİ AÇIK, aç-kapa butonu YOK — kullanıcı isteği ("detaylı
               karşılaştırma sürekli açık kalsın"). Önce varsayılan kapalı bir
               açılır bölümdü; gerekçesi "13 satır bölümü iki katına çıkarıyor"
               idi ve o gözlem hâlâ doğru, ama karar kullanıcının.
               Geri kapatılacaksa `useState` + `AnimatePresence` deseni git
               geçmişinde duruyor (bu commit'in ebeveyni).
            ⚠️ Tablo 6 sütun ve mobilde sığmıyor: `scroll-x` ile KENDİ İÇİNDE
               yatay kaydırılıyor. Sayfanın geri kalanında yatay taşma
               OLMAMALI; ölçüldü, taşma bu kabın içinde kalıyor. */}
        <Reveal className="scroll-x mt-12">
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
                        /* ⚠️ "YOK" GÖSTERGESİ EM DASH İDİ, ÇARPIYA ÇEVRİLDİ (08-07,
                           kullanıcı: "tüm yazılarda — bu olmasın"). Tabloda 25 hücre
                           bu göstergeyi kullanıyordu ve sayfadaki em dash'lerin
                           tamamı buradan geliyordu.
                           ⚠️ Renk `text-t3` KALDI: çarpı "kötü" diye bağırmasın, var
                              olan ✓ ile aynı sakinlikte dursun. `aria-label` zaten
                              "yok" diyor, ekran okuyucu için değişen bir şey yok. */
                        <span className="text-t3" aria-label="yok">
                          ✕
                        </span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </Reveal>
      </div>
    </section>
  );
}
