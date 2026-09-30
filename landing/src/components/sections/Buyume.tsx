"use client";

import { useEffect, useRef, useState } from "react";
import { useInView } from "motion/react";
import Image from "next/image";
import { Golge } from "@/components/ui/Golge";
import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import { useScrubSpring } from "@/lib/motion";
import { KITLELER } from "@/lib/kitleler";

/**
 * BÜYÜME — sayfanın TEK AYDINLIK bölümü. 0'dan yükselen ok + üç kitle.
 *
 * Kullanıcı tarifi: "aydınlık full screen bir şey gelsin, 0'dan yukarı çıkan bir
 * ok; 0-25 marka ve büyüme ekipleri (küçük işletme görseli), 25-60 içerik
 * ajansları (biraz daha büyük işletme), 60-100 kurucular ve KOBİ (gökdelen)."
 *
 * ⚠️ BU BÖLÜM ODAK'IN ÜSTÜNE BİNMİYOR — `-mt-[100svh]` BİLEREK YOK, GERİ EKLEME.
 *    Bir ara vardı; kullanıcı "kurttan sonraki şey onun üzerine gelmesin,
 *    şöyle bölünüyor" dedi. (Kesimin asıl sebebi Odak'ın dip maskesindeki bir
 *    hesap hatasıydı, notu orada; ama bindirmenin kendisi de istenmiyordu.)
 *    Artık sıradan bir bölüm gibi ARKADAN geliyor: Odak yukarı kayıp çıkıyor,
 *    bu giriyor.
 *
 * ⚠️ KARANLIK → AYDINLIK GEÇİŞİ: panel sayfa renginde (#1b1b1e) GELİYOR, ekranı
 *    tamamen kapladıktan SONRA kreme açılıyor. Doğrudan krem zeminle gelseydi
 *    Odak ile arasındaki ek yerinde sert bir yatay çizgi doğardı — aynı hata
 *    terrakota bölümünde dört kez yapıldı ve dördü de reddedildi (notlar
 *    Statement.tsx'te). Ek yeri görünürken iki taraf da #1b1b1e; bloom pin
 *    başladıktan sonra oluyor, yani ek yeri hiçbir zaman iki farklı rengi
 *    ayırmıyor. Bindirme kalktı diye bu sırayı bozma.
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

/* ⚠️ ARALIKLAR KULLANICININ VERDİĞİ ORANLAR — değiştirirken üçünün de
   toplamının 1 olduğuna dikkat et, yoksa arada boş kare oluşuyor.

   ⚠️ PİST UZUNLUĞU bilerek uzun. Kap 300svh iken pist 1800px'ti, yani AŞAMA
      BAŞINA 600px; kullanıcı "bu kısım çok hızlı geçiliyor" dedi ve kap
      400svh'ye çıkarıldı (pist 2700px, aşama başına ~900px, kaydırma
      hikâyelerinin doğal ritmi). Bugün kap `lg:h-[460svh]`: pist 360svh,
      900px ekranda 3240px.
      ⚠️⚠️ 2026-09-13 İSKELET PLANI "Kimlerle bölümünü yarıya indir" diyordu;
         YAPILMADI, bilerek, çünkü bu notla çelişiyor: pist yarıya inerse
         ilk kitlenin aralığı ~600px'ten ~300px'e düşer (hesap: 3240 ve
         1620px pist, `icerikP` ile), yani kullanıcının "çok hızlı" dediği
         mesafenin de altına. Kısaltmak istenirse önce kullanıcıya sor.
      ⚠️ YÜKSEKLİK `lg:` ile SINIRLANMAMALI (mobil dal gelmeden önceki ders).
         Bir ara yalnız `lg:h-[400svh]` yazılmıştı ve ÖLÇÜLDÜ: 1024px altında
         kap tam 100svh kalıyor, yani useScroll aralığı SIFIR uzunlukta
         oluyor, ilerleme tek karede 0'dan 1'e sıçrıyor ve bölüm MOBİLDE
         TAMAMEN BOŞ bir ekran olarak çiziliyordu. Bugün mobil ayrı dal
         (sabitlenme yok, 2026-08-24) ve masaüstü dalı yalnız 1024px ve
         üstünde basılıyor; `h-[320svh]` taban değeri pratikte uygulanmıyor,
         emniyet olarak duruyor.
      ⚠️ Bu bölüm zincirin SONUNCUSU, üstüne binen bir şey YOK; o yüzden
         PanelSonuc/Odak'taki gibi ilerlemeyi sıkıştırmaya gerek yok, pistin
         tamamı kullanılabiliyor. Sonradan bir bölüm bindirilirse o desen
         buraya da gerekir. */
/* ⚠️⚠️ BASLIK, METIN, GORSEL VE OLCEK ARTIK `lib/kitleler.ts`TEN
   (2026-10-01). Ayni uc cumle once bu dosyada, `Audiences.tsx`te ve maket
   bolumunde ayri ayri yaziliydi; kopyalardan biri (Audiences) 08-28
   yeniden adlandirmasini kacirdi ve hala eski basliklari tasiyor.
   Asagidaki gerekce yorumlari METINLERIN TARIHCESI, metnin kendisi degil:
   metni degistirecegin yer o dosya.
   ⚠️ `ara` ve `golge` BURADA KALIYOR, cunku ikisi de bu bolumun kaydirma
      sahnesine ait; maket bolumunde karsiliklari yok. */
