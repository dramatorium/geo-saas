import type { ReactNode } from "react";

/**
 * SÜREÇ · SİMGE KAROLARI (2026-09-14, kullanıcı kararı: "Simge karoları",
 * seçenek 1). Dört adımın her birinin üstünde 88px'lik grafit bir karo (768px
 * altında 64px) ve içinde adımı anlatan iki tonlu bir simge. Yerleşim
 * `Surec.tsx` ve `globals.css` (`.surec-karo`, `.surec-serit`).
 *
 * GÖRÜNÜM ONAYLI ÖNİZLEMENİN BİREBİR KOPYASI. Kullanıcı üç yönün (simge
 *    karoları, mini arayüz kartları, render) önizlemesini gördü ve bunu seçti.
 *    Ölçüler, renkler ve yollar o önizlemenin enjeksiyon betiğinden aynen
 *    alındı; burada yeniden tasarlanmadı. Bir değeri "daha iyi" diye
 *    değiştirmeden önce sor.
 *
 * SİMGELER. Hangi adımın hangisini aldığı `surecAdimlari.tsx` `simge`
 *    alanında; eşleme dizinle DEĞİL, adla (adım sırası değişirse simge adımla
 *    birlikte gider).
 *      site     küre ve imleç              adresi girmek
 *      profil   profil kartı ve kalem      profili inceleyip düzeltmek
 *      rakip    iki kişi ve artı           rakipleri belirleyip eklemek
 *      kurulum  üç seçenek (ilki seçili)   bağlantı yolunu seçip taramayı
 *               ve başlat                  başlatmak
 *    Her simgede bir eylem rozeti var (imleç, kalem, artı, başlat); rozetin
 *    çevresi maskeyle karo rengine oyuluyor, bulanıklık yok.
 *    YALNIZ 4. ADIMIN ROZETİ MAVİ (`--color-mavi`): sihirbazdaki "İlk
 *       taramayı başlat" düğmesi de mavi (`surecAdimlari.tsx`, `Dugme`).
 *       Öteki rozetleri maviye çekme; sayfada mavi yalnız eylem rengi.
 *
 * BİÇİM (önizlemedeki değerler):
 *    · Karo: süperelips, n=5 (Apple ikon köşesine denk, yaklaşık 19,5px
 *      yarıçap); grafit dikey gradyan #333339 (`--color-elev` ile aynı),
 *      #202024, #17171a; üst yarıda %4,5 beyaz parıltı; 1px iç kıl çizgi,
 *      üstte %24, ortadan aşağı %10 ile %7 beyaz. Gölge CSS'te
 *      (`.surec-karo > svg`, iki `drop-shadow`), SVG filtresi yok.
 *    · Simge: ana renk `currentColor`, karo sarmalayıcısında `text-t1`
 *      (#f7f7f5, önizlemenin rengiyle aynı); ikincil parçalar aynı rengin
 *      %38'i, profil kartındaki ara çizgiler %60.
 *    · SÜS: sarmalayıcı `aria-hidden`, erişilebilir ad adımın kendi metni.
 *
 * YOLLAR SABİT DİZE, ÇALIŞMA ANINDA HESAPLANMIYOR. Önizleme süperelipsi
 *    `Math.cos`, `Math.sin` ve `Math.pow` ile 128 noktada hesaplayıp
 *    `toFixed(2)` ile yazıyordu. Bu bileşen "use client" bir ağacın içinde
 *    (`Surec.tsx`): sunucudaki Node ile ziyaretçinin tarayıcısı bu
 *    fonksiyonlarda son basamakta ayrışabilir, `toFixed` bir basamağı
 *    çevirirse `d` özniteliği hidrasyonda uyuşmaz. Dizeler bir kez
 *    hesaplanıp buraya yazıldı. Önizlemeden tek farkları sondaki sıfırların
 *    ve tekrarlanan `L` komutlarının atılması; sayı dizisi birebir aynı
 *    (2026-09-14'te iki dizi sayı sayı karşılaştırıldı).
 *    Nokta sayısı onaylı köşe eğrisinden sapmamak için azaltılmadı.
 *
 * ORTAK GÖVDE BİR KEZ TANIMLI (`SimgeTanimlari`). İki süperelips ve üç
 *    gradyan dört karoda aynı; her karoya ayrı yazılsaydı karo başına
 *    yaklaşık 6,5KB olurdu (önizlemenin ölçümü). Gizli bir SVG'de tanımlanıp
 *    karolarda `<use>` ile kullanılıyor; simgeye özgü maskeler karonun kendi
 *    SVG'sinde.
 *    Gizli SVG `display:none` DEĞİL, sıfır boyutlu ve mutlak konumlu:
 *       `display:none` altındaki gradyan ve maskelerin başka bir SVG'den
 *       kullanılması tarayıcıdan tarayıcıya güvenilir değil (bilinen sorun;
 *       burada denenmedi, sıfır boyut her yerde çalışan kalıp).
 *    KİMLİKLER `useId` ile, `Surec.tsx` içinde bir kez üretilip iki
 *       bileşene geçiriliyor. Sabit kimlik YAZMA: `anlat-test` sayfası da
 *       Süreç'i çiziyor ve aynı sayfada iki kopya olursa `url(#...)` ilk
 *       kopyanın tanımını yakalar (`EngineLogos.tsx` notundaki ders).
 *    `vector-effect` MİRAS ALINMIYOR: kıl çizginin ayarı `<use>` üstünde
 *       değil, tanımdaki yolun kendisinde. Olmasa çizgi 64px'lik mobil karoda
 *       0,73px'e inerdi (önizlemenin notu).
 */

