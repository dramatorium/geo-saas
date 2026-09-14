"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  motion,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useTransform,
} from "motion/react";
import { useScrubSpring } from "@/lib/motion";
import { useVideoUyandirma } from "@/lib/videoUyandirma";

/**
 * BAĞLANTILAR VE ÇIKTILAR — tipografik sandviç + kaydırmaya bağlı 3B dizilim.
 *
 * Kullanıcı referansı: Tabasco'nun "IT WAS ONLY THE START / [ürün dizilimi] /
 * MEET THE EVOLUTION" düzeni. Mekaniği aynen alındı: küçük bir üst satır, dev
 * bir başlık, ortada ürünler, altta vurgu kutulu ikinci dev başlık.
 *
 * ⚠️⚠️ ÜÇ KART KALDIRILDI (başlık dahil) — kullanıcı isteği, geri ekleme.
 *    Soldan sağa üç obje HÂLÂ üç yeteneği temsil ediyor:
 *      1 sunucu modülü  → MCP sunucusu
 *      2 fiş/konnektör  → Search Console bağlantısı
 *      3 dosya yığını   → Keşif dosyaları
 *    Objelerin ADI alt sırada yazılı (UCLU) — kartlar gidince objeler
 *    isimsiz kalmıştı, kullanıcı "GERİSİ SİTENDE ÇALIŞIR" yerine üç adın
 *    yazılmasını isteyince o boşluk kapandı.
 *    ⚠️ Kartlarla birlikte giden ve BAŞKA HİÇBİR BÖLÜMDE BULUNMAYAN bilgiler
 *       (grep ile doğrulandı): `POST /mcp` + geo_audit aracı, üretilen
 *       dosyaların adı (llms.txt · ai-plugin.json · JSON-LD), Okami →
 *       Search Console → Senkron akışı, "tıklama · gösterim · ortalama sıra ·
 *       sorgu". Sayfada artık YETENEĞİN ADI var ama NASIL çalıştığı yok.
 *       Geri gerekirse git geçmişinde duruyor.
 *
 * ⚠️ VARLIK ZİNCİRİ (yeniden üretmen gerekirse):
 *      Higgsfield `nano_banana_pro` → üç kil obje, beyaz üstünde izole
 *      Tripo `tripo_h3_1_image_to_3d` → her biri GLB (gerçek geometri)
 *      three.js sahnesi + Chrome ile kare kare render → ffmpeg → mp4/webm
 *    Betikler scratchpad'de (render/sahne.html · render/cek.mjs).
 *    ⚠️ KAMERA HAREKETİ AI DEĞİL, DETERMİNİSTİK. Higgsfield'a video ürettirmek
 *       daha kısa yoldu ama üç obje arasında tutarlılık ve kamera kontrolü
 *       garanti değil; GLB'den render edince aynı kare her seferinde aynı.
 *
 * ⚠️ VİDEO OTOMATİK OYNAMIYOR, KAYDIRMAYA BAĞLI — hero fonu ve kurt bölümüyle
 *    aynı desen. Seek yönetimi de birebir oradan kopyalandı; `onSeeked` ve
 *    `onLoadedMetadata` satırlarını silme, gerekçeleri aşağıda.
 */

/* ⚠️ SIRA OBJE SIRASI — videodaki dizilim soldan sağa böyle. Değiştirirsen
   video yalan söyler. */
/* ⚠️ 2026-08-24: ÜÇ İSMİN ALTINA BİRER CÜMLE EKLENDİ.
   Bölüm mobilde 2,5 ekran yer kaplıyor ve toplam metni 99 KARAKTERDİ; üç
   isim ("MCP sunucusu" gibi) ziyaretçiye hiçbir şey söylemiyordu. Bölümün
   iddiası "panel sadece başlangıç" ama neyin başlangıcı olduğu yazmıyordu.
   ⚠️ ANİMASYONA DOKUNULMADI. Buradaki kaydırmayla sürülen video 08-11'de
      KULLANICI İSTEĞİYLE mobilde açıldı ("mobilde şu kısım var ya onu
      düzelt, animasyon olsun burada da") ve "mobilde ağır" gerekçesi
      ölçümle çürütülmüştü. Bu ekleme animasyonu değil BOŞLUĞU kapatıyor.
   ⚠️ SIRA OBJELERLE AYNI: sunucu modülü, fiş, dosya yığını. Sırayı
      bozarsan etiket yanlış objeyi gösterir. */
/* ⚠️⚠️ 2026-08-28 ÜÇÜ DE YENİDEN ADLANDIRILDI (kullanıcı, sayfa 10: "Çok
   teknik. Basitleştir"). Eskiler: "MCP sunucusu" · "Search Console
   bağlantısı" · "Keşif dosyaları".
   ⚠️ Üçü de PROTOKOL/DOSYA ADIYLA anılıyordu. Ziyaretçi "MCP" ya da
      "llms.txt" nedir bilmiyor; bilse zaten müşteri değil, geliştirici olurdu.
      Yeni adlar NE OLDUĞUNU değil NE İŞE YARADIĞINI söylüyor.
   ⚠️ Teknik adlar açıklama satırında PARANTEZ İÇİNDE duruyor: bilen kişi
      neyin kastedildiğini görebilsin, bilmeyen takılmasın.
   ⚠️ SIRA OBJELERLE AYNI OLMAK ZORUNDA (sunucu modülü, fiş, dosya yığını);
      sırayı bozarsan etiket yanlış objeyi gösterir ve videoyu yeniden render
      etmen gerekir. */