const ASAMALAR = [
  {
    ara: [0, 0.25] as [number, number],
    /* ⚠️⚠️ 2026-08-28 ÜÇ AŞAMA DA YENİDEN ADLANDIRILDI (kullanıcı, PC tasarım
       geri bildirimi sayfa 7-9). Eskiler: "Marka ve büyüme ekipleri" /
       "İçerik ajansları" / "Kurucular ve KOBİ'ler".
       ⚠️ Sıra artık GÖRSELLE UYUŞUYOR ve bu tesadüf değil: görseller küçük
          dükkân (ölçek 0,52) → orta bina (0,74) → gökdelen (1,00) diye
          büyüyor. Eski adlandırma bu büyümeye karşılık gelmiyordu (ajans →
          KOBİ bir büyüme değil, tür değişimiydi); yenisi tam oturuyor:
          kuruluş aşaması → KOBİ → dev şirket.
       ⚠️ Görsel dosyaları ve ölçekler DEĞİŞMEDİ. */
    baslik: KITLELER[0].baslik,
    /* ⚠️ METİN 08-08'de KULLANICI TARAFINDAN DEĞİŞTİRİLDİ. Eskisi ihtiyacı
       varsayıyordu ("…bilmek, …kapatmak istiyorsunuz"); yenisi doğrudan eylem
       veriyor ve üç şeyi birden adlandırıyor: kim önerildi, rakip nerede önde,
       fırsat nerede.
       ⚠️ AYNI CÜMLE `Audiences.tsx`te de vardı; o dosya sayfada DEĞİL ama iki
          kopya ayrışmasın diye orası da güncellendi. */
    metin:
      /* ⚠️ 2026-08-28: kullanıcı "açıklamaya gerek bile yok, ama istersen
         kendin 1-2 cümle ekle, 'işletmenizi büyütmenizde yardımcı oluyoruz'
         falan yazabilirsin" dedi. Kısa tutuldu. */
      KITLELER[0].metin,
    gorsel: KITLELER[0].gorsel,
    olcek: KITLELER[0].olcek,
    /* alfa kutusu x %20,6-78,9 · dip y %75,5 → elips dipten YUKARI alındı */
    golge: { x: 49.8, y: 72.0, w: 68, oran: 0.2 },
  },
  {
    ara: [0.25, 0.6] as [number, number],
    /* ⚠️ "SEO ve içerik ajansları" İDİ, "SEO ve" ATILDI — kullanıcı isteği.
       Audiences.tsx'te eski hâli duruyor ama o dosya sayfada DEĞİL; geri
       açarsan başlığı buradakiyle eşitle. */
    baslik: KITLELER[1].baslik,
    /* ⚠️ METİN 08-08'de KULLANICI TARAFINDAN DEĞİŞTİRİLDİ. Eskisi ajansın
       ihtiyacını varsayıyordu ("…satmak ve …yönetmek istiyorsunuz"); yenisi
       doğrudan eylem veriyor.
       İKİ İDDİA NOTU ESKİDİ (2026-09-14 denetimi). Burada "fiyat tablosunda
          'Çok kiracılı panel' ve 'White-label rapor' satırları Ajans Ortaklığı
          sütununda işaretli" yazıyordu; o iki satır eski ajans metninin
          dayanağıydı. Bugün tabloda ikisi de yok: "Çok kiracılı panel"
          silindi (Ajans'a özel bir panel yok), "White-label rapor" da "Kendi
          markanızla paylaşılan rapor" oldu (`Pricing.tsx`, karşılaştırma
          tablosu satırları arasındaki "ÜÇ SATIR SİLİNDİ" notu). Şimdiki KOBİ
          metni bu satırlara dayanmıyor. Metni yeniden ajanslara çevirirsen
          dayanağı o nottan oku, silinen satırları anma.
       ⚠️ Aynı cümle sayfada olmayan `Audiences.tsx`te de vardı, o da güncellendi. */
    metin:
      KITLELER[1].metin,
    gorsel: KITLELER[1].gorsel,
    olcek: KITLELER[1].olcek,
    /* alfa kutusu x %23,4-76,2 · dip y %86,2 */
    golge: { x: 49.8, y: 82.8, w: 62, oran: 0.19 },
  },
  {
    ara: [0.6, 1] as [number, number],
    baslik: KITLELER[2].baslik,
    /* ⚠️ METİN 08-08'de KULLANICI TARAFINDAN DEĞİŞTİRİLDİ. Üç kitle metninin
       sonuncusu; hepsi artık "…istiyorsunuz" varsayımından eylem kipine geçti.
       ⚠️ "EKSİKLERİ BİZ BULALIM" HER KADEMEDE DOĞRU KALIYOR. Bu not bir tur
          boyunca yanlış gerekçe veriyordu: fiyat matrisinde "AI görünürlük
          ölçümü" satırının SEO Paketi sütununda ✗ olduğunu söylüyordu, oysa
          o hücre "Ayda 2" (08-14 ikinci turunda karar döndü: SEO pakette AI
          ölçümü VAR ama talep üzerine ve sınırlı).
          Kademeler arasındaki gerçek farklar matriste şunlar: "Otomatik AI
          taraması" (SEO sütununda yok), "Yapısal sinyal deploy" (Test et ve
          SEO sütunlarında yok) ve "Takip edilen rakip" sayısı (1/3/25).
          Buraya koşulsuz bir deploy vaadi EKLEME; iddiayı değiştirmeden önce
          `Pricing.tsx` → `MATRIS`e bak. */
    metin:
      KITLELER[2].metin,
    gorsel: KITLELER[2].gorsel,
    olcek: KITLELER[2].olcek,
    /* alfa kutusu x %34,7-66,0 · dip y %86,8 (kule + yanındaki küçük bina) */
    golge: { x: 50.3, y: 83.6, w: 42, oran: 0.22 },
  },
];

/* ——— GRAFİK OKU ———
   ⚠️ Düz dikey çizgi DEĞİL (kullanıcı: "grafik oku olur ya o tarz"). Yükselen
      zikzak bir büyüme eğrisi; kaydırdıkça çiziliyor ve ok başı ucu takip ediyor.
   ⚠️ Nokta dizisi burada SABİT ve ok başının konumu bundan ANALİTİK hesaplanıyor
      (getPointAtLength ile DOM'dan okunmuyor). Sebep: DOM ölçümü her karede
      layout okuması demek; bu sayfada kaydırma bütçesi 8,33ms ve o okumalar
      zorlanmış yerleşim üretir. Noktaları değiştirirsen uzunluklar otomatik
      yeniden hesaplanıyor, elle bir şey güncellemen gerekmiyor. */
const NOKTA: [number, number][] = [
  [4, 92],
  [36, 76],
  [64, 83],
  [98, 54],
  [128, 61],
  [162, 28],
  [193, 10],
];