export type SimgeAdi = "site" | "profil" | "rakip" | "kurulum";

/* KARO GÖVDESİ: süperelips, merkez (44, 44), yarı eksen 44 (dış) ve 43,5 (iç
   kıl çizgi), n=5, 128 nokta. Neden sabit dize olduğu dosya başında. */
const DIS =
  "M88 44L87.98 57.18 87.92 61.38 87.81 64.42 87.66 66.88 87.47 68.99 87.23 70.83 86.95 72.47 86.63 73.96 86.26 75.32 85.84 76.57 85.38 77.72 84.87 78.78 84.31 79.77 83.69 80.68 83.03 81.52 82.3 82.3 81.52 83.03 80.68 83.69 79.77 84.31 78.78 84.87 77.72 85.38 76.57 85.84 75.32 86.26 73.96 86.63 72.47 86.95 70.83 87.23 68.99 87.47 66.88 87.66 64.42 87.81 61.38 87.92 57.18 87.98 44 88 30.82 87.98 26.62 87.92 23.58 87.81 21.12 87.66 19.01 87.47 17.17 87.23 15.53 86.95 14.04 86.63 12.68 86.26 11.43 85.84 10.28 85.38 9.22 84.87 8.23 84.31 7.32 83.69 6.48 83.03 5.7 82.3 4.97 81.52 4.31 80.68 3.69 79.77 3.13 78.78 2.62 77.72 2.16 76.57 1.74 75.32 1.37 73.96 1.05 72.47 0.77 70.83 0.53 68.99 0.34 66.88 0.19 64.42 0.08 61.38 0.02 57.18 0 44 0.02 30.82 0.08 26.62 0.19 23.58 0.34 21.12 0.53 19.01 0.77 17.17 1.05 15.53 1.37 14.04 1.74 12.68 2.16 11.43 2.62 10.28 3.13 9.22 3.69 8.23 4.31 7.32 4.97 6.48 5.7 5.7 6.48 4.97 7.32 4.31 8.23 3.69 9.22 3.13 10.28 2.62 11.43 2.16 12.68 1.74 14.04 1.37 15.53 1.05 17.17 0.77 19.01 0.53 21.12 0.34 23.58 0.19 26.62 0.08 30.82 0.02 44 0 57.18 0.02 61.38 0.08 64.42 0.19 66.88 0.34 68.99 0.53 70.83 0.77 72.47 1.05 73.96 1.37 75.32 1.74 76.57 2.16 77.72 2.62 78.78 3.13 79.77 3.69 80.68 4.31 81.52 4.97 82.3 5.7 83.03 6.48 83.69 7.32 84.31 8.23 84.87 9.22 85.38 10.28 85.84 11.43 86.26 12.68 86.63 14.04 86.95 15.53 87.23 17.17 87.47 19.01 87.66 21.12 87.81 23.58 87.92 26.62 87.98 30.82Z";