/* 2026-09-14: ÜÇ AÇIKLAMA KODA UYDURULDU (ziyaretçi değerlendirmesi 4.6 ve
   4.8, kurulum keşif raporunun 6. maddesi). SIRA ve objeler aynı; ilk
   maddenin adı değişti ama gösterdiği obje (sunucu modülü) aynı.
   Eskileri (geri almak için):
     1) "Yapay zekâya açık panel" / "Yapay zekâ araçları panelinize bağlanıp
        verinizi doğrudan okuyabiliyor (MCP)."
     2) "Google bağlantısı" / "Hangi sorularda göründüğünüz tahminle değil,
        Google'ın kendi verisiyle."
     3) "Sitenize yazılan tanıtım" / "Markanızı yapay zekâya tanıtan dosyalar
        sitenize kuruluyor; kod yazmıyorsunuz."
   NEDEN:
     1) YANLIŞTI. MCP ucu kimliksiz; tek aracı herkese açık bir sayfanın
        hazırlık taraması ve hiçbir şey kaydetmiyor, hesap ya da panel verisi
        okumuyor (services/mcp/server.js:17-21, routes/mcp.js:12-22).
     2) İzin kapsamını söylemiyordu; bağlantı yalnız okuma izni istiyor
        (services/gsc/oauth.js:16-17).
     3) İki yerde fazlaydı. Ücretsizde kapalı (config/plans.js:218; eklenti
        indirme routes/edge.js:39, çıktı sunumu controllers/edgeController.js:66)
        ve Cloudflare yolu müşterinin kendi hesabında komut çalıştırmasını
        istiyor (panel/04-injector.js:48-57). "Kaldırınca yayından kalkar":
        eklentide her çıktı etkinlik kapısında
        (wp-plugin/geo-saas-injector/geo-saas-injector.php:168, :795,
        :875-877); Cloudflare'de eklemeyi sitenin önündeki betik yapıyor
        (panel/04-injector.js:169), betik kaldırılınca ekleme de durur.
        DENENDİ VE ELENDİ: "eklentiyi kapatınca". Cloudflare yolunu
        kapsamıyordu; "kaldırınca" ikisini de kapsıyor.
   Ayrıntı (parolalar, izinler, geri alma) SSS'te: lib/sss.ts,
   "satin-alma-siteme-ne-kuruluyor". Burada kısa kalıyor.
   "Asistanlara açık tarama" ziyaretçi için zayıf bir özellik; kaldırmak
   videonun yeniden üretilmesini istiyor (üç obje, üç madde), bu tur yalnız
   düzeltildi.
   ÖLÇÜM (2026-09-14, next dev, Chromium; gerçek iPhone değil): metinler
   23, 25 ve 36 karakter uzadı ama masaüstünde 1440x900 ve 1024x768'de üç
   açıklama da 4 satırda kaldı (85px), video kutusu değişmedi (478 ve 398px),
   liste altı aynı (846 ve 722px). 390x844 mobil yapışkan kartta üçü de 3
   satır, kart 191px (öncekiyle aynı); yığın anında kart üstleri 65, 69, 85.
   Yatay taşma üç genişlikte de 0. */
const UCLU: { ad: string; not: string }[] = [
  { ad: "Asistanlara açık tarama", not: "Yapay zekâ asistanları, bir sayfanın yapay zekâya hazırlığını Okami'ye bağlanıp taratabiliyor (MCP)." },
  { ad: "Google bağlantısı", not: "Hangi Google aramalarında göründüğünüz, Search Console'un kendi verisiyle; yalnız okuma izniyle." },
  { ad: "Sitenize yazılan tanıtım", not: "Ücretli paketlerde tanıtım bilgileri WordPress eklentisi ya da Cloudflare ile eklenir; kaldırınca yayından kalkar." },
];

/* Tek isim: kendi sırası gelince beliriyor, altındaki terrakota şerit
   soldan sağa çiziliyor.
   ⚠️ ŞERİT TERRAKOTA KALIYOR, DENENDİ VE GERİ ALINDI (2026-09-09): sayfanın
      geri kalanı "bağlantı beyaz, kontrol mavi" kuralına geçerken bu üç şerit
      de maviye çevrilmişti, kullanıcı canlıda görüp "terrakota olsun" dedi.
      Yani burası atlanmış değil, BİLEREK turuncu. Aynı gün büyüme grafiğinin
      çizgisi de aynı şekilde geri alındı. */