const PARCA = NOKTA.slice(1).map((n, i) => {
  const [x0, y0] = NOKTA[i];
  const [x1, y1] = n;
  return Math.hypot(x1 - x0, y1 - y0);
});
const TOPLAM = PARCA.reduce((a, b) => a + b, 0);
const CIZGI = NOKTA.map(([x, y], i) => `${i ? "L" : "M"} ${x} ${y}`).join(" ");

/* ⚠️ Aşamalar ARASINDA yumuşak geçiş: her aşama kendi aralığının hemen
   öncesinde belirip hemen sonrasında sönüyor. Sert kesme denendi, aşama
   değişimi "slayt atlıyor" gibi okunuyordu.
   ⚠️ 0,06 İDİ, 0,035'E İNDİRİLDİ. Ölçüldü: 0,06'da çapraz sönüm 648px
      sürüyordu ve o boyunca İKİ BAŞLIK ÜST ÜSTE basılıyor, iki paragraf satır
      satır iç içe geçiyordu (aşamalar absolute, aynı yerde duruyorlar).
      0,035'te geçiş ~380px idi (o günkü pistte); bugünkü pistte hesap ~168px
      (2 × 0,035 × 0,74 × 3240). Hâlâ yumuşak ama okunacak kadar uzun değil.
      Daha da büyütürsen çakışma geri gelir. */
const PAY = 0.035;

function Asama({
  p,
  i,
}: {
  p: ReturnType<typeof useTransform<number, number>>;
  i: number;
}) {
  const a = ASAMALAR[i];
  const [bas, son] = a.ara;
  /* ⚠️ UÇLARDA TUTUŞ ŞART. İlk sürümde her aşama [0,1,1,0] ile yazılmıştı ve
     ÖLÇÜLDÜ: ilerleme 0'da ilk aşama 0,50 opaklıkta (aralığı bas-PAY = -0,06'dan
     başladığı için daha yolun yarısında), ilerleme 1'de son aşama 0,50'ye
     SÖNÜYORDU — bölüm biterken içerik yarı saydam kalıyordu.
     İlk aşama baştan TAM görünür, son aşama sona kadar TAM kalır. */
  const ilk = i === 0;
  const sonuncu = i === ASAMALAR.length - 1;
  const opacity = useTransform(
    p,
    [bas - PAY, bas + PAY, son - PAY, son + PAY],
    [ilk ? 1 : 0, 1, 1, sonuncu ? 1 : 0],
    { clamp: true },
  );
  const y = useTransform(p, [bas - PAY, bas + PAY], [ilk ? 0 : 26, 0], { clamp: true });
  return (
    <motion.div style={{ opacity, y }} className="absolute inset-x-0 top-0">
      <p className="font-mono text-xs font-bold tracking-[0.14em] uppercase" style={{ color: "#b8481f" }}>
        {String(i + 1).padStart(2, "0")} / 03
      </p>
      {/* ⚠️ `text-kart` (2026-09-13 tek başlık planı). Önce keyfi
          `clamp(1.6rem,3vw,2.5rem)` idi (1440px'te 40px) ve globals.css'teki
          "yeni clamp yazma" kuralının dışındaydı. Aşama başlığı bölüm başlığı
          (`text-bolum`, 56px) ile gövde arasında bir kart başlığı; `text-kart`
          1440px'te ~30px. Geri almak için eski keyfi değer. */}
      <h3
        className="mt-4 font-display text-kart leading-[1.15] font-semibold tracking-[-0.02em]"
        style={{ color: "#1f1a16" }}
      >
        {a.baslik}
      </h3>
      <p
        className="mt-4 max-w-[30rem] text-lead leading-relaxed"
        style={{ color: "#4a423b" }}
      >
        {a.metin}
      </p>
    </motion.div>
  );
}

function Bina({
  p,
  i,
}: {
  p: ReturnType<typeof useTransform<number, number>>;
  i: number;
}) {
  const a = ASAMALAR[i];
  const [bas, son] = a.ara;
  /* ⚠️ Uçlarda tutuş — gerekçe Asama bileşeninde yazılı. */
  const ilk = i === 0;
  const sonuncu = i === ASAMALAR.length - 1;
  const opacity = useTransform(
    p,
    [bas - PAY, bas + PAY, son - PAY, son + PAY],
    [ilk ? 1 : 0, 1, 1, sonuncu ? 1 : 0],
    { clamp: true },
  );
  /* Görsel kendi aşaması boyunca hafifçe yaklaşıyor — kullanıcı "zoom yapılır"
     dedi. Ölçek aşamadan aşamaya da büyüyor (0,52 → 0,74 → 1,00): küçük dükkân,
     orta bina, gökdelen. */
  const scale = useTransform(p, [bas - PAY, son + PAY], [a.olcek * 0.9, a.olcek * 1.06], {
    clamp: true,
  });
  return (
    <motion.div
      style={{ opacity, scale }}
      className="absolute inset-0 flex items-end justify-center will-change-transform"
    >
      {/* ⚠️ KARE SARMALAYICI ŞART: görsel 1024×1024 ve `h-full w-auto` ile
          basılıyor, yani kapladığı kutu kabın TAMAMI değil, yüksekliği kadar
          bir kare. Gölge yüzdeyle konumlandığı için o kareye göre
          hesaplanmalı; doğrudan kaba koyulursa yatayda kayıyor.
          ⚠️ Gölge görselden ÖNCE: bina onun üstüne binmeli.
          ⚠️⚠️ GEOMETRİ ALFA KUTUSUNDAN: merkez = kutunun yatay ORTASI,
             y = kutunun DİBİNDEN BİRAZ YUKARISI, genişlik kutu genişliğinden
             GENİŞ (~%115). Bu izometrik projeksiyonun gereği: en alçak piksel
             ön köşe, taban yüzeyi ondan geriye/yukarıya doğru uzanıyor —
             elipsin merkezi de o yüzden dibin üstünde olmalı ve elips
             binadan taşacak kadar geniş olmalı. Dibe ve dar konunca gölge
             binaya "yapışmış bir leke" gibi duruyor, zemine oturmuyor.
             İKİ YANLIŞ DENEME OLDU, tekrarlama:
               1) Alt %6'lık bant ölçüldü → merkez 5,5 puan sağa kaydı ve
                  genişlik yarı yarıya küçük çıktı (izometrik binada en alçak
                  nokta ÖN KÖŞE, ayak izini temsil etmiyor).
               2) Siluetin daralan alt kısmı "taban elması" sanıldı → elips
                  binanın DİBİNE değil, kaidesinin ORTASINA oturdu. O daralma
                  ayak izi değil, binanın kendi kaidesi.
          ⚠️ `guc` KREM zemine göre seçildi — bölümün zemini koyudan kreme
             animasyonlu geçiyor ama binalar ancak krem tarafta görünüyor
             (`icerikOpak` 0,19-0,27'de açılıyor, zemin 0,21'de krem oluyor). */}
      <div className="relative h-full aspect-square">
        <Golge x={a.golge.x} y={a.golge.y} w={a.golge.w} oran={a.golge.oran} guc={0.16} />
        <Image
          src={a.gorsel}
          alt=""
          width={1024}
          height={1024}
          className="h-full w-full object-contain"
          sizes="(max-width: 1024px) 60vw, 40vw"
        />
      </div>
    </motion.div>
  );
}