const IC =
  "M87.5 44L87.48 57.03 87.42 61.18 87.31 64.19 87.16 66.62 86.97 68.7 86.74 70.52 86.46 72.15 86.14 73.62 85.78 74.97 85.37 76.2 84.91 77.34 84.4 78.39 83.85 79.36 83.24 80.26 82.58 81.1 81.87 81.87 81.1 82.58 80.26 83.24 79.36 83.85 78.39 84.4 77.34 84.91 76.2 85.37 74.97 85.78 73.62 86.14 72.15 86.46 70.52 86.74 68.7 86.97 66.62 87.16 64.19 87.31 61.18 87.42 57.03 87.48 44 87.5 30.97 87.48 26.82 87.42 23.81 87.31 21.38 87.16 19.3 86.97 17.48 86.74 15.85 86.46 14.38 86.14 13.03 85.78 11.8 85.37 10.66 84.91 9.61 84.4 8.64 83.85 7.74 83.24 6.9 82.58 6.13 81.87 5.42 81.1 4.76 80.26 4.15 79.36 3.6 78.39 3.09 77.34 2.63 76.2 2.22 74.97 1.86 73.62 1.54 72.15 1.26 70.52 1.03 68.7 0.84 66.62 0.69 64.19 0.58 61.18 0.52 57.03 0.5 44 0.52 30.97 0.58 26.82 0.69 23.81 0.84 21.38 1.03 19.3 1.26 17.48 1.54 15.85 1.86 14.38 2.22 13.03 2.63 11.8 3.09 10.66 3.6 9.61 4.15 8.64 4.76 7.74 5.42 6.9 6.13 6.13 6.9 5.42 7.74 4.76 8.64 4.15 9.61 3.6 10.66 3.09 11.8 2.63 13.03 2.22 14.38 1.86 15.85 1.54 17.48 1.26 19.3 1.03 21.38 0.84 23.81 0.69 26.82 0.58 30.97 0.52 44 0.5 57.03 0.52 61.18 0.58 64.19 0.69 66.62 0.84 68.7 1.03 70.52 1.26 72.15 1.54 73.62 1.86 74.97 2.22 76.2 2.63 77.34 3.09 78.39 3.6 79.36 4.15 80.26 4.76 81.1 5.42 81.87 6.13 82.58 6.9 83.24 7.74 83.85 8.64 84.4 9.61 84.91 10.66 85.37 11.8 85.78 13.03 86.14 14.38 86.46 15.85 86.74 17.48 86.97 19.3 87.16 21.38 87.31 23.81 87.42 26.82 87.48 30.97Z";

/* SİMGE PARÇALARI, önizlemedeki koordinatlarla (88 birimlik görüntü alanı). */
const IMLEC = "M0 0 V17 L4.2 13.2 L7.1 19.7 L10.2 18.3 L7.4 12 H13 Z";
const IMLEC_YERI = "translate(54 46.5) scale(1.08)";
const KALEM =
  "M-11.5 0 L-5.2 -3.4 H8.4 V3.4 H-5.2 Z M10.2 -3.4 H12 Q14.6 -3.4 14.6 -0.8 V0.8 Q14.6 3.4 12 3.4 H10.2 Z";
const KALEM_YERI = "translate(61.5 58.5) rotate(-45)";
const ARTI = "M65 51.5V67.5M57 59.5H73";
/* Kişi gövdeleri. Önizleme bunları bir yardımcıyla hesaplıyordu; arka
   gövdedeki iki sayı orada 26.380000000000003 ve 28.619999999999997 çıkıyordu,
   burada 26.38 ve 28.62 (fark 3e-15 birim, çizime yansıyacak büyüklük değil). */
