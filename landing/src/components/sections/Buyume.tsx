"use client";

import Image from "next/image";
import { motion, useReducedMotion } from "motion/react";

/**
 * BÜYÜME — sayfanın TEK AYDINLIK bölümü. Yükselen büyüme eğrisi + üç kitle.
 *
 * ⚠️⚠️ BU BÖLÜM TEK EKRAN. SABİTLEME (sticky/pin) YOK, KAYDIRMAYA BAĞLI
 *    ANİMASYON YOK, `-mt-[100svh]` YOK. Üçü de bilerek yok; geri ekleme.
 *    Tarihçe, çünkü üçü de tek tek denendi ve geri alındı:
 *      · `-mt-[100svh]` bindirmesi vardı → kullanıcı "kurttan sonraki şey
 *        onun üzerine gelmesin" dedi, kaldırıldı.
 *      · 400svh'lik sabitlenmiş üç aşamalı kurgu vardı → sayfanın %20'sini
 *        (3.600px) üç cümle için harcıyordu, tek ekrana indirildi.
 *      · Pisti kısaltmak ÇÖZÜM DEĞİLDİ: 300svh'te "bu kısım çok hızlı
 *        geçiliyor" şikâyeti gelmişti (bu yüzden 400'e çıkarılmıştı). Aynı üç
 *        aşamayı daha kısa piste sıkıştırmak o şikâyeti birebir geri getirirdi.
 *        Çözüm boyu değil BİÇİMİ değiştirmekti: üç kitle sırayla değil AYNI
 *        ANDA görünüyor, o zaman uzun piste gerek kalmıyor.
 *    Yan kazanç: bu dosyadaki "kaydırmaya bağlı useTransform'u açık tutuş
 *    noktasıyla yaz" tuzağının tamamı ortadan kalktı — o sınıf hata sayfada
 *    üç kez tekrarlanmıştı.
 *
 * ⚠️ KARANLIK → AYDINLIK GEÇİŞİ RAMPALARLA. Bölümün üstünde ve altında sayfa
 *    renginden (#1b1b1e) kreme giden birer gradyan var. Sebebi: sert yatay
 *    tonal çizgi bu sayfada dört kez denendi ve dördü de reddedildi (notlar
 *    Statement.tsx'te). Rampalar sayesinde ek yerinde iki taraf da #1b1b1e,
 *    krem ekranın ortasında açılıyor.
 *    ⚠️ ALT RAMPA YENİ VE GEREKLİ: eski sabitlenmiş sürümde bölüm krem biterken
 *       ScanChat koyu başlıyordu, yani ALTTA sert bir krem/koyu kesim vardı.
 *       Rampayı silersen o kesim geri gelir.
 *
 * ⚠️ RENKLER BURADA YEREL, token DEĞİL. globals.css'teki --color-t1/t2/t3 KOYU
 *    zemin için ayarlı; krem üstünde hepsi AA altında kalıyor. Bu bölüm sayfanın
 *    tek aydınlık yüzeyi olduğu için renkler burada sabit yazılı.
 *    ÖLÇÜLDÜ (krem #f4f1ea üstünde): başlık #1f1a16 → 14,8:1 · gövde #4a423b →
 *    7,4:1 · vurgu #b8481f → 4,6:1. ⚠️ Vurgu için #bf4d24 KULLANMA: krem
 *    üstünde 4,49:1 ile AA'nın altında kalıyor (ölçüm 08-01), #b8481f onun
 *    bir tık koyu kesimi.
 */

const KREM = "#f4f1ea";
const KOYU = "#1b1b1e";

/* ⚠️ `olcek` ARTIK BOY MERDİVENİ. Eskiden aşama aşama yaklaşan bir zoom
   değeriydi; şimdi üç görsel YAN YANA ve dibe hizalı duruyor, `olcek` her
   birinin sıra yüksekliğine oranı. Küçük dükkân → orta bina → gökdelen
   silüeti büyümeyi tek bakışta anlatan şey bu; sayı sırasını bozma. */