export function Buyume() {
  const kap = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();

  const { scrollYProgress: ham } = useScroll({
    target: kap,
    offset: ["start start", "end end"],
  });
  const p = useScrubSpring(
    ham,
    reduce
      ? { stiffness: 4000, damping: 200, restDelta: 0.0001 }
      : { stiffness: 130, damping: 30, restDelta: 0.0003 },
  );

  /* ⚠️ ZEMİN BLOOM'U HAM İLERLEMEDEN. Yaya bağlanırsa bindirme kenarı ekranın
     tepesindeyken zemin çoktan kremleşmiş olabiliyor ve tam da kaçınmak
     istediğimiz sert çizgi doğuyor. */
  /* ⚠️ ÜÇ NOKTALI ARALIK, İKİ DEĞİL — açık TUTUŞ noktasıyla. İki noktayla
     ([0, 0.12] → [KOYU, KREM]) yazılmıştı ve ÖLÇÜLDÜ: zemin %15'te kreme
     ulaşıp sonra geri kararıyordu (%40 rgb(175,173,169) · %75 rgb(89,88,88) ·
     %95 rgb(39,39,42)). Aynı tuzağa Statement.tsx'te de düşülmüştü, notu
     orada da var: clamp'e güvenme, tutuşu elle yaz. */
  /* ⚠️ ZEMİN ÖNCE KOYU BEKLİYOR, SONRA AÇILIYOR — dört noktalı.
     Kullanıcı: "o kısımda biraz daha boşluk yapsana, alt tarafa hızlıca açık
     renge geçmesin". Önce [0, 0,12] idi: sabitlenme başlar başlamaz krem
     gelmeye başlıyordu, yani başlığın durduğu koyu ekran bir anda dağılıyordu.
     Şimdi 0 → 0,10 arası KOYU tutuluyor (pin sonrası +324px, giriş 900px ile
     birlikte toplam ~1.224px koyu), açılma 0,10 → 0,21 arasında (356px).
     ⚠️ İlk sayıyı büyütürsen aşağıdaki `ICERIK_BAS`ı da büyüt, yoksa içerik
        hâlâ açılmakta olan zeminin üstüne biner. */
  const zemin = useTransform(ham, [0, 0.1, 0.21, 1], [KOYU, KOYU, KREM, KREM]);
  /* İçerik zemin döndükten SONRA giriyor; erken girerse koyu zeminde koyu
     metin bir an okunmaz oluyor.
     ⚠️⚠️ ÜÇ NOKTALI, VE `clamp: true` SENİ KURTARMAZ — bu satır iki noktalı
     yazılmıştı, clamp de vardı, YİNE DE BOZULDU. Ölçüldü: içerik %20'de 1,00'a
     çıkıp oradan DOĞRUSAL olarak sönüyordu — %50'de 0,63 · %80'de 0,25 ·
     %100'de 0,0002. Yani üçüncü kitle bloğu okunmuyordu ve bölüm bomboş krem
     bir ekranla bitiyordu.
     SEBEBİ: Motion, doğrudan scrollYProgress'e bağlı bu dönüşümü tarayıcının
     NATIVE ViewTimeline animasyonuna devrediyor. Kare noktaları yalnız 0,1 ve
     0,2'de olduğu için tarayıcı eksik %100 karesini elemanın TABAN stilinden
     (style="opacity:0") uyduruyor. `clamp` yalnız JS yolunda geçerli, native
     yolda YOK SAYILIYOR.
     Bu, sayfadaki ÜÇÜNCÜ tekrar (Statement.tsx ve bu dosyanın `zemin` satırı).
     Kaydırmaya bağlı HER useTransform'u açık tutuş noktasıyla yaz. */
  /* ⚠️ İÇERİK, BLOOM'UN KUYRUĞUYLA BİNDİRİLİYOR (0,19 < zeminin 0,21'i).
     Tam bloom'dan sonraya alınmıştı ve ÖLÇÜLDÜ: %17-23 arasında zemin çoktan
     kremleşmiş ama içerik henüz 0 — ~194px boyunca bomboş krem ekran. Şimdi
     içerik zemin son %20'sini alırken girmeye başlıyor, boşluk kapanıyor.
     ⚠️ Daha da öne çekme: koyu zeminde koyu metin bir an okunmaz oluyor
        (zaten bu satırın en baştaki gerekçesi buydu). */
  /* ⚠️⚠️ SIFIR NOKTASI ŞART, VE BU SATIR TAM O YÜZDEN İKİNCİ KEZ BOZULDU
     (09-01, kullanıcı ekran görüntüsüyle bildirdi). Yukarıdaki uzun not
     "native ViewTimeline eksik kareyi TABAN stilinden uyduruyor" diyor ve
     bitiş için üç nokta yazılmış; ama BAŞLANGIÇ için nokta konmamıştı.
     Sonuç aynı sınıftan: tarayıcı 0 ile 0,19 arasını da uydurdu.
     ÖLÇÜLDÜ (1440px, gerçek sayfa): ham=0'da içerik 0,89 · %5'te 0,63 ·
     %10'da 0,38 · %15'te 0,12 — yani opaklık AZALARAK geliyordu. Giriş
     başlığı (o anda opaklık 1) ile içerik katmanı ÜST ÜSTE biniyordu:
     "01 / 03" sayacı ve aşama metni başlığın arkasından okunuyordu.
     ⚠️ Düzeltme bitiş noktasına DOKUNMUYOR; yalnız başlangıcı açıkça
        tutuyor. Bu dosyada aynı hata artık üç kez çıktı (`zemin`, bu satır
        ve Statement.tsx); kaydırmaya bağlı HER `useTransform`u iki ucundan
        da tut. */
  const icerikOpak = useTransform(ham, [0, 0.19, 0.27, 1], [0, 0, 1, 1]);

  /* ⚠️⚠️ AŞAMA İLERLEMESİ GİRİŞTEN SONRA BAŞLIYOR — bu satır olmadan İLK
     KİTLE GÖRÜNMÜYOR. ASAMALAR'ın aralıkları 0'dan başlıyor ama pistin ilk
     çeyreği girişe (koyu bekleme + bloom + içeriğin açılması) gidiyor; ham
     ilerleme verilirse ilk aşama daha sarmalayıcı opaklaşmadan kendi
     aralığının sonuna geliyor.
     ÖLÇÜLDÜ (bu düzeltmeden ÖNCE, aşama başına gerçekten OKUNUR mesafe):
         310px · 930px · 1018px
     Yani birinci kitle üçüncünün üçte biri kadar bile duramıyordu; giriş
     uzatılınca tamamen kaybolacaktı.
     `icerikP`, girişten sonrasını 0-1'e yeniden yayıyor. Kullanıcının verdiği
     0-25 / 25-60 / 60-100 oranları AYNEN korunuyor, yalnız pistin geri
     kalanına oturuyor.
     ⚠️ Fonksiyonlu dönüşüm bilerek: kare dizisi verilseydi native
        ViewTimeline yoluna düşme riski vardı, fonksiyon her zaman JS'te
        çalışıyor.
     ⚠️ Ok da (çizim + ok başı) BUNU izliyor; `p`ye bağlı bırakılırsa içerik
        göründüğünde eğri çoktan dörtte bir çizilmiş oluyor. */
  const ICERIK_BAS = 0.26;
  const icerikP = useTransform(p, (v) =>
    Math.min(1, Math.max(0, (v - ICERIK_BAS) / (1 - ICERIK_BAS))),
  );

  /* ——— GİRİŞ BAŞLIĞI — KOYU EKRANDA ———
     Bölüm ekrana KOYU giriyor (yukarıdaki gerekçe: ek yeri görünmesin) ve pin
     başlayana kadar TAM BİR EKRAN boyunca bomboş kalıyordu. Kullanıcı: "kurt
     şeyinden sonra siyah ekran var ya, orada Kimlerle çalışıyoruz yazsın".
     ⚠️ Sabitlenme başlamadan `ham` HEP 0 (offset "start start"), yani başlık
        girişin tamamı boyunca tam opak. Sabit kapta ortalandığı için kap
        yukarı kaydıkça alttan yükselip pin anında tam ekran ortasına oturuyor.
     ⚠️ BLOOM BAŞLARKEN SÖNMÜŞ OLMALI. Zemin 0,10'a kadar KOYU duruyor, orada
        açılmaya başlıyor; başlık 0,07 → 0,10'da gidiyor, yani devir teslim
        tam açılmanın başladığı yerde. Yavaş sönerse AÇIK renkli metin açılan
        zeminin üstünde bir an okunmaz kalıyor (krem üstünde --color-t1 AA
        altı — bu dosyanın en üstündeki renk notu).
     ⚠️ Üç noktalı ve açık TUTUŞ'lu: iki nokta yazılırsa native ViewTimeline
        eksik kareyi taban stilinden uydurup başlığı geri getiriyor. Bu
        dosyada aynı tuzağa üç kez düşüldü.
     ⚠️ Gerçek `h2`: bölümün başlığı YOKTU, `h3`ler (aşama başlıkları) h2
        olmadan geliyordu. Sönse de belge planında duruyor, kaldırma. */
  const girisOpak = useTransform(ham, [0, 0.07, 0.1, 1], [1, 1, 0, 0]);

  /* ——— BÜYÜME ÇİZGİSİ ——— kaydırdıkça çiziliyor.
     ⚠️⚠️ OK BAŞI YOK VE SOLUK "HAYALET" EĞRİ DE YOK — ikisi de KALDIRILDI,
        geri ekleme. Kullanıcı: "oturmadı, oku kaldır sadece çizgi olsun ama
        çizginin hayaleti gözükmesin".
        Ok başı üç turda düzeltilmeye çalışıldı ve hiçbiri oturmadı; kayda
        değer olan SEBEPLERİ, çünkü aynı desen başka yerde de kurulabilir:
          · Açı köşelerde tek karede 40,6° sıçrıyordu (anlık segment teğeti).
          · Konum DOĞRU olduğu hâlde (ölçüldü: fark 0,00) ok delinmiş
            görünüyordu: üçgenin sivri burnu kenar yumuşatmayla solarken
            çizginin düz kesik ucunun köşeleri tam opak kalıp yanından
            taşıyordu (yalnız-çizgi x=401 · yalnız-ok-başı x=397).
          · Burun ileri alınınca bu sefer soluk eğrinin ucu üçgenin dışında
            kalıp açık renkli bir kama olarak çıkıyordu.
        Kalan tek öğe çizilen çizgi; `strokeLinecap="round"` ona geri döndü,
        artık altına saklanacak bir üçgen yok.
     ⚠️ Fonksiyonlu dönüşüm: kare dizisi verilseydi native ViewTimeline
        yoluna düşme riski vardı. */
  const cizim = useTransform(icerikP, (v) => TOPLAM * (1 - Math.min(1, Math.max(0, v))));

  const [asama, setAsama] = useState(0);

  /* ⚠️⚠️ MOBİLDE SABİTLENMİŞ HİKÂYE YOK (2026-08-24).
     ÖLÇÜLDÜ (iPhone 13): bölüm 2.125px = 2,5 EKRAN yer kaplıyordu ve bunun
     %69'u (1.461px) hiçbir şey göstermiyordu — sahne 664px'te sabit duruyor,
     kalan yükseklik yalnız üç aşamanın çapraz geçişini sürmek için ayrılmış
     kaydırma mesafesiydi. Bölümün TOPLAM metni 569 karakter.
     Mobilde üç kitle de AYNI ANDA görünür: kaydırmadan hangi üç kitleye
     hitap ettiğimiz okunuyor. Masaüstünde hikâye AYNEN duruyor.
     ⚠️ `masaustu` ilk render'da false, yani SSR MOBİL çıktı veriyor. Bilerek:
        Google mobil DOM'u indeksliyor ve o DOM'da üç kitle de düz metin. */
  const [masaustu, setMasaustu] = useState(false);
  useEffect(() => {
    const s = window.matchMedia("(min-width: 1024px)");
    const uygula = () => setMasaustu(s.matches);
    uygula();
    s.addEventListener("change", uygula);
    return () => s.removeEventListener("change", uygula);
  }, []);
  useEffect(() => {
    return icerikP.on("change", (v) => {
      setAsama(v < 0.25 ? 0 : v < 0.6 ? 1 : 2);
    });
  }, [icerikP]);

  /* ═══════════ MOBİL: ÜÇ KİTLE DE GÖRÜNÜR ═══════════
     ⚠️ Masaüstü dalına HİÇ dokunulmuyor; bu erken dönüş TÜM hook'lardan
        SONRA, o yüzden hook sırası bozulmuyor (React kuralı).
     ⚠️ `id` ve `aria-label` AYNI KALMALI: nav çapası ve erişilebilirlik adı
        onlara bakıyor. */
  if (!masaustu) {
    return (
      <section
        ref={kap}
        className="relative z-30 py-16"
        style={{ backgroundColor: KREM }}
        aria-label="Kimlerle çalışıyoruz"
        id="kimler"
      >
        <div className="wrap">
          {/* ETİKET DEĞİŞTİ (2026-09-14, ziyaretçi değerlendirmesi, sentez 4.9).
              "Elinize ne geçer" idi; altında kazanç değil kitle listesi durduğu
              için (ASAMALAR kartları, "01 / 03" numaralı üç aşama) etiketin
              sözü karşılıksız okunuyordu. Yeni etiket altındakini adlandırıyor.
              Sayı elle yazılı: ASAMALAR'a kart eklenirse burayı da değiştir.
              Sahne kısaltılmadı, yalnız etiket. Geri almak için "Elinize ne geçer". */}
          <p
            className="font-mono text-xs font-bold tracking-[0.14em] uppercase"
            style={{ color: "#8b8377" }}
          >
            Üç büyüme aşaması
          </p>
          {/* ⚠️ `text-bolum` (2026-09-13 tek bölüm başlığı ölçeği). Önce
              `text-bolum-2` idi: 390px'te fark 1px'in altında (28,9 → 28px),
              768px'te 36 → 30px; öteki bölüm başlıklarıyla aynı basamak.
              Geri almak için `text-bolum-2`. */}
          <h2
            className="mt-3 font-display text-bolum leading-[1.1] font-semibold tracking-[-0.028em] text-balance"
            style={{ color: "#1f1a16" }}
          >
            Kimlerle çalışıyoruz
          </h2>
          {/* ⚠️ Masaüstündeki giriş açıklamasının aynısı; iki dal aynı şeyi
              söylemeli, yoksa mobil ziyaretçi bu cümleyi hiç görmüyor. */}
          <p className="mt-3 text-lead leading-relaxed" style={{ color: "#4a423b" }}>
            Kuruluş aşamasındaki bir ekip de olsanız, dev bir şirket de
            olsanız fark etmez; hepsiyle çalışıyoruz.
          </p>

          {/* ——— YATAY RAY ———
              ⚠️ Dikey liste DEĞİL (2026-08-24 prototip kararı). Üç kitle bir
                 DİZİ; parmakla yana kaydırmak mobilin doğal hareketi ve üç
                 kart alt alta 1.269px yerine tek ekranda duruyor.
              ⚠️ `scroll-snap` ŞART: snap'siz rayda kart yarı yarıya kalıyor ve
                 hangisine baktığın belirsizleşiyor.
              ⚠️ Kart genişliği %80: sağdaki kartın KENARI görünüyor, yani
                 rayın kaydırılabilir olduğu kendiliğinden okunuyor. %100
                 verilirse kullanıcı yan kart olduğunu anlamıyor.
              ⚠️ Negatif marj + iç dolgu: ray kabın kenarından TAŞIYOR ama ilk
                 kart hizada başlıyor. `wrap`ın dolgusunu iptal etmeden ray
                 ekranın kenarına ulaşamıyor ve "kesilmiş" duruyor.
              ⚠️ Kaydırma çubuğu gizli ama kaydırma AÇIK; `overscroll-x-contain`
                 rayın sonunda sayfanın yatay zıplamasını kesiyor. */}
          <ul className="-mx-[var(--gutter)] mt-8 flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain px-[var(--gutter)] pb-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {ASAMALAR.map((a, i) => (
              <li key={i} className="w-[80%] shrink-0 snap-center">
                {/* ⚠️ Görsel `Bina`daki gibi ölçeklenmiyor: ölçek farkı
                    (0,52 → 0,74 → 1,00) hikâyenin BÜYÜME anlatısıydı,
                    üçü yan yana dururken küçük olan "daha az önemli"
                    gibi okunurdu. Hepsi aynı kutuda. */}
                <div className="relative h-32 w-full">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={a.gorsel}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-contain object-left"
                  />
                </div>
                <p
                  className="mt-4 font-mono text-xs font-bold tracking-[0.14em] uppercase"
                  style={{ color: "#b8481f" }}
                >
                  {String(i + 1).padStart(2, "0")} / 0{ASAMALAR.length}
                </p>
                <h3
                  className="mt-2 font-display text-h3 leading-[1.18] font-semibold tracking-[-0.02em]"
                  style={{ color: "#1f1a16" }}
                >
                  {a.baslik}
                </h3>
                <p className="mt-3 text-sm leading-relaxed" style={{ color: "#4a423b" }}>
                  {a.metin}
                </p>
              </li>
            ))}
          </ul>

          {/* ⚠️ Ray göstergesi: kaç kart olduğu rayın kendisinden okunmuyor.
              JS'siz tutuluyor, çünkü bu bölüm sunucu tarafında da doğru
              çalışmalı; kaydırmayla senkron bir gösterge istemci bileşeni
              gerektirirdi.
              ⚠️⚠️ METİN "01 &mdash; 03" İDİ, İKİ AYRI SEBEPLE DEĞİŞTİ:
                (1) uzun tire deponun açık kuralıyla yasak (görünen metinde
                    59 adet vardı, hepsi 08-28'de temizlendi);
                (2) "01 / 03" diye düzeltmek YANLIŞ olurdu: gösterge statik,
                    yani hangi kartta olursanız olun "1. karttasınız" derdi.
                    Kartın kendi numarası zaten kartın üstünde
                    ("01 / 03", `padStart` ile üretiliyor).
              ⚠️ Sayı `ASAMALAR.length`ten TÜRETİLİYOR: kart eklenirse burası
                 kendiliğinden doğru kalır.
              NOT (2026-09-14): TEK ŞABLON DİZESİ. Sayı ile metin ayrı JSX
                 parçasıyken kaynakta boşluk olduğu hâlde tarayıcıda metin
                 "3kart · yana kaydırın" ölçüldü (390px, yerel sunucu,
                 textContent; sunucu çıktısında sayı ile metin arasında yorum
                 düğümü vardı). Tek dize tek metin düğümü üretiyor. Geri ayrık
                 yazma. */}
          <p className="mt-3 text-center font-mono text-[0.6875rem] tracking-[0.14em]" style={{ color: "#8b8377" }}>
            {`${ASAMALAR.length} kart · yana kaydırın`}
          </p>
        </div>
      </section>
    );
  }

  return (
    <section
      ref={kap}
      className="relative z-30 h-[320svh] lg:h-[460svh]"
      aria-label="Kimlerle çalışıyoruz"
      id="kimler"
    >
      <motion.div
        style={{ backgroundColor: zemin }}
        className="sticky top-0 flex h-[100svh] items-center overflow-hidden"
      >{/* ⚠️ Başlık bileşeni dosyanın altında — `GirisBasligi` */}
        {/* koyu girişte duran başlık — gerekçe `girisOpak` yanında */}
        <motion.div
          style={{ opacity: girisOpak }}
          className="pointer-events-none absolute inset-0 flex items-center"
        >
          <div className="wrap w-full">
            <GirisBasligi reduce={!!reduce} />
            {/* ⚠️ 2026-08-28 (kullanıcı, sayfa 7): "Hemen altına açıklama,
                'Startup (kuruluş aşaması) - dev şirket farketmeksizin herkez
                ile çalışıyoruz.'"
                Cümle bu bölümün ÜÇ AŞAMASINI birden özetliyor: dizinin iki
                ucunu adlandırıp arayı "farketmeksizin" ile kapatıyor. */}
            {/* ⚠️⚠️ RENK KOYU ZEMİNE GÖRE (09-01). Burada `#4a423b` yazılıydı:
                krem zemin için doğru bir ton (8,73:1) ama bu paragraf
                `girisOpak` katmanında, yani ham 0-0,10 arasında görünüyor ve
                O ARALIKTA ZEMİN KOYU (`zemin` satırı: 0-0,1 KOYU).
                ÖLÇÜLDÜ: #4a423b üzerinde #1b1b1e = 1,75:1, eşik 4,5.
                Cümle ekranda vardı ama okunmuyordu.
                ⚠️ `--color-t2` seçildi (11,19:1): başlık `text-t1` kullanıyor,
                   paragraf onun bir kademe altında kalmalı ki hiyerarşi
                   korunsun. Aynı cümlenin MOBİL dalındaki kopyası krem zeminde
                   duruyor, orası `#4a423b` ile doğru; iki dal aynı metni
                   söylüyor ama aynı zemin üstünde durmuyorlar. */}
            <p className="mt-5 max-w-[42ch] text-lead leading-relaxed text-t2">
              Kuruluş aşamasındaki bir ekip de olsanız, dev bir şirket de
              olsanız fark etmez; hepsiyle çalışıyoruz.
            </p>
          </div>
        </motion.div>

        <motion.div style={{ opacity: icerikOpak }} className="wrap w-full">
          <div className="grid12 items-center gap-y-12">
            {/* ok + aşama metni */}
            <div className="col-span-full flex flex-col gap-10 lg:col-span-6">
              {/* ⚠️ Ok SVG, görsel değil: her ekranda keskin ve tek bayt
                  indirilmiyor. vector-effect ile çizgi kalınlığı ölçekten
                  bağımsız kalıyor. */}
              <svg
                viewBox="0 0 200 100"
                className="w-full max-w-[26rem] shrink-0 overflow-visible"
                aria-hidden
              >
                {/* taban ekseni + dikey eksen
                    NOT (2026-09-14): EKSENDEKİ "0" YAZISI KALDIRILDI (ziyaretçi
                    değerlendirmesi, sentez 4.8). Grafik dekoratif (aria-hidden,
                    arkasında veri yok) ama tek başına duran "0" onu ölçülmüş
                    bir veri gibi okutuyordu. İki eksen çizgisi ve eğri kaldı;
                    sahne boyu değişmedi. Geri almak için iki çizginin altına:
                    <text x="0" y="99" fill="#8b8377" fontSize="7"
                    fontFamily="ui-monospace, monospace">0</text> */}
                <line x1="4" y1="96" x2="196" y2="96" stroke="#ddd6c9" strokeWidth="1" />
                <line x1="4" y1="96" x2="4" y2="6" stroke="#ddd6c9" strokeWidth="1" />
                {/* ⚠️ SOLUK "HAYALET" EĞRİ BURADAYDI, KALDIRILDI — geri ekleme.
                    Tam yolu önceden gösteren `#e3ddd0` bir kopyaydı; kullanıcı
                    "çizginin hayaleti gözükmesin" dedi. Çizgi artık boşluğa
                    çiziliyor, nereye gittiğini önceden söylemiyor.
                    ⚠️ Ok başı da kaldırıldı; gerekçesi `cizim`in yanında yazılı.
                    ⚠️ `strokeLinecap="round"`: altına saklanacak üçgen kalmadığı
                       için çizginin ucu yine yuvarlak — çizilirken ucu sivri
                       kesik görünmüyor. */}
                {/* ⚠️⚠️ RENK TERRAKOTA KALIYOR, GERİ ALINDI (2026-09-09).
                    Aynı gün önce beyaz istendi; ÖLÇÜLDÜ ve söylendi: zemin
                    krem (#f4f1ea), beyaz çizgi orada neredeyse görünmez.
                    Kullanıcı koyu griyi (#1f1a16) seçti, canlıda görünce
                    "bu çizgiyi geri al" dedi. Yani bu bölümde terrakota
                    BİLEREK duruyor; sayfanın geri kalanı maviye/beyaza
                    geçerken buranın atlanmış olduğunu sanma. */}
                <motion.path
                  d={CIZGI}
                  stroke="#b8481f"
                  strokeWidth="2.5"
                  fill="none"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray={TOPLAM}
                  style={{ strokeDashoffset: cizim }}
                />
              </svg>

              <div className="relative min-h-[16rem] flex-1">
                {ASAMALAR.map((_, i) => (
                  <Asama key={i} p={icerikP} i={i} />
                ))}
              </div>
            </div>

            {/* binalar */}
            <div className="relative col-span-full h-[clamp(15rem,42vh,26rem)] lg:col-span-6">
              {ASAMALAR.map((_, i) => (
                <Bina key={i} p={icerikP} i={i} />
              ))}
            </div>
          </div>
        </motion.div>

        <p className="sr-only">
          Okami üç kitleyle çalışıyor: {ASAMALAR.map((a) => a.baslik).join(", ")}. Şu anki bölüm:{" "}
          {ASAMALAR[asama].baslik}.
        </p>
      </motion.div>
    </section>
  );
}

