/* ——— TEMAS GÖLGESİ ———
   Bir objeyi zemine oturtan yumuşak elips. Yüzdeyle konumlanır, yani kabın
   boyutundan bağımsız çalışır.

   ⚠️⚠️ NEDEN CSS, NEDEN KARELERE GÖMÜLÜ DEĞİL: footer ve 404 kliplerinde gölge
      videonun karelerine gömüldü, çünkü orada video zemini OPAK — altına konan
      gölge arkada kalır. Buradaki iki kullanım farklı:
        · Büyüme binaları → PNG/WebP alfalı ve zemin KOYU'dan KREM'e animasyonlu
          geçiyor; sabit renge gömülü bir gölge iki uçta da yanlış olurdu.
          `rgba(0,0,0,α)` her iki zeminde de doğru davranıyor.
        · Odak kurdu → video `mix-blend-lighten` ile basılıyor. O kip her kanalda
          MAX alıyor, yani zeminden KOYU hiçbir şey görünmez: gömülü gölge
          matematiksel olarak imkânsız. Gölge videonun ARKASINA, harmanlanmayan
          ayrı bir katman olarak konmalı.

   ⚠️ ALFA RAMPASI SMOOTHSTEP. Doğrusal rampanın uçlarında türev kırılıyor ve göz
      onu halka gibi okuyor (Mach bandı — footer klibinde bire bir yaşandı).
      Smoothstep'in uçlarında türev sıfır.

   ⚠️ `closest-side`: elipsin yarıçapı kutunun kenarına oturur. Varsayılan
      (`farthest-corner`) köşeye kadar uzayıp gölgeyi kutudan taşırıyor. */

/** smoothstep örneklemi (merkez → kenar, alfa 1 → 0). */
const DURAKLAR = Array.from({ length: 7 }, (_, i) => {
  const t = i / 6;
  return { t, a: 1 - t * t * (3 - 2 * t) };
});

export function Golge({
  /** Elips merkezinin yatay konumu (kabın %'si). */
  x,
  /** Objenin tabanının dikey konumu (kabın %'si). */
  y,
  /** Elips genişliği (kabın %'si). Objenin taban genişliğinin ~1,6 katı iyi durur. */
  w,
  /** Merkezdeki koyuluk. Koyu zeminde daha yüksek gerekir. */
  guc = 0.3,
  /** Yükseklik/genişlik oranı — düz bir elips için küçük tut. */
  oran = 0.19,
}: {
  x: number;
  y: number;
  w: number;
  guc?: number;
  oran?: number;
}) {
  const h = w * oran;
  const gradyan = DURAKLAR.map(
    ({ t, a }) => `rgba(0,0,0,${(a * guc).toFixed(3)}) ${(t * 100).toFixed(1)}%`,
  ).join(", ");

  return (
    <span
      aria-hidden
      className="pointer-events-none absolute"
      style={{
        left: `${x - w / 2}%`,
        top: `${y - h / 2}%`,
        width: `${w}%`,
        height: `${h}%`,
        background: `radial-gradient(closest-side ellipse, ${gradyan})`,
      }}
    />
  );
}