const GOVDE_ON =
  "M27 59.5V60.64A15.64 15.64 0 0 1 42.64 45H47.36A15.64 15.64 0 0 1 63 60.64V59.5Q63 62 60.5 62H29.5Q27 62 27 59.5Z";
const GOVDE_ARKA =
  "M13.5 52.5V52.38A12.88 12.88 0 0 1 26.38 39.5H28.62A12.88 12.88 0 0 1 41.5 52.38V52.5Q41.5 55 39 55H16Q13.5 55 13.5 52.5Z";
const BASLAT =
  "M60 53.2 L68.6 58.2 Q69.8 59 68.6 59.8 L60 64.8 Q58.6 65.6 58.6 64 V54 Q58.6 52.4 60 53.2 Z";

/** İkincil parçaların opaklığı; ana renk `currentColor`. */
const IKINCIL = 0.38;

/** Görüntü alanının tamamını açan maske; içine konan siyah şekil oyulur. */
function Maske({ id, children }: { id: string; children: ReactNode }) {
  return (
    <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="88" height="88">
      <rect width="88" height="88" fill="#fff" />
      {children}
    </mask>
  );
}

/* `k`: karo başına eşsiz kimlik öneki (`SimgeKarosu`). */
const SIMGELER: Record<SimgeAdi, (k: string) => ReactNode> = {
  /* 1 · Site adresi: küre ve imleç. İmlecin çevresi küreden oyuluyor. */
  site: (k) => (
    <>
      <defs>
        <Maske id={`${k}m`}>
          <path
            d={IMLEC}
            transform={IMLEC_YERI}
            fill="#000"
            stroke="#000"
            strokeWidth="4.6"
            strokeLinejoin="round"
          />
        </Maske>
        <clipPath id={`${k}c`}>
          <circle cx="39.5" cy="40" r="22" />
        </clipPath>
      </defs>
      <g mask={`url(#${k}m)`}>
        <circle cx="39.5" cy="40" r="22" fill="currentColor" fillOpacity={IKINCIL} />
        <g
          clipPath={`url(#${k}c)`}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
        >
          <ellipse cx="39.5" cy="40" rx="9.6" ry="21" />
          <path d="M17.5 40H61.5" />
          <path d="M20.5 28.5Q39.5 32.5 58.5 28.5M20.5 51.5Q39.5 47.5 58.5 51.5" />
        </g>
        <circle cx="39.5" cy="40" r="20.9" fill="none" stroke="currentColor" strokeWidth="2.2" />
      </g>
      <path d={IMLEC} transform={IMLEC_YERI} fill="currentColor" />
    </>
  ),
  /* 2 · Marka profili: profil kartı ve kalem. */
  profil: (k) => (
    <>
      <defs>
        <Maske id={`${k}m`}>
          <path
            d={KALEM}
            transform={KALEM_YERI}
            fill="#000"
            stroke="#000"
            strokeWidth="5"
            strokeLinejoin="round"
          />
        </Maske>
      </defs>
      <g mask={`url(#${k}m)`} fill="currentColor">
        <rect x="15" y="21" width="50" height="38" rx="8.5" fillOpacity={IKINCIL} />
        <rect x="21.5" y="27.5" width="16" height="16" rx="5" />
        <rect x="42.5" y="29" width="16" height="4" rx="2" />
        <rect x="42.5" y="37" width="10" height="4" rx="2" fillOpacity="0.6" />
        <rect x="21.5" y="49" width="27" height="4" rx="2" fillOpacity="0.6" />
      </g>
      <path d={KALEM} transform={KALEM_YERI} fill="currentColor" />
    </>
  ),
  /* 3 · Rakipler: iki kişi (arkadaki ikincil) ve artı. Öndeki kişinin
     çevresi arkadakinden, artının çevresi ikisinden oyuluyor. */
  rakip: (k) => (
    <>
      <defs>
        <Maske id={`${k}m`}>
          <path d={ARTI} fill="none" stroke="#000" strokeWidth="10" strokeLinecap="round" />
        </Maske>
        <Maske id={`${k}k`}>
          <circle cx="45" cy="30.5" r="11.8" fill="#000" />
          <path d={GOVDE_ON} fill="#000" stroke="#000" strokeWidth="5.6" strokeLinejoin="round" />
        </Maske>
      </defs>
      <g mask={`url(#${k}m)`} fill="currentColor">
        <g mask={`url(#${k}k)`} fillOpacity={IKINCIL}>
          <circle cx="27.5" cy="27.5" r="7.2" />
          <path d={GOVDE_ARKA} />
        </g>
        <circle cx="45" cy="30.5" r="9" />
        <path d={GOVDE_ON} />
      </g>
      <path d={ARTI} fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
    </>
  ),
  /* 4 · Kurulum: üç bağlantı seçeneği (ilki seçili, içinde nokta) ve başlat
     rozeti. Rozet sihirbazın düğmesi gibi mavi (dosya başı). */
  kurulum: (k) => (
    <>
      <defs>
        <Maske id={`${k}m`}>
          <circle cx="63" cy="59" r="14.6" fill="#000" />
          <circle cx="22.5" cy="24.5" r="2.6" fill="#000" />
        </Maske>
      </defs>
      <g mask={`url(#${k}m)`} fill="currentColor">
        <rect x="16" y="19" width="48" height="11" rx="5.5" />
        <rect x="16" y="34.5" width="48" height="11" rx="5.5" fillOpacity={IKINCIL} />
        <rect x="16" y="50" width="48" height="11" rx="5.5" fillOpacity={IKINCIL} />
      </g>
      <circle cx="63" cy="59" r="12" className="fill-mavi" />
      <path d={BASLAT} fill="currentColor" />
    </>
  ),
};