/* ——— GİRİŞ BAŞLIĞI ANİMASYONU ———
   Kullanıcı isteği (08-08): koyu ekranda duran "Kimlerle çalışıyoruz" öylece
   belirmesin, animasyonlu gelsin.

   ⚠️⚠️ TETİK `useInView`, `ham` DEĞİL. `ham` bölüm SABİTLENENE kadar 0 sabit
      duruyor (offset "start start"), yani giriş boyunca hiçbir bilgi vermiyor
      — ona bağlanırsa animasyon başlık ekranın ortasına oturduktan çok sonra,
      tam da sönmeye başladığı anda oynar. `useInView` bölüm ekrana girer
      girmez tetikleniyor, yani kelimeler yükselirken başlık hâlâ tam opak.

   ⚠️⚠️ `once: true`: kullanıcı yukarı kaydırıp geri dönünce tekrar oynamasın.
      Bu bölüm masaüstünde 460svh; giriş ekranı gidiş dönüşte birkaç kez
      görünüyor.

   ⚠️ ATA `opacity` İLE ÇARPIŞMIYOR: dıştaki `motion.div`in opaklığı `style`
      ile (MotionValue) sürülüyor, buradaki `animate` ise kendi elemanının
      opaklığı. CSS'te ikisi ÇARPILIYOR (giriş × çıkış), biri diğerini ezmiyor.
      Ata `animate={{opacity}}` KULLANSAYDI durum tersine dönerdi — motion
      varyantı çocuklara iner ve buradaki değeri ezerdi.

   ⚠️ `blur` bilerek küçük (6px): büyük değerlerde başlıkta kare düşüyor,
      filtre her karede yeniden rasterize ediliyor. Not 96px'lik başlık için
      yazılmıştı; başlık bugün `text-bolum` (1440px'te 56px).

   ⚠️ BOYUT `text-bolum` (2026-09-13, kullanıcının onayladığı "tek bölüm
      başlığı ölçeği" planı). Önce `text-h1` idi (1440px'te 76px) ve sayfanın
      en büyük bölüm başlığıydı; artık fiyat, SSS, masa ve süreç ile aynı
      basamak. Geri almak için `text-h1`.

   ⚠️ Reduce-motion'da kelimeler yerinde ve opak duruyor; hiçbir şey oynamıyor. */