function Isim({
  p,
  i,
  ad,
  not,
}: {
  p: ReturnType<typeof useTransform<number, number>>;
  i: number;
  ad: string;
  not: string;
}) {
  /* ⚠️ Açık TUTUŞ noktalı (son değer tekrar ediyor), bu dosyanın kuralı. */
  /* ⚠️⚠️ ARALIKLAR 2026-09-13'TE PİST KISALINCA YENİDEN HESAPLANDI (gerekçe
     `Sahne` içindeki masaüstü kabında). İsimlerin svh cinsinden HIZI korundu,
     yalnız başlangıçları öne çekildi:
       eski, pist 260svh: bas 0,5 + i × 0,1; görünme [bas, bas + 0,08];
                          şerit [bas + 0,04, bas + 0,16]
       yeni, pist 160svh: bas 0,25 + i × 0,1625; görünme [bas, bas + 0,13];
                          şerit [bas + 0,065, bas + 0,26]
     Sağlama: 0,08 × 260 = 0,13 × 160 = 20,8svh (görünme); 0,1 × 260 =
     0,1625 × 160 = 26svh (isimler arası); 0,12 × 260 = 0,195 × 160 = 31,2svh
     (şerit). Son şerit p 0,835'te bitiyor. Geri almak için "eski" satırı. */
  const bas = 0.25 + i * 0.1625;
  const opacity = useTransform(p, [bas, bas + 0.13, 1], [0, 1, 1]);
  const y = useTransform(p, [bas, bas + 0.13, 1], [14, 0, 0]);
  const seritEn = useTransform(p, [bas + 0.065, bas + 0.26, 1], ["0%", "100%", "100%"]);
  return (
    <motion.li style={{ opacity, y }} className="relative">
      <span className="block font-mono text-[0.65rem] font-bold tracking-[0.24em] text-t3">
        {String(i + 1).padStart(2, "0")}
      </span>
      {/* ⚠️ `min-h` iki satırlık: "Search Console bağlantısı" (o günkü ad)
          tek satıra sığmıyor ve alt şeridi diğer ikisinden aşağı düşüyordu.
          Sabit yükseklik üç şeridi aynı hizada tutuyor.
          ⚠️ BÜYÜK HARF YOK (2026-09-13, tek başlık planı): adlar kaynakta
             zaten cümle düzeninde, `uppercase` sınıfı kalktı. Altındaki
             açıklama satırının `normal-case` sınıfı da işlevsiz kaldığı için
             kalktı. Geri almak için buraya ve mobil karttaki ada `uppercase`. */}
      <span className="mt-2 flex min-h-[2.3em] items-start justify-center font-display text-kart-s leading-[1.15] font-semibold tracking-[-0.02em] text-t1">
        {ad}
      </span>
      {/* ⚠️ Açıklama ADIN ALTINDA, şeridin ÜSTÜNDE. Şerit `absolute` değil
          akışta olsaydı bu ekleme üç şeridin hizasını bozardı; şerit mutlak
          konumlu olduğu için hiza korunuyor (yukarıdaki nota bak).
          ⚠️ Satır uzunluğu: mobilde 34ch, `sm:` üstünde 26ch. 24ch denendi ve
             ÖLÇÜLDÜ — 342px'lik mobil sütunda 190px'e denk geliyor, yani
             cümle dört kısa satıra bölünüyordu. Üç sütuna geçince kolon
             daraldığı için orada 26ch doğru. */}
      <span className="mx-auto mt-2 block max-w-[34ch] text-mini leading-relaxed text-t3 sm:max-w-[26ch]">
        {not}
      </span>
      {/* ⚠️ Şerit `width` ile çiziliyor ama kap `inline-block` DEĞİL blok:
          metnin altında tam sütun genişliğinde duruyor, yerleşim tetiklemiyor
          çünkü mutlak konumlu. */}
      <motion.span
        aria-hidden
        style={{ width: seritEn }}
        className="mx-auto mt-3 block h-[3px] rounded-full bg-[#bf4d24]"
      />
    </motion.li>
  );
}