/** Adımın simge karosu. Kimlik `Surec.tsx`teki `useId`den gelir. */
export function SimgeKarosu({ simge, kimlik }: { simge: SimgeAdi; kimlik: string }) {
  return (
    <div className="surec-karo text-t1" aria-hidden="true">
      <svg viewBox="0 0 88 88" width="88" height="88" focusable="false">
        <use href={`#${kimlik}-dis`} fill={`url(#${kimlik}-g)`} />
        <use href={`#${kimlik}-dis`} fill={`url(#${kimlik}-s)`} />
        <use href={`#${kimlik}-ic`} fill="none" stroke={`url(#${kimlik}-h)`} strokeWidth="1" />
        {SIMGELER[simge](`${kimlik}-${simge}-`)}
      </svg>
    </div>
  );
}

/** Dört karonun ortak gövdesi. Bölümde bir kez, karolardan önce çizilir. */
export function SimgeTanimlari({ kimlik }: { kimlik: string }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width="0"
      height="0"
      className="absolute size-0 overflow-hidden"
    >
      <defs>
        <path id={`${kimlik}-dis`} d={DIS} />
        <path id={`${kimlik}-ic`} d={IC} vectorEffect="non-scaling-stroke" />
        {/* Grafit gövde, üstten alta. */}
        <linearGradient id={`${kimlik}-g`} x1="0" y1="0" x2="0" y2="88" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#333339" />
          <stop offset="0.55" stopColor="#202024" />
          <stop offset="1" stopColor="#17171a" />
        </linearGradient>
        {/* İç kıl çizgi: üstte parlak. */}
        <linearGradient id={`${kimlik}-h`} x1="0" y1="0" x2="0" y2="88" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fff" stopOpacity="0.24" />
          <stop offset="0.22" stopColor="#fff" stopOpacity="0.1" />
          <stop offset="1" stopColor="#fff" stopOpacity="0.07" />
        </linearGradient>
        {/* Üst yarıdaki hafif parıltı. */}
        <linearGradient id={`${kimlik}-s`} x1="0" y1="0" x2="0" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fff" stopOpacity="0.045" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
    </svg>
  );
}
