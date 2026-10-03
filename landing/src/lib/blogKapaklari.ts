/* ═══════════════════════════════════════════════════════════════════════
   BLOG KAPAK GORSELLERI

   Her yazinin kendi kapagi var; eskiden liste her karta o yazinin OG
   kartini (`/blog/<dilim>/opengraph-image`) basiyordu ve on uc kart
   birbirinin ayni goruyordu.

   ⚠️⚠️ YAZILAR VERITABANINDAN GELIYOR (bkz. `blogVerisi.ts`), yani panelden
      yeni bir yazi yayinlandiginda burada karsiligi OLMAYABILIR. Bu yuzden
      eslesme bir `Record` degil, ESLESMEYENI DE KARSILAYAN bir fonksiyon:
      bilinmeyen dilim, dilimin kendisinden uretilen sabit bir sayiyla
      listeden birini seciyor. Kapaksiz kart YOK, ve ayni dilim her zaman
      ayni kapagi aliyor (sunucu ile istemci ayni sonucu uretmeli, yoksa
      hidrasyon uyusmazligi olur; `Math.random` bu yuzden kullanilamaz).

   ⚠️ IKI GENISLIK var (760 / 1200). Izgara kartlari 1440'ta ~362px,
      one cikan buyuk kart ~573px genisliginde: 1200'luk dosyayi her karta
      indirtmek 13 x 40KB bosa trafik demekti. `srcSet` ikisini de veriyor,
      `sizes` hangi varyantta oldugunu soyluyor (bkz. `BlogListe.tsx`).

   ⚠️ GORSELLER 1344x768 (oran 1.75) uretildi, kartlarin oranlari ise
      16/10, 16/11, 16/9 ve 1200/630. Fark `object-fit: cover` ile
      kirpiliyor, o yuzden gorsellerin konusu ORTADA duruyor; kenara
      yaslanmis bir kompozisyon buyuk kartta kirpilirdi.

   ⚠️⚠️ KAPAKLAR ARTIK PEXELS FOTOGRAFLARI (2026-10-02 kullanici karari),
      onceden AI uretimiydi (recraft_v4_1, commit 27459b2). Kaynak, lisans,
      fotografci ve isleme olculeri: `public/img/blog/LISANS.md`.
      ⚠️ YENI KAPAK EKLERKEN: Pexels lisansi ticari kullanima acik ve atif
         zorunlu degil, ama LISANS.md'ye satir EKLE. Bir fotograf ileride
         kaldirilirsa ya da lisansi degisirse hangi kapagin etkilendigini
         bulmanin tek yolu o kayit.
      ⚠️ DIKEY FOTOGRAF KULLANMA: 1.75 oranina kirpilirken yarisindan fazlasi
         gidiyor (olculdu, 0,67 oranli bes aday bu yuzden elendi). Pexels
         aramasina `?orientation=landscape` ekle.
   ═══════════════════════════════════════════════════════════════════════ */

/** Kapagi olan dilimler, `public/img/blog/<dilim>-{760,1200}.webp`. */
const KAPAKLI = [
  "ai-tarayicilarini-engelliyor-olabilirsiniz",
  /* ⚠️ 2026-10-02'de eklendi: yazi 13 kapakli dilimin disindaydi ve yedek yol
     baska bir yazinin kapagini veriyordu (yanlis degil ama tekrarli). */
  "isletmeler-neden-geo-ve-aiseo-ya-ihtiyac-duyuyor",
  "chatgpt-optimizasyonu",
  "chatgptte-markam-nasil-gorunur",
  "geo-ai-seo-icin-icerik-nasil-yazilir",
  "geo-nedir",
  "geo-ve-seo-farki",
  "llms-txt-nedir-ne-ise-yarar",
  "markam-chatgpt-de-neden-cikmiyor",
  "robots-txt-ile-noindex-birbirini-iptal-eder",
  "turkiye-de-yapay-zeka-motorlari-kullanim-arastirmasi",
  "yapay-zeka-markalari-nasil-degerlendiriyor",
  "yapay-zekalar-hangi-kaynaklari-oncelikli-kullaniyor",
  "yapay-zekalarda-marka-guveni-nasil-olusur",
] as const;

const KUME = new Set<string>(KAPAKLI);

/** Dilimden sabit bir sayi. djb2; kriptografik degil, yalniz dagitim icin. */
function sabitSayi(dilim: string): number {
  let h = 5381;
  for (let i = 0; i < dilim.length; i++) h = ((h * 33) ^ dilim.charCodeAt(i)) >>> 0;
  return h;
}

/** Bu dilimin kapaginin taban adi (genislik eki olmadan). */
export function kapakTabani(dilim: string): string {
  if (KUME.has(dilim)) return dilim;
  return KAPAKLI[sabitSayi(dilim) % KAPAKLI.length];
}

/** `<img src>` icin 1200'luk dosya. */
/* ⚠️⚠️ SURUM EKI: AYNI YOLA YAZMAK ONBELLEGI GECERSIZ KILMIYOR (2026-10-03,
   canlida olculdu). Kapaklar Pexels fotograflariyla degistirildi ve AYNI dosya
   adlarina yazildi; dagitim gitti (fiyat degisiklikleri canlida gorundu) ama
   gorseller ESKI kaldi:
     cache-control: public, max-age=2592000, stale-while-revalidate=86400
     last-modified: 30 Sep 2026          <- yeni dosya 3 Ekim'de uretilmisti
   Yani 30 gunluk onbellek hem aracilarda hem tarayicida eskiyi servis
   ediyordu. Icerik degisince ADRES de degismek zorunda.
   ⚠️ EK TEK YERDE: dosyalar `<dilim>-<genislik>-p2.webp`. Kapaklar bir daha
      degisirse ek de degisir (`-p3`...); ekle birlikte `public/img/blog/`
      altindaki dosyalari da yeniden adlandir, yoksa nobetci (dosya varligi)
      kirilir.
   ⚠️ `_next/image` BU YOLU ISLEMIYOR (bilesen duz `<img>` kullaniyor), yani
      sorun Next onbellegi degil HTTP onbellegi; cozum yine ayni. */
const SURUM = '-p2';

export function kapakKaynagi(dilim: string): string {
  return `/img/blog/${kapakTabani(dilim)}-1200${SURUM}.webp`;
}

/** `<img srcSet>`: iki genislik. */
export function kapakSeti(dilim: string): string {
  const t = kapakTabani(dilim);
  return `/img/blog/${t}-760${SURUM}.webp 760w, /img/blog/${t}-1200${SURUM}.webp 1200w`;
}