function GirisBasligi({ reduce }: { reduce: boolean }) {
  const ref = useRef<HTMLHeadingElement>(null);
  const goruldu = useInView(ref, { once: true, amount: 0.4 });
  const KELIMELER = ["Kimlerle", "çalışıyoruz"];

  return (
    <h2
      ref={ref}
      className="max-w-[16ch] font-display text-bolum leading-[1.05] font-semibold tracking-[-0.03em] text-t1"
    >
      {/* ⚠️ Başlık `h2`nin İÇİNDE kelime kelime açılıyor; alt açıklama
          BAŞLIĞIN DIŞINDA, `GirisBasligi`i çağıran yerde (aşağıya bak).
          Buraya koymak `h2`nin içine paragraf gömmek olurdu. */}
      {KELIMELER.map((k, i) => (
        <motion.span
          key={k}
          className="inline-block will-change-transform"
          initial={reduce ? false : { opacity: 0, y: "0.4em", filter: "blur(6px)" }}
          animate={
            reduce || goruldu ? { opacity: 1, y: "0em", filter: "blur(0px)" } : undefined
          }
          transition={{ duration: 0.7, delay: i * 0.12, ease: [0.22, 0.61, 0.36, 1] }}
        >
          {k}
          {/* ⚠️ `inline-block` kelimeler arasındaki boşluğu yutuyor; açık yaz. */}
          {i < KELIMELER.length - 1 ? "\u00A0" : null}
        </motion.span>
      ))}
    </h2>
  );
}