/* ——— SAHNE ——— */
function Sahne() {
  const kap = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const reduce = useReducedMotion();
  const [masaustu, setMasaustu] = useState(false);

  /* ——— KLİBİ GÖRÜNÜRLÜĞE BAĞLA (08-09) ———
     ⚠️⚠️ ÖLÇÜLMÜŞ KUSUR: bu video sayfanın **20. ekranında** (y=17614) ama
        `baglanti.webm` (302 KB) + afişi ana sayfa açılır açılmaz, HİÇ
        kaydırmadan iniyordu (canlıda scrollY=0'da ölçüldü).
     ⚠️ Aynı kusur sınıfı sitede ÜÇÜNCÜ kez çıktı — `KurtKlip` ve `Odak`taki
        kurt da böyleydi. Yeni bir kaydırmayla sürülen video eklerken bunu
        BAŞTAN kur; `preload` ayarı tek başına yetmiyor.
     ⚠️ `preload="none"` ÇÖZÜM DEĞİL: kare sürmenin akıcılığı için `auto`
        şart. Geciken şey `<source>` ve `poster` — ikisi de basılmadan
        tarayıcının indireceği bir şey yok. `poster`ı unutma: `<video poster>`
        erken indiriliyor ve `preload` onu kapsamıyor.
     ⚠️ `rootMargin` bir ekran: kullanıcı bölüme varmadan tamponlansın. */
  const [yakin, setYakin] = useState(false);
  useEffect(() => {
    const el = kap.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setYakin(true);
      return;
    }
    const g = new IntersectionObserver(
      (girdiler) => {
        if (girdiler.some((x) => x.isIntersecting)) {
          setYakin(true);
          g.disconnect();
        }
      },
      { rootMargin: "100% 0px" },
    );
    g.observe(el);
    return () => g.disconnect();
  }, []);

  /* ⚠️ Bu etki `setGenis(window.innerWidth)` yapıyordu ve `genis` HİÇ
     OKUNMUYORDU — yazılan ama kullanılmayan bir durum. Dinleyici hazır
     olduğu için ikinci bir `matchMedia` eklemek yerine bu yeniden
     kullanıldı; sayfada tek bir resize dinleyicisi kalıyor. */
  useEffect(() => {
    const olc = () => setMasaustu(window.innerWidth >= 1024);
    olc();
    window.addEventListener("resize", olc);
    return () => window.removeEventListener("resize", olc);
  }, []);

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

  /* ⚠️ HER ARALIK AÇIK TUTUŞ NOKTALI (son değer tekrar ediyor). İki noktalı
     yazılırsa Motion bunu tarayıcının native ViewTimeline'ına devrediyor ve
     eksik %100 karesini elemanın taban stilinden uyduruyor — bu sayfada aynı
     tuzağa dört kez düşüldü (Statement, Buyume ×2, Odak). */
  /* ⚠️⚠️ ÜST BLOK KAYDIRMAYA BAĞLI DEĞİL, `whileInView` — ve bu bilerek.
     Önce `useTransform(p, [0, 0.08, 1], [0, 1, 1])` yazılmıştı: sabitlenme
     başlamadan ilerleme HEP 0 olduğu için bölüme girerken başlık da 0
     opaklıkta kalıyordu ve ekran BOMBOŞ görünüyordu. Kullanıcı bunu düz koyu
     bir ekran görüntüsüyle bildirdi ("göremedim").
     Aynı hata Buyume'de de yapılmıştı; oradaki ders: bir bölümün GİRİŞİNDE
     görünmesi gereken şeyi sabitlenme ilerlemesine bağlama. */
  /* ⚠️⚠️ MOBİLDE ANİMASYON YOK (2026-08-25, kullanıcı: "mobilde şuranın
     animasyonu olmasın").
     ⚠️ BU, 08-11 KARARININ GERİ ALINMASI. O gün kullanıcı tam tersini
        istemişti ("mobilde şu kısım var ya onu düzelt, animasyon olsun burada
        da") ve "mobilde ağır" gerekçesi ölçümle çürütülmüştü. Karar yine
        kullanıcının; gerekçe ağırlık değil, mobilde bu hareketin bir şey
        katmaması.
     ⚠️ VİDEOYU KAPATMAK TEK BAŞINA YETMEZ: kaydırmaya bağlı `p` bu bölümde
        ÜÇ şeyi birden sürüyor (video karesi, üç ismin girişi, alt bloğun
        opaklığı). Yalnız videoyu kapatsaydım geriye BOŞ bir KAYDIRMA pisti
        (o gün mobilde kap 250svh idi) ve hiç görünmeyen isimler kalırdı. O
        yüzden mobil tamamen ayrı bir dal: normal akış, sabitlenme yok, her
        şey görünür.
     ⚠️ Bayrak ilk render'da false → SSR MOBİL çıktı veriyor. Bilerek: Google
        mobil DOM'u indeksliyor ve orada üç isim de düz metin. */
  /* ⚠️ 2026-09-13: [0.5, 0.62, 1] idi; pist kısalınca [0.25, 0.445, 1] oldu.
     Süre aynı: 0,12 × 260svh = 0,195 × 160svh = 31,2svh. Gerekçe masaüstü
     kabında. */
  const altOpak = useTransform(p, [0.25, 0.445, 1], [0, 1, 1]);
  const altY = useTransform(p, [0.25, 0.445, 1], [26, 0, 0]);

  /* ⚠️ VİDEO SEEK YÖNETİMİ — HeroFon/Odak ile birebir aynı, kopyalarken
     eksiltme. Kare bazlı ayıklama + aynı anda TEK uçuşta seek + 400ms emniyet
     supabı. `onSeeked` olmazsa video saniyede ~2,5 kare oynuyor ve kullanıcı
     bunu "video kasıyor" diye bildiriyor (ölçüldü: 121 karenin yalnız 8'i
     sunuluyordu).
     ⚠️ KARE HIZI (2026-09-13): pist 160svh'ye kısaldı. 121 kare (ffprobe:
        24 fps, 5,04 sn) 900px ekranda 2340px yerine 1440px'e yayılıyor, yani
        kare başına ~19,5px yerine ~12px (hesap). Aynı kaydırma hızında tek
        uçuşlu seek daha çok kare atlıyor; bu bilerek kabul edildi. */
  const FPS = 24;
  const sonKare = useRef(-1);
  const hedef = useRef<number | null>(null);
  const mesgul = useRef(false);
  const basladi = useRef(0);
  const uygula = () => {
    const v = video.current;
    if (!v || hedef.current === null) return;
    if (mesgul.current && performance.now() - basladi.current < 400) return;
    const t = hedef.current;
    hedef.current = null;
    mesgul.current = true;
    basladi.current = performance.now();
    v.currentTime = t;
  };
  /* ⚠️ Meta veri gelince ilk kareyi bir kez sür: sayfa bu bölümün ortasında
     yenilenirse ilerleme değişmediği için tek bir seek bile doğmuyor ve video
     0. karede donuyor. */
  /* ⚠️⚠️ iOS SAFARI KAPISI — gerekçenin tamamı `lib/videoUyandirma.ts`te.
     WebKit oynatılmamış videoda seek edilen kareyi boyamıyor, ama seek
     `poster`ı kaldırdığı için afiş de gidiyor. Bu bölüm 08-11'de mobile
     açılmıştı ve ölçüm hâlâ afişi gösteriyordu; sebep buydu. Video bir kez
     uyandırılmadan `currentTime`e DOKUNULMUYOR. */
  /* ⚠️⚠️ `masaustu` BU KOŞULDA ŞART — GERİLEME DÜZELTMESİ (2026-08-25).
     Mobil dal eklendiğinde `masaustu` İLK RENDER'DA false, yani ilk ağaçta
     `<video>` HİÇ YOK. Kancanın etkisi `[video, etkin]`e bağlı ve gövdesi
     `if (!v) return` ile çıkıyor: `etkin` zaten true olmuşsa video sonradan
     mount olduğunda bağımlılıklar DEĞİŞMEDİĞİ için etki bir daha koşmuyor ve
     WebKit uyandırması hiç yapılmıyor.
     ÖLÇÜLDÜ (WebKit 1440x900, `#baglanti`): eski sürümde `currentTime`
     1,77 → 3,48 ilerliyordu, mobil dal eklendikten sonra 0,02'de TAKILI
     kalıyordu — Safari'de sahne boş bir kutu olarak görünüyordu.
     `masaustu` koşula girince `etkin` false→true geçişi video mount olduktan
     SONRA oluyor, etki yeniden koşuyor.
     ⚠️ Chromium bu kusuru GÖSTERMİYOR (orada kare sürme uyandırmaya bağlı
        değil). Bu dosyada video davranışını WebKit'te ölç. */
  const { durum, hazir } = useVideoUyandirma(video, masaustu && !reduce && yakin);

  const ilkKareyiSur = useCallback(() => {
    const el = video.current;
    if (!el || !el.duration || Number.isNaN(el.duration)) return;
    if (!hazir.current) return;
    const kare = Math.round(Math.min(1, Math.max(0, p.get())) * (el.duration * FPS - 1));
    sonKare.current = kare;
    el.currentTime = (kare + 0.5) / FPS;
  }, [hazir, p]);

  /* ⚠️ Uyanma asenkron: `onLoadedMetadata` uyanmadan önce gelirse yukarıdaki
     kapı dönüyor ve video 0. karede kalıyor. Bağımlılık `durum`, `hazir.current`
     değil — ref değişimi render tetiklemez. */
  useEffect(() => {
    if (durum !== "hazir") return;
    ilkKareyiSur();
  }, [ilkKareyiSur, durum]);

  useMotionValueEvent(p, "change", (v) => {
    const el = video.current;
    if (!el || !el.duration || Number.isNaN(el.duration)) return;
    if (!hazir.current) return;
    const kare = Math.round(Math.min(1, Math.max(0, v)) * (el.duration * FPS - 1));
    if (kare === sonKare.current) return;
    sonKare.current = kare;
    hedef.current = (kare + 0.5) / FPS;
    uygula();
  });

  /* ⚠️⚠️ 08-11: MOBİLDE DE VİDEO AÇILDI (kullanıcı: "mobilde şu kısım var ya
     onu düzelt, animasyon olsun burada da"). Eskiden 1024px altında yalnız
     `baglanti-afis.webp` gösteriliyordu.
     Eski gerekçe "mobilde scrub hem ağır hem okunmuyor" idi; ARTIK GEÇERSİZ:
       · AĞIRLIK — `baglanti.webm` 302KB, hero'nun mobilde ZATEN indirdiği
         `sahne-mobil.mp4` 351KB'dan küçük. Yani bu bölüm için kapalı tutmak
         sayfanın kendi pratiğiyle çelişiyordu.
       · SCRUB PERFORMANSI — hero mobilde kaydırmayla sürülen videoyu sorunsuz
         oynatıyor; darboğaz decode ve o video daha büyük.
     ⚠️ `reduce` koşulu KALDI: otonom hareket erişilebilirlik tercihine tabi,
        reduce açıkken afiş gösterilmeye devam ediyor.
     ⚠️ `yakin` koşulu da KALDI ve şart: video sayfanın 20. ekranında, kadraja
        girmeden `<source>`/`poster` basılmamalı (gerekçe aşağıdaki notta).
     ⚠️ Kap yüksekliği SIFIR OLMAYAN bir pist bırakmalı, yoksa ilerleme tek
        karede 0'dan 1'e sıçrıyor ve bölüm boş çiziliyor. */

  /* ═══════════ MOBİL: SABİTLENME VE ANİMASYON YOK ═══════════
     ⚠️ TÜM HOOK'LARDAN SONRA erken dönüş; hook sırası bozulmuyor (React kuralı).
     ⚠️ `id`/`aria-label` dış kapta (`Capabilities`) ve DEĞİŞMİYOR:
        nav çapası ve erişilebilirlik adı oraya bakıyor.
     ⚠️⚠️ ZEMİN `bg-bg`, `#1c1c1f` DEĞİL — VE BU ÖLÇÜMLE BULUNDU.
        `#1c1c1f` masaüstündeki VİDEONUN ölçülen rengine kalibre edilmiş bir
        değer. Mobilde video yok, AFİŞ var ve afişin kendi rengi farklı:
          afiş (canvas'tan okundu) : rgb(27, 26, 29)
          sayfa zemini (--color-bg): rgb(27, 27, 30)   → fark 2
          video rengi (#1c1c1f)    : rgb(28, 28, 31)   → fark 5
        Önce `#1c1c1f` kopyalanmıştı ve afişin kutusu zeminden ayrışıp
        dikdörtgen olarak okunuyordu. Doğru zemin sayfanınki.
        ⚠️ Masaüstündeki `bg-[#1c1c1f]` YERİNDE KALIYOR: orada gerçekten
           video var ve o kalibrasyon hâlâ doğru. */
  /* ⚠️⚠️⚠️ `ref={kap}` HER İKİ DALDA DA BAĞLI OLMAK ZORUNDA — GERİLEME
     DÜZELTMESİ (2026-08-25). Mobil dal eklendiğinde erken dönüş kabı hiç
     basmıyordu ve `masaustu` İLK RENDER'DA false olduğu için `useScroll`
     hedefi NULL bir ref'le kuruluyordu. `masaustu` sonradan true olunca
     hedef mount oluyor ama framer-motion'ın ölçüm etkisi bir daha koşmuyor:
     ilerleme sonsuza kadar 0'da kalıyor.
     ÖLÇÜLDÜ (1440x900): Chromium bunu TOLERE EDİYOR (yeniden ölçüyor) ama
     WebKit ETMİYOR. Safari'de `#kimler` grafiği hiç çizilmiyordu
     (dashoffset 223 → 223 → 223) ve `#baglanti` sahnesi boş kutuydu
     (currentTime 0,02'de takılı). Kullanıcı ikisini de bildirdi.
     Çözüm: kap HER ZAMAN basılıyor, yalnız İÇERİĞİ ve YÜKSEKLİĞİ değişiyor.
     ⚠️ Kusuru Chromium'da aramaya kalkma; bu sınıfı WebKit'te ölç. */
  if (!masaustu) {
    return (
      <div ref={kap} className="bg-bg py-14">
        <div className="wrap text-center">
          {/* ⚠️ Masaüstüyle aynı: üst etiket kaldırıldı, başlık değişti.
              ⚠️ 2026-09-13 (tek başlık planı): büyük harf kalktı, boyut
                 `text-bolum-2`den `text-bolum`a geçti (390px'te 28,9 → 28px,
                 768px'te 36 → 30px) ve satır aralığı 1.05'ten 1.1'e çıktı.
                 Geri almak için `uppercase`, `text-bolum-2`, `leading-[1.05]`. */}
          <h2 className="font-display text-bolum leading-[1.1] font-semibold tracking-[-0.03em] text-t1 text-balance">
            Kullanımı basit panel
          </h2>

          {/* ⚠️ AFİŞ, VİDEO DEĞİL. `loading="lazy"` ŞART: bu görsel sayfanın
              17. ekranında ve öznitelik olmadan tarayıcı onu açılışta
              indiriyor (ölçülmüş kusur, bu dosyada üçüncü kez).
              ⚠️ Maske YOK: masaüstündeki yan-kenar eritmesi videonun gerçek
                 kenarı sayfaya değdiği için vardı; afiş `object-contain` ile
                 zaten kabın içinde duruyor ve yanlarda zemin görünüyor. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/img/baglanti-afis.webp"
            alt=""
            aria-hidden
            loading="lazy"
            decoding="async"
            className="mx-auto mt-8 h-44 w-full object-contain"
          />

          {/* ⚠️⚠️ YAPIŞKAN KART YIĞINI (2026-08-29, kullanıcı isteği: "sadece
              mobilde burası sticky card olsun, biri öbürünün üstüne binsin").
              Üçü de düz bir listede alt alta duruyordu; artık her kart kendi
              yapışma noktasında duruyor ve bir sonraki üstüne kayıyor.

              ⚠️⚠️ ZEMİN TAM OPAK OLMAK ZORUNDA (`bg-panel`, saydamlık YOK).
                 Bu depoda yarı saydam yapışkan yüzey İKİ KEZ aynı hatayı
                 üretti: altından kayan metin kartın İÇİNDEN okunuyor ve iki
                 satır üst üste biniyor. Yapışkan bir yüzey ya tamamen örter ya
                 hiç örtmez.

              ⚠️ YAPIŞMA NOKTASI NAV'I HESABA KATIYOR (`--nav-h`): sabit nav
                 hapı sayfanın tepesinde duruyor, ona göre hizalanmayan kart
                 başlığı hapın altında kalıyor (aynı hata `MobilKabuk`ta
                 ölçülmüştü, oradaki ilerleme çubuğu da nav'ın ALTINA yapışıyor).

              ⚠️ HER KART BİR ÖNCEKİNDEN 10px AŞAĞI yapışıyor (`i * 10`):
                 hepsi aynı noktaya yapışsaydı yığın tek bir karta benzerdi ve
                 kaç kart olduğu görünmezdi. 10px, alttaki kartın kenarını
                 gösteren en küçük değer.

              ⚠️⚠️ KARTLAR ARASI PAY KÜÇÜK (`mb-4`), KAYDIRMA PAYI LİSTENİN
                 ALTINDA. Bir ara `mb-[38vh]` denendi ve EKRANDA GÖRÜLDÜ ki
                 kartlar arasında ~280px'lik boş delik açılıyor: yığın çalışıyor
                 ama iki kart arası bomboş kalıyor ve bölüm seyrekleşiyor.
                 Kartlar bitişik olunca bir sonraki kart bir öncekinin üstüne
                 DOĞRUDAN kayıyor, yani istenen etki zaten bu.
                 ⚠️ Bu kararı ÖLÇÜM DEĞİL EKRAN GÖRÜNTÜSÜ verdi: kutu ölçümleri
                    "binen=1" diyip doğru görünüyordu, deliği yalnız kare
                    gösterdi. (Aynı ders bu depoda bugün ikinci kez çıktı.)
              ⚠️⚠️ LİSTENİN ALTINDA PAY YOK, BİLEREK. Bir ara `pb-[30vh]`
                 eklendi: yapışkan öğe kabının kutusuyla sınırlı olduğu için
                 SON kartın altında yaslanacak yer yok ve o yapışma noktasına
                 varır varmaz serbest kalıyor. Pay eklemek onu da yapıştırıyordu
                 AMA ekran görüntüsü gösterdi ki kartların altında koca bir boş
                 alan açılıyor.
                 ⚠️ SON KARTIN YAPIŞMASINA GEREK YOK: yığının anlamı bir kartın
                    ÜSTÜNE binilmesi, sonuncusunun üstüne binen bir şey zaten
                    yok. Birinci ve ikinci kart yapışıyor, üçüncüsü onların
                    üstüne kayıyor; istenen etki bu ve bölüm sıkı kalıyor.
                 ⚠️ Boş alan bu depoda ölçülmüş bir kusur sınıfı ("yapışkan sahne
                    + uzun kap"); pay eklemek onu geri getirirdi.

              ⚠️ MASAÜSTÜ ETKİLENMİYOR: bu blok `if (!masaustu)` dalının içinde,
                 yani masaüstünde HİÇ render edilmiyor. `lg:` sınıfı gerekmiyor;
                 (CSS `lg:` kuralları JS'in ne render ettiğinden bağımsız
                 uygulanır, o tuzak bu dosyada ayrıca yazılı). */}
          <ul className="mt-10 text-center">
            {UCLU.map((u, i) => (
              <li
                key={u.ad}
                className="sticky mb-4 last:mb-0"
                style={{ top: `calc(var(--nav-h, 58px) + 0.75rem + ${i * 10}px)` }}
              >
                <div className="rounded-2xl border border-line-2 bg-panel px-5 py-7 shadow-[0_10px_30px_-12px_rgba(0,0,0,.7)]">
                  <span className="block font-mono text-[0.65rem] font-bold tracking-[0.24em] text-t3">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span className="mt-2 block font-display text-[1.125rem] leading-[1.2] font-semibold tracking-[-0.02em] text-t1">
                    {u.ad}
                  </span>
                  <span className="mx-auto mt-2 block max-w-[34ch] text-mini leading-relaxed text-t3">
                    {u.not}
                  </span>
                  <span className="mx-auto mt-3 block h-[3px] w-10 rounded-full bg-[#bf4d24]" />
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    );
  }

  return (
    <div ref={kap} className="relative h-[260svh]">
      {/* ⚠️⚠️ SAHNE KISALTILDI (2026-09-13, kullanıcının onayladığı iskelet
          planı: masaüstündeki uzun sahneleri kısalt). Kap
          `h-[250svh] lg:h-[360svh]` idi: pist 260svh (900px ekranda 2340px)
          ve ilk yarısı (p 0-0,5) yalnız video ile başlıktan ibaretti. Şimdi
          kap 260svh, pist 160svh (900px ekranda 1440px).
          ⚠️ İSİMLERİN HIZI KORUNDU (svh cinsinden aynı), yalnız başlangıçları
             p 0,5'ten 0,25'e çekildi; eski ve yeni aralıklar `Isim` içinde,
             alt blok `altOpak` yanında. Son şerit p 0,835'te bitiyor, ondan
             sonra yalnız video ilerliyor (900px ekranda ~238px).
          ⚠️ VİDEO DAHA HIZLI OYNUYOR, kabul edildi: kare eşleme p'nin
             tamamını kullanıyor (hesap seek notunda).
          ⚠️ `lg:` öneki gerekmiyor: bu dal yalnız 1024px ve üstünde basılıyor
             (`masaustu`); eski `h-[250svh]` taban değeri de bu yüzden hiç
             uygulanmıyordu.
          ⚠️ Geri almak için kap `h-[250svh] lg:h-[360svh]` ve iki yerdeki
             eski aralıklar. */}
      {/* ⚠️ ÜST BOŞLUK NAV İÇİN, ALT BOŞLUK NEFES İÇİN, ikisi de şart.
          Boşluksuz hâlde ÖLÇÜLDÜ: üst satır sabit nav hapının ALTINDA kalıyor,
          üst etiket tamamen örtülüyor, alt satır ekranın dibinden taşıyordu.
          ⚠️ `min-h-0` da şart: video kutusu `flex-1` ile kalan yeri alıyor ama
             flex öğesinin varsayılan `min-height:auto` değeri küçülmesini
             engelliyor; metin büyüyünce kalan yer eksiye düşüp taşma
             yerine kutuyu kırpıyordu. */}
      <div className="sticky top-0 flex h-[100svh] flex-col items-center justify-center gap-[clamp(0.5rem,2vh,1.5rem)] overflow-hidden bg-[#1c1c1f] pt-[max(4.5rem,9svh)] pb-[6svh]">
        <motion.div
          initial={reduce ? { opacity: 1, y: 0 } : { opacity: 0, y: 26 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.4 }}
          transition={{ duration: reduce ? 0 : 0.6, ease: [0.22, 0.61, 0.36, 1] }}
          className="wrap text-center"
        >
          {/* ⚠️ ÜST ETİKET 08-08'de "Üç bağlantı · üç çıktı" İDİ, kullanıcı
              "Bunlarda var" yaptı. Eskisi bölümün YAPISINI sayıyordu (kaç
              bağlantı, kaç çıktı); yenisi doğrudan alttaki logolara işaret
              ediyor, yani etiket bir sayım değil bir giriş cümlesi.
              ⚠️ Versal ARTIK YOK (2026-09-13): `uppercase` sınıfları kalktı,
                 metinleri kaynakta cümle düzeninde yaz. */}
          {/* ⚠️ 2026-08-28 (kullanıcı, sayfa 10): "'Kullanımı basit panel'
              olarak değiştir ve 'bunlarda var'ı kaldır."
              ⚠️ Üst etiket TAMAMEN silinmedi, `h2`nin üstündeki boşluk
                 kompozisyonun parçası; etiketi kaldırıp yerine hiçbir şey
                 koymamak başlığı nav hapına yaklaştırıyordu (bu dosyanın
                 üst-boşluk notuna bak). O yüzden etiket `aria-hidden` bir
                 ayraç değil, KALDIRILDI ve boşluk `pt` ile korundu. */}
          {/* ⚠️⚠️ BÜYÜK HARF KALDIRILDI (2026-09-13, kullanıcının onayladığı tek
              başlık planı). Sayfanın tek büyük harfli bölüm başlığıydı; artık
              öteki bölüm başlıklarıyla aynı düzende: cümle düzeni, `text-bolum`
              (1440px'te 56px). `leading-[0.95]` ve `tracking-[-0.035em]` büyük
              harf için sıkıştırılmıştı; küçük harfte satır aralığı 1.1, harf
              aralığı `SectionHead` varsayılanıyla aynı -0.03em.
              Geri almak için `uppercase leading-[0.95] tracking-[-0.035em]`. */}
          <h2 className="font-display text-bolum leading-[1.1] font-semibold tracking-[-0.03em] text-t1">
            Kullanımı basit panel
          </h2>
        </motion.div>

        {/* ——— OBJE DİZİLİMİ ——— */}
        <div className="relative w-full max-w-[58rem] min-h-0 flex-1">
          {/* ⚠️⚠️ `yakin` KOŞULU BURADA, video özniteliklerinde DEĞİL — 08-10'da
              bildirilen görsel hatanın düzeltmesi. Önce yalnız `poster` ve
              `<source>` koşulluydu; sonuç, kadraja girene kadar NE POSTERİ NE
              KAYNAĞI OLAN bir `<video>` öğesiydi ve tarayıcı onu SİYAH
              DİKDÖRTGEN olarak boyuyordu. Kullanıcı "aşağı kaydırınca
              düzeliyor" diye bildirdi — çünkü kadraja girince yükleniyordu.
              Boş öğeyi hiç basmamak tek temiz çözüm.
              ⚠️ `opacity-0` ile gizleme DENEME: opacity yığın bağlamı kuruyor
                 ve `mix-blend` kullanan kardeş öğelerde aynı sınıf hataya
                 yol açıyor (Odak'taki kurt notuna bak). */}
          {/* ⚠️ `durum === "basarisiz"` DA AFİŞE DÜŞÜYOR: iOS Düşük Güç
              Modu'nda `play()` reddediliyor, yani video hiç kare basamayacak.
              Video öğesini bırakmak boş kutu bırakmak demek. */}
          {!reduce && yakin && durum !== "basarisiz" ? (
            <video
              ref={video}
              muted
              playsInline
              preload="auto"
              poster={yakin ? "/img/baglanti-afis.webp" : undefined}
              aria-hidden
              onLoadedMetadata={ilkKareyiSur}
              onSeeked={() => {
                mesgul.current = false;
                uygula();
              }}
              /* ⚠️ YAN KENARLAR ERİTİLİYOR — süs değil, DİKİŞ KAPATIYOR.
                 `object-contain` üst/altta boşluk bıraktığı için orada sayfa
                 zemini görünüyor ve dikiş yok; SOL/SAĞDA ise videonun gerçek
                 kenarı sayfaya değiyor.
                 ⚠️⚠️ ASIL ÇÖZÜM ARTIK MASKE DEĞİL, ZEMİN: kabın rengi `bg-bg`
                    (#1b1b1e) İDİ ve video kodlama sonrası ondan açık kalıyordu
                    (ölçüm: içi 28,28,31 · sayfa 27,27,30) — fark koyu düz
                    zeminde dikey bant olarak okunuyordu. Kap zemini videonun
                    ÖLÇÜLEN rengine (#1c1c1f) çekildi, fark sıfırlandı.
                    Footer ve 404'te de aynı yol izlendi: yüzeyi videoya
                    eşitle, videoyu yüzeye kovalama.
                 ⚠️ MASKE YİNE DE DURUYOR: kaynakta ±1 basamaklık kodlayıcı
                    gürültüsü var (ölçüldü, R 27-29) ve tarayıcılar aynı
                    klibi birebir aynı çözmüyor. Maske o payı da yutuyor,
                    bedeli yok. Kaldırmadan önce hedef tarayıcılarda ölç.
                 ⚠️ Zemini değiştirirsen bu hex de yeniden ölçülmeli.
                 ⚠️ Dikey maske EKLEME: gerek yok ve ok/gölge diplerini yer. */
              style={{
                maskImage:
                  "linear-gradient(to right, transparent 0, #000 10%, #000 90%, transparent 100%)",
                WebkitMaskImage:
                  "linear-gradient(to right, transparent 0, #000 10%, #000 90%, transparent 100%)",
              }}
              className="pointer-events-none absolute inset-0 size-full object-contain"
            >
              {yakin && (
                <>
                  <source src="/vid/baglanti.webm" type="video/webm" />
                  <source src="/vid/baglanti.mp4" type="video/mp4" />
                </>
              )}
            </video>
          ) : (
            /* ⚠️ `loading="lazy"` ŞART — ÖLÇÜLDÜ. Bu düz bir `<img>` (next/image
               DEĞİL, gerekçe yukarıdaki eslint istisnası) ve öznitelik
               olmadan tarayıcı onu HEMEN indiriyor. Görsel sayfanın 20.
               ekranında; mobilde ve reduce-motion'da açılışta iniyordu.
               ⚠️ Videonun `poster`ı ayrı bir yol: o `preload`dan etkilenmiyor,
                  yukarıda `yakin` ile geciktiriliyor. İkisini karıştırma. */
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src="/img/baglanti-afis.webp"
              alt=""
              aria-hidden
              loading="lazy"
              decoding="async"
              className="absolute inset-0 size-full object-contain"
            />
          )}
        </div>

        {/* ——— ÜÇ İSİM ———
            ⚠️ Burada bir ara "GERİSİ SİTENDE ÇALIŞIR" yazıyordu; kullanıcı
               yerine üç yeteneğin ADININ yazılmasını istedi. Bu aynı zamanda
               gerçek bir boşluğu kapatıyor: kartlar kaldırılınca objeleri
               adlandıran hiçbir metin kalmamıştı, yani üç obje dekoratifti.
            ⚠️ SIRA OBJELERLE AYNI OLMAK ZORUNDA — soldan sağa sunucu modülü,
               fiş, dosya yığını. Sırayı bozarsan etiketler yanlış objeyi
               gösterir; videoyu da yeniden render etmen gerekir. */}
        <motion.div style={{ opacity: altOpak, y: altY }} className="wrap w-full">
          <ul className="grid gap-y-3 text-center sm:grid-cols-3 sm:gap-x-6">
            {UCLU.map((u, i) => (
              <Isim key={u.ad} p={p} i={i} ad={u.ad} not={u.not} />
            ))}
          </ul>
        </motion.div>
      </div>
    </div>
  );
}

export function Capabilities() {
  return (
    <section id="baglanti" aria-label="Bağlantılar ve çıktılar">
      <Sahne />
    </section>
  );
}