const ASAMALAR = [
  {
    baslik: "Marka ve büyüme ekipleri",
    metin:
      "Kendi kategorinizde AI'ın kimi andığını bilmek, rakibin önde olduğu yerleri kapatmak istiyorsunuz.",
    gorsel: "/img/buyume-1.webp",
    olcek: 0.52,
  },
  {
    baslik: "SEO ve içerik ajansları",
    metin:
      "GEO'yu yeni bir hizmet kalemi olarak müşterinize satmak ve birden çok müşteriyi tek yerden yönetmek istiyorsunuz.",
    gorsel: "/img/buyume-2.webp",
    olcek: 0.74,
  },
  {
    baslik: "Kurucular ve KOBİ'ler",
    metin:
      "Teknik ekibiniz yok; sitenizin AI'a hazır olmasını istiyorsunuz ama bunu kendiniz kurmak istemiyorsunuz.",
    gorsel: "/img/buyume-3.webp",
    olcek: 1,
  },
];

/* ——— GRAFİK OKU ———
   ⚠️ Düz dikey çizgi DEĞİL (kullanıcı: "grafik oku olur ya o tarz"). Yükselen
      zikzak bir büyüme eğrisi; binaların ARKASINDAN geçiyor ve ok başı sağ
      üstte duruyor.
   ⚠️ NOKTALAR GENİŞ ORANA GÖRE YAZILDI (viewBox 200x40 ≈ 5:1). Eski sürümde
      200x100'dü çünkü eğri kendi sütununda dikey duruyordu. Buradaki kutu
      görsel sırasının tamamı kadar geniş; eski noktaları kullanırsan SVG
      kendi genişliğinin yarısı kadar uzar ve sıra iki katına çıkar.
   ⚠️ preserveAspectRatio'ya DOKUNMA (varsayılan kalsın). `none` verilirse
      SVG kutuya yayılır ve ok başı ezilir — üçgen yamuğa döner. */
const NOKTA: [number, number][] = [
  [4, 36],
  [36, 30],
  [64, 32.5],
  [98, 21],
  [128, 24],
  [162, 11],
  [194, 4],
];

const PARCA = NOKTA.slice(1).map((n, i) => {
  const [x0, y0] = NOKTA[i];
  const [x1, y1] = n;
  return Math.hypot(x1 - x0, y1 - y0);
});
const TOPLAM = PARCA.reduce((a, b) => a + b, 0);
const CIZGI = NOKTA.map(([x, y], i) => `${i ? "L" : "M"} ${x} ${y}`).join(" ");

/* Ok başı eğrinin UCUNDA sabit — kaydırmaya bağlı değil, konumu bir kez
   hesaplanıyor. Son parçanın açısı ok başının yönü. */
const UC = NOKTA[NOKTA.length - 1];
const ONCEKI = NOKTA[NOKTA.length - 2];
const UC_ACI = (Math.atan2(UC[1] - ONCEKI[1], UC[0] - ONCEKI[0]) * 180) / Math.PI;

