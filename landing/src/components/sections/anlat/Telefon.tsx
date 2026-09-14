/**
 * TELEFON ÇERÇEVESİ: süreç bölümündeki cihaz.
 *
 * ⚠️ EKRANIN İÇİ PANELİN KENDİ TASARIM DİLİ. Değerler `public/app.html`
 *    içindeki `.okami-onb` bloğundan (satır ~1743-1850) BİREBİR alındı, göz
 *    kararıyla benzetilmedi:
 *      yüzey  --page #1b1b1e · --card #232327 · --inset #2b2b30
 *      metin  --ink #f7f7f5 · --sub #d4d0ca · --faint #9d988f
 *      kenar  --rule rgba(255,255,255,.13) · --hair rgba(255,255,255,.08)
 *      aksan  --accent #e8794a (girdi odağı ve seçili seçenek)
 *      eylem  --mavi #2f6ceb (ana düğme)
 *      adım   --cyan #22d3ee (aktif) · #0e7490 (tamamlanan dolgusu)
 *    ⚠️ Panelde bu değerler değişirse burası da değişmeli; iki yer aynı ekranı
 *    anlatıyor ve ayrışırsa landing yalan söylemeye başlar.
 *
 * ⚠️ ADIM GÖSTERGESİ CYAN, MAVİ DEĞİL. Panelin kendi kuralı (2026-09-09) ve iki
 *    tonlu olmasının sebebi kontrast: tamamlanan adımın DOLGUSU koyu cyan
 *    (#0e7490) çünkü üstünde beyaz rakam var; parlak cyan üstünde beyaz ~1,9:1
 *    ile okunmuyor. Tek tona indirme.
 * ⚠️ Panel 560px altında adım ETİKETLERİNİ gizliyor, yalnız halkalar kalıyor.
 *    Telefon kadrajı zaten o genişliğin altında, o yüzden burada da yalnız
 *    halkalar var. Bu bir sadeleştirme değil, panelin mobil davranışı.
 *
 * ⚠️ ORAN GERÇEK TELEFON ORANI (9 / 19.5) ve genişlik EKRAN YÜKSEKLİĞİNE bağlı:
 *    sabit 320px genişlik 693px yükseklik demek ve 900px'lik bir dizüstünde
 *    başlıkla birlikte sığmıyor (ölçüldü).
 * ⚠️ KABUK ÖLÇÜLERİ cqw (2026-09-11), px YAZMA: köşe, bezel ve ada telefon
 *    genişliğine bağlı ki bento'daki 176-330 px cihazlar ve buradaki 320 px
 *    cihaz aynı oranı taşısın. `durumCubugu` yalnız bento'da açık; burada
 *    kapalı, Surec eski görünümünde.
 */

const KURULUM_ADIMLARI = 4;

/* TELEFON KABUĞU: yalnız çerçeve ve ekran. İçeriği çağıran koyuyor.
   ⚠️ Süreç bölümündeki adım göstergesi burada DEĞİL, `Telefon` içinde: o
   gösterge kuruluma özel. Bento kartları aynı çerçeveyi göstergesiz
   kullanıyor ve iki yerde iki ayrı cihaz dili doğmasın diye kabuk ortak.
   ⚠️ TÜM ÖLÇÜLER cqw: dış sarmalayıcı `@container`, 1cqw = telefon
      genişliğinin %1'i. Köşe, bezel, ada ve ekran içi merdiven buna bağlı;
      px yazma. 320 px'te (Surec) 46 / 9 / 37 px, eski sabitler 46 / 9 / 38.
      Bento 330 / 300 / 256 / 200 / 176 px'te aynı oranlarla ölçekleniyor.
   ⚠️ `durumCubugu` (varsayılan false): true iken iOS durum çubuğu (9:41,
      sinyal, wifi, pil) ve oranlı dinamik ada (30 x 8.8cqw, üstten 2.6cqw;
      iPhone'un 126x37/393 oranı). false iken eski 80x22 px ada, çubuk yok:
      Surec birebir eski görünümünde kalıyor.
   ⚠️ Ekran kabı `flex flex-col`: durum çubuğu üstte sabit, içerik altında.
      Surec'in çocuğu `h-full` taşıyor; flex öğesi olarak yine kabın tamamını
      alıyor (kabın boyu aspect'ten belli). Bento ekranları `min-h-0 flex-1`.
   ⚠️ Gölge 0 30px 60px -24px .6: eski .95/90px renkli kartta çamur yapıyordu;
      Surec'in zemini #050505, orada iki değer de görünmez. */