export function Buyume() {
  const reduce = useReducedMotion();

  /* ⚠️ GİRİŞTE BİR KEZ, `whileInView` + `once`. Kaydırmaya BAĞLI (scrub)
     DEĞİL: bölüm sabitlenmediği için scrub, ekrandan geçerken içeriği yarım
     bırakırdı. reduce-motion'da süre 0 — hareket yok ama içerik tam görünür
     (bu sayfada "reduce = gizle" hatası daha önce yapıldı). */
  const gir = (gecikme = 0) =>
    reduce
      ? { initial: { opacity: 1, y: 0 }, animate: { opacity: 1, y: 0 } }
      : ({
          initial: { opacity: 0, y: 18 },
          whileInView: { opacity: 1, y: 0 },
          viewport: { once: true, amount: 0.35 },
          transition: { duration: 0.55, delay: gecikme, ease: [0.22, 0.61, 0.36, 1] },
        } as const);

  return (
    <section
      className="relative overflow-hidden"
      style={{ backgroundColor: KREM }}
      aria-label="Kimlerle çalışıyoruz"
      id="kimler"
    >
      {/* ——— TONAL RAMPALAR — ikisi de ŞART, gerekçe dosya başında ———
          ⚠️ RAMPA YÜKSEKLİĞİ İLE ALTTAKİ `py` BİRLİKTE OYNAR, tek başına
             değiştirme: `py` HER ZAMAN rampadan büyük kalmalı. Küçülürse
             içeriğin tepesi rampanın koyu bölgesine girer ve krem üstüne
             ayarlı koyu metin okunmaz hâle gelir (#1f1a16 zaten AA'yı krem
             için geçiyor, koyu zeminde değil). Şu an masaüstünde 32vh rampa
             karşısında 52vh boşluk, yani 20vh emniyet payı var. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[20vh] lg:h-[32vh]"
        style={{ background: `linear-gradient(to bottom, ${KOYU}, transparent)` }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[20vh] lg:h-[32vh]"
        style={{ background: `linear-gradient(to top, ${KOYU}, transparent)` }}
      />

      {/* ⚠️ BOŞLUK BİLEREK BÜYÜK — bu, boşa harcanan yer değil GEÇİŞİN KENDİSİ.
          Bölüm bir ara tam olarak 929px'ti (≈1,03 ekran) ve kullanıcı "o kadar
          da kısa olmasın, geçiş olmalı" dedi. Sebebi ölçülebilir: kap ekrandan
          yalnız 29px uzunken hangi noktada durursan dur ekranda MUTLAKA bir
          rampa kalıyordu — krem hiçbir zaman tek başına oturmuyor, koyudan
          kreme geçiş tek karede olup bitmiş gibi okunuyordu.
          Şimdi kap ≈1,7 ekran: rampa giriyor, ekran tamamen kreme dönüyor,
          içerik geçiyor, rampa çıkıyor. `py`yi kısarsan o "oturma" anı gider.
          ⚠️ Yine de eski sabitlenmiş sürümün yarısından kısa (3.600 → ~1.530px)
             ve içinde kaydırmaya bağlı hiçbir animasyon yok. */}
      <div className="relative flex min-h-[100svh] flex-col justify-center py-[26vh] lg:py-[62vh]">
        <div className="wrap">
          <motion.div {...gir()}>
            <p
              className="font-mono text-xs font-bold tracking-[0.14em] uppercase"
              style={{ color: "#b8481f" }}
            >
              Kimlerle çalışıyoruz
            </p>
            <h2
              className="mt-4 max-w-[34rem] font-display text-h2 leading-[1.12] font-semibold tracking-[-0.02em]"
              style={{ color: "#1f1a16" }}
            >
              Okami üç kitleyle çalışıyor.
            </h2>
          </motion.div>

          {/* ——— GÖRSEL SIRASI: eğri arkada, binalar dibe hizalı ———
              ⚠️ Sıra YALNIZ lg'de. Altında görseller kartların içine iniyor,
                 çünkü 3 sütun telefonda okunmuyor. */}
          {/* ⚠️ SIRANIN YÜKSEKLİĞİNİ SVG VERİYOR, kaba `h-[...]` YAZMA.
              İlk sürümde kaba clamp'li bir yükseklik verilip görsellere
              `height: %` denmişti ve ÖLÇÜLDÜ: sıra 216px iken görseller
              173/246/333px çıkıyordu — yüzde, yüksekliği KESİN OLMAYAN bir
              kaba karşı çözülemeyip görselin kendi boyuna düşüyordu, en uzun
              bina 117px taşıp altındaki başlığın üstüne biniyordu.
              Şimdi SVG akışta duruyor (block, w-full) ve doğal oranından
              (200x40) yüksekliği kendi belirliyor; binalar onun üstüne mutlak
              konumlanıyor, yani kapları KESİN yükseklikli oluyor ve yüzdeler
              çözülüyor. Kaba yükseklik geri koyarsan taşma da geri gelir. */}
          <div className="relative mt-10 hidden lg:mt-14 lg:block">
            <svg viewBox="0 0 200 40" className="block w-full overflow-visible" aria-hidden>
              {/* taban ekseni + sıfır çizgisi — binalar tam bunun üstünde durur */}
              <line x1="4" y1="38" x2="196" y2="38" stroke="#ddd6c9" strokeWidth="0.4" />
              <text x="0" y="39.6" fill="#8b8377" fontSize="2.4" fontFamily="ui-monospace, monospace">
                0
              </text>
              {/* soluk tam eğri — nereye gidileceğini gösteriyor */}
              <path
                d={CIZGI}
                stroke="#e3ddd0"
                strokeWidth="0.8"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {/* çizilen kısım — bölüm görünüre girince bir kez çiziliyor */}
              <motion.path
                d={CIZGI}
                stroke="#b8481f"
                strokeWidth="0.8"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray={TOPLAM}
                initial={{ strokeDashoffset: reduce ? 0 : TOPLAM }}
                whileInView={{ strokeDashoffset: 0 }}
                viewport={{ once: true, amount: 0.35 }}
                transition={{ duration: reduce ? 0 : 1.4, ease: [0.33, 0.9, 0.4, 1] }}
              />
              {/* ok başı — eğrinin ucunda, çizim biterken beliriyor */}
              <motion.g
                initial={{ opacity: reduce ? 1 : 0 }}
                whileInView={{ opacity: 1 }}
                viewport={{ once: true, amount: 0.35 }}
                transition={{ duration: reduce ? 0 : 0.3, delay: reduce ? 0 : 1.15 }}
                style={{ x: UC[0], y: UC[1], rotate: UC_ACI }}
              >
                <path d="M 0 0 L -3.2 -1.9 L -3.2 1.9 Z" fill="#b8481f" />
              </motion.g>
            </svg>

            {/* binalar — tabanları eksene oturur (eksen viewBox'ta y=38/40 = %95,
                yani kutunun dibi %5 yukarıda), boyları merdiven gibi yükseliyor.
                ⚠️⚠️ GRID DEĞİL FLEX, BİLEREK — iki kez ısırdı, geri çevirme.
                   Grid kapta yükseklik KESİN olsa bile (top-0/bottom-%5 ile
                   216,6px) örtük SATIR içerikle boyutlanıyor; hücrenin
                   `height:100%`i satıra karşı çözülemeyip auto'ya düşüyor,
                   görselin `height:%`i de onun peşinden kendi doğal boyuna
                   gidiyor. ÖLÇÜLDÜ: kap 216,6px iken sarmalayıcı 332,6px,
                   görseller 173/246/333px, en uzunu 40px taşıp başlığın
                   üstüne biniyordu. `items-end`i kaldırmak YETMEDİ; sebep o
                   değil, satırın belirsizliğiydi.
                   Satır flex'te yok: kap kesin yükseklikli olduğu için
                   `h-full` doğrudan ona karşı çözülüyor.
                   Sütun genişliği `flex-1` + `gap-8` ile aşağıdaki metin
                   gridiyle (lg:grid-cols-3 lg:gap-8) birebir hizalı. */}
            <div className="absolute inset-x-0 top-0 bottom-[5%] flex items-end gap-8">
              {ASAMALAR.map((a, i) => (
                <motion.div
                  key={a.gorsel}
                  {...gir(0.15 + i * 0.12)}
                  className="flex h-full flex-1 items-end justify-center"
                >
                  <Image
                    src={a.gorsel}
                    alt=""
                    width={1024}
                    height={1024}
                    className="w-auto object-contain"
                    style={{ height: `${a.olcek * 100}%` }}
                    sizes="22vw"
                  />
                </motion.div>
              ))}
            </div>
          </div>

          {/* ——— ÜÇ KİTLE ——— */}
          <div className="mt-8 grid gap-10 lg:mt-9 lg:grid-cols-3 lg:gap-8">
            {ASAMALAR.map((a, i) => (
              <motion.div key={a.baslik} {...gir(0.2 + i * 0.12)}>
                {/* lg altında görsel kartın içinde — sıra ayrı çizilmiyor */}
                <Image
                  src={a.gorsel}
                  alt=""
                  width={1024}
                  height={1024}
                  className="mb-5 h-[clamp(6rem,16vh,9rem)] w-auto object-contain lg:hidden"
                  sizes="40vw"
                />
                <p
                  className="font-mono text-xs font-bold tracking-[0.14em] uppercase"
                  style={{ color: "#b8481f" }}
                >
                  {String(i + 1).padStart(2, "0")} / 03
                </p>
                <h3
                  className="mt-3 font-display text-[clamp(1.15rem,1.6vw,1.4rem)] leading-[1.2] font-semibold tracking-[-0.015em]"
                  style={{ color: "#1f1a16" }}
                >
                  {a.baslik}
                </h3>
                <p className="mt-3 text-lead leading-relaxed" style={{ color: "#4a423b" }}>
                  {a.metin}
                </p>
              </motion.div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