export function TelefonKabuk({
  children,
  perspektif = false,
  durumCubugu = false,
  className,
}: {
  children: React.ReactNode;
  perspektif?: boolean;
  durumCubugu?: boolean;
  className?: string;
}) {
  return (
    <div
      /* ⚠️ TABANDA `w-full` YOK. Bir tur `mx-auto w-full ${className}` yazıldı
         ve çağıranın verdiği `w-[168px]` EZİLDİ: iki genişlik yardımcısı
         çakışınca kazananı sınıf sırası değil stil sayfasındaki sıra belirliyor,
         `w-full` kazandı. Telefon kartın tamamı kadar genişleyip 19,5/9 oranı
         yüzünden yukarı taşıdı ve kartın metnini örttü. Genişliği TAMAMEN
         çağıran versin. */
      className={`@container mx-auto ${perspektif ? "[perspective:1500px]" : ""} ${className ?? "w-full max-w-[min(320px,33svh)]"}`}
    >
      <div
        className={`relative aspect-[9/19.5] rounded-[14.4cqw] bg-black p-[max(7px,2.8cqw)] shadow-[0_30px_60px_-24px_rgba(0,0,0,0.6)] ring-1 ring-white/18 ${
          perspektif ? "[transform:rotateY(-12deg)_rotateX(2deg)]" : ""
        }`}
      >
        <span aria-hidden className="absolute top-[22%] -left-[2px] h-12 w-[2px] rounded-l bg-white/12" />
        <span aria-hidden className="absolute top-[36%] -left-[2px] h-8 w-[2px] rounded-l bg-white/12" />
        <span aria-hidden className="absolute top-[26%] -right-[2px] h-16 w-[2px] rounded-r bg-white/12" />

        <div className="relative flex h-full flex-col overflow-hidden rounded-[11.6cqw] bg-[#1b1b1e] ring-1 ring-white/8 ring-inset [font-variant-numeric:tabular-nums]">
          {durumCubugu ? <DurumCubugu /> : null}

          {/* ⚠️⚠️ İÇERİK KENDİ KUTUSUNDA, EKRANIN TAMAMINDA DEĞİL. Bir tur
              `children` doğrudan buraya konuldu ve bento'da içerik bir
              `<Image fill>`di: `fill` mutlak konumlu olduğu için EKRANIN
              TAMAMINI kaplayıp durum çubuğunu örttü, ada da panelin kendi üst
              çubuğunun üstüne düştü ve çizim hatası gibi okundu (kullanıcı
              yakalaştırıp bildirdi). Bu sarmalayıcı içeriği durum çubuğunun
              ALTINDA tutuyor; `relative` olduğu için `fill` burayı referans
              alıyor. Surec'in `h-full` taşıyan çocuğu da bu kutuyu dolduruyor,
              görünümü değişmiyor. */}
          <div className="relative min-h-0 flex-1">{children}</div>

          {/* ÇENTİK. ⚠️ İÇERİKTEN SONRA ve `z-20`: adanın her zaman üstte
              kalması gerekiyor, ama artık içeriğin ÜSTÜNE değil durum
              çubuğunun boş alanına düşüyor.
              ⚠️ Ölçü gerçek cihazdan küçültüldü: iPhone'un adası 126/393 =
                 %32 genişlik, %9,4 yükseklik. Kartlardaki 200-330 px'lik
                 cihazlarda o oran kocaman bir siyah hap gibi duruyordu;
                 %26 x %7,6 aynı şeyi anlatıyor, ekranı yemiyor. */}
          <span
            aria-hidden
            className={
              durumCubugu
                ? "absolute top-[2.4cqw] left-1/2 z-20 h-[7.6cqw] w-[26cqw] -translate-x-1/2 rounded-full bg-black"
                : "absolute top-2.5 left-1/2 z-20 h-[22px] w-[80px] -translate-x-1/2 rounded-full bg-black"
            }
          />

          {/* ANA EKRAN ÇUBUĞU: cihazın dibinde, içeriğin üstünde. Gerçek
              telefonda da içeriğin üstünde duruyor. Yalnız durum çubuğu
              açıkken var, yani Surec'in cihazı etkilenmiyor (orada çocuk
              kendi çubuğunu çiziyor). */}
          {durumCubugu ? (
            <span
              aria-hidden
              className="absolute bottom-[2cqw] left-1/2 z-20 h-[1.1cqw] w-[34%] -translate-x-1/2 rounded-full bg-white/35"
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}

/* DURUM ÇUBUĞU: panel dili kuralının açık bıraktığı tek bölge (çentik ve
   durum satırı). Ekranın geri kalanı panelin kendi dili. 9:41 Apple'ın tanıtım
   saati; örnek veri, "Örnek" rozeti ekranda görünür kaldığı için dürüstlük
   kuralına takılmıyor.
   Ölçüler 330 px'te: yükseklik 42,9 · saat 14,2 px 590 · sinyal 17x11 ·
   wifi 16x11 · pil 25x12 (çerçeve %40, dolgu %85). Ada ile aralık en az 7 px. */
function DurumCubugu() {
  return (
    <div
      aria-hidden
      className="flex h-[13cqw] shrink-0 items-center justify-between px-[7cqw] pt-[0.8cqw] text-[max(9px,4.3cqw)] font-semibold text-[#f7f7f5]"
    >
      <span>9:41</span>
      <span className="flex items-center gap-[1.6cqw]">
        <svg viewBox="0 0 17 11" className="h-[3.4cqw] w-[5.2cqw]" fill="currentColor">
          <rect x="0" y="7" width="3" height="4" rx="0.8" />
          <rect x="4.7" y="5" width="3" height="6" rx="0.8" />
          <rect x="9.4" y="2.5" width="3" height="8.5" rx="0.8" />
          <rect x="14" y="0" width="3" height="11" rx="0.8" />
        </svg>
        <svg viewBox="0 0 16 11" className="h-[3.4cqw] w-[4.8cqw]" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <path d="M1.5 3.8a9.5 9.5 0 0 1 13 0" />
          <path d="M4 6.5a5.8 5.8 0 0 1 8 0" />
          <path d="M6.5 9.1a2.2 2.2 0 0 1 3 0" />
        </svg>
        <svg viewBox="0 0 27 12" className="h-[3.6cqw] w-[7.5cqw]">
          <rect x="0.5" y="0.5" width="23" height="11" rx="3" fill="none" stroke="currentColor" strokeOpacity="0.4" />
          <rect x="2" y="2" width="17" height="8" rx="1.8" fill="currentColor" />
          <path d="M25 4v4a2 2 0 0 0 0-4z" fill="currentColor" fillOpacity="0.4" />
        </svg>
      </span>
    </div>
  );
}

export function Telefon({
  children,
  adimNo,
  perspektif = false,
}: {
  children: React.ReactNode;
  adimNo: number;
  perspektif?: boolean;
}) {
  return (
    <TelefonKabuk perspektif={perspektif}>
      <div className="flex h-full flex-col px-4 pt-11 pb-5">
        {/* ADIM HALKALARI: panelin `.onb-stepper` deseni, mobil kipi */}
        <div className="flex items-center justify-between">
          <ol aria-hidden className="flex flex-1 items-center">
            {Array.from({ length: KURULUM_ADIMLARI }, (_, i) => {
              const bitti = i + 1 < adimNo;
              const aktif = i + 1 === adimNo;
              return (
                <li key={i} className="flex flex-1 items-center last:flex-none">
                  <span
                    className={`grid size-[22px] shrink-0 place-items-center rounded-full border-2 text-[10px] font-bold transition-all duration-300 ${
                      bitti
                        ? "border-[#0e7490] bg-[#0e7490] text-white"
                        : aktif
                          ? "border-[#22d3ee] text-[#22d3ee] shadow-[0_0_0_4px_rgba(34,211,238,0.16)]"
                          : "border-white/13 bg-[#232327] text-[#9d988f]"
                    }`}
                  >
                    {i + 1}
                  </span>
                  {i < KURULUM_ADIMLARI - 1 ? (
                    <span
                      className={`mx-1.5 h-[2px] flex-1 rounded-full transition-colors duration-300 ${
                        bitti ? "bg-[#0e7490]" : "bg-white/13"
                      }`}
                    />
                  ) : null}
                </li>
              );
            })}
          </ol>
          <span className="ml-3 shrink-0 rounded-full border border-white/8 bg-[#2b2b30] px-2 py-[3px] text-[9px] font-semibold tracking-[0.04em] text-[#9d988f] uppercase">
            Örnek
          </span>
        </div>

        <div className="mt-4 rounded-[20px] bg-[#232327] p-4 shadow-[0_1px_2px_rgba(0,0,0,.35),0_18px_44px_rgba(0,0,0,.35)]">
          {children}
        </div>

        <div className="flex-1" />
        <span aria-hidden className="mx-auto h-[4px] w-[34%] rounded-full bg-white/22" />
      </div>
    </TelefonKabuk>
  );
}
