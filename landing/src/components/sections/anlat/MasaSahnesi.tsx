import Image from "next/image";

/**
 * ANLAT · O3 — SİNEMATİK MASA SAHNESİ
 *
 * Tam genişliğe yakın tek görsel: doğal ışık alan bir masa, monitörde Okami
 * paneli, masanın üstünde küçük kurt figürleri. Görselin altı sayfanın siyahına
 * eriyor, başlık o erimenin üstünde duruyor.
 *
 * ⚠️ GEÇİŞ GÖRSELİN ÜSTÜNE KONAN AYRI BİR KATMAN, görselin kendi içine
 *    pişirilmiş bir karartma DEĞİL. Görsele pişirilirse blok zemini bir gün
 *    değiştiğinde (ya da bu blok başka bir yere taşındığında) kenar çizgi
 *    veriyor. Katman `--color-bg` okuyor, yani jetonla birlikte kayıyor.
 * ⚠️ BAŞLIK SAHNENİN MERKEZİNİ KAPATMIYOR. Karakterler kadrajın ortasında,
 *    metin en altta; `items-end` bunun için. Metni yukarı çekersen figürlerin
 *    üstüne biner.
 * ⚠️ MOBİLDE AYRI KADRAJ. Geniş sahne telefonda ya çok küçülüyor ya da
 *    kenarlarından kırpılıp asıl konuyu (masadaki figürler) kaybediyor.
 *    `gorselMobil` ayrı bir kompozisyon; yoksa `object-position` ile merkez
 *    korunuyor ama bu yalnız idare eder bir çözüm.
 */

/* ⚠️⚠️ MAT KURT, TEK FİGÜR (2026-09-12). Eski `masa-sahnesi.webp` higgsfield
   sahnesiydi (masa + monitör + üç minik PARLAK TÜYLÜ kurt); kullanıcı hem
   karakteri hem üç figürü beğenmedi, "tek kurt olsun, arkada bir mekân olsun"
   dedi. Yeni görsel `gpt_image_2` ile, mat kurdun referans sayfası verilerek
   üretildi: gece ofisi, masanın kenarına oturmuş kurt, camdan şehir.
   ⚠️ KURT SAĞDA, SOL YARI BOŞ: başlık bu görselin sol altına biniyor. Görseli
      yeniden üretirsen sol yarıyı sakin bırak, yoksa başlık okunmuyor.
   ⚠️ POZ OTURUYOR, DÜZ DURMUYOR. Kullanıcının açık şartı: aynı duruş
      tekrarlanmasın. Prompt'ta pozu açıkça tarif et.
   ⚠️⚠️ MOBİL ORAN 4:5, 16:10 DEĞİL. 390 px genişlikte 16:10 bant yalnız 244 px
      ve metin bloğu tek başına ~195 px: sahnenin tamamını örtüyordu (ölçüldü).
      4:5'te bant 488 px, metnin üstünde ~290 px sahne kalıyor. Oranı geri
      daraltırsan metin yine sahneyi yer.
   ⚠️ MOBİL DOSYA AYRI KIRPIM, `object-position` kaydırması DEĞİL: kaynak 21/9,
      ortadan kırpınca kurt kadraj dışında kalıyor. Mobil sürüm sağ kenardan
      kırpıldı ve ALTI uzatıldı: sahne üstte, altında metin için siyah bant.
      Uzatma sahnenin SON SATIRININ aşağı gerilmesiyle yapıldı (üretim betiği
      scratchpad/mobil.mjs); kalın bir şeridi blur'layıp uzatmak birleşme
      yerinde yatay çizgi bırakıyor, düz renk eklemek de öyle.
   ⚠️⚠️ ALT SÖNÜM SİPSİYAHLA BİTİYOR, gövde rengiyle DEĞİL: bu sahnenin
      ALTINDA panel turunun `bg-gece` kabı var (#050505; 2026-09-13'e kadar
      burada Bento + Süreç'in `.anlat-gece` kabı vardı, renk aynı). Alt perdelerin üsttekisi
      gövde rengiyle çalışıyor; tepesi saydam, görselin üst kenarına
      dokunmuyor.
   ⚠️⚠️ ÜST KENAR SİYAHA DEĞİYOR (2026-09-13). Galeri çıkınca sahnenin hemen
   (2026-09-13: tepe sönümü kaldırıldı, kenar artık keskin; ayrıntı katmanın yerindeki notta.)
      üstüne girişin siyah kabı (#050505) geldi ve o kabın alt geçişi
      KAPATILDI (gerekçe `Anlat.tsx`te). Siyahtan görsele geçişi aşağıdaki
      TEPE SÖNÜMÜ katmanı yapıyor. Girişle sahne arasına bir bölüm girerse ya
      da giriş kabının geçişi geri açılırsa bu katman ters çalışır (gri bir
      bölümün altına siyah şerit çizer); ikisini birlikte değiştir.
   ⚠️ Dosya adı -v6: aynı yola yazmak `_next/image` önbelleğini geçersiz
      kılmıyor, bu turda ölçüldü.
   ⚠️⚠️ GÖRSELİN İÇİNE PİŞMİŞ ALT SÖNÜM BLOĞUN ZEMİN RENGİYLE BİTİYOR.
      2026-09-12'de blok siyahtan (#050505) gövde rengine (#1b1b1e) dönünce
      görseller YENİDEN ÜRETİLDİ; eski sürüm bırakılsaydı sahnenin dibinde
      zeminden koyu bir dikdörtgen kalırdı. Zemin bir daha değişirse
      scratchpad'deki `yerlestir.mjs` ve `mobil.mjs` içindeki rengi de
      değiştir ve dosya adını artır.
   ⚠️ Eski dosyalar silinmedi, yalnız kullanımdan çıktı. */
const GORSEL = "/img/anlat/masa-sahnesi-v6.webp";
/* ⚠️ Mobil AYRI KADRAJ, aynı görselin `object-position` ile kaydırılmışı değil.
   Geniş sahne telefonda ya çok küçülüyor ya kenarlarından kırpılıp asıl konuyu
   (masadaki figürler) kaybediyor. */
const GORSEL_MOBIL = "/img/anlat/masa-sahnesi-mobil-v6.webp";

export function MasaSahnesi() {
  return (
    <section aria-labelledby="anlat-masa-baslik" className="relative">
      <div className="relative aspect-[4/5] w-full overflow-hidden sm:aspect-[16/8] lg:aspect-[16/7]">
        {GORSEL ? (
          <>
            <Image
              src={GORSEL}
              alt="Okami kurdu, gece bir ofiste masanın kenarına oturmuş, camdan şehir manzarasına bakıyor"
              fill
              sizes="100vw"
              className="hidden object-cover object-center sm:block"
            />
            <Image
              src={GORSEL_MOBIL}
              alt=""
              aria-hidden
              fill
              sizes="100vw"
              className="object-cover object-center sm:hidden"
            />
          </>
        ) : (
          <div
            aria-hidden
            className="grid h-full place-items-center bg-panel text-mini text-t4"
          >
            geniş masa sahnesi bekleniyor
          </div>
        )}

        {/* ⚠️⚠️ TEPE SÖNÜMÜ KALDIRILDI, ÜST KENAR KESKİN (2026-09-13 kullanıcı:
            hero'nun alt kenarını keskinleştirdikten sonra bu kenarı gösterip
            "burası da keskin olsun"). Üstteki giriş kabının siyahı ile görselin
            üst kenarı arasında artık düz bir çizgi var; hero kenarıyla aynı dil.
            ⚠️ Görselin kendisinde pişmiş bir üst sönüm YOK (ölçüldü: masaüstü
               dosyasının ilk satırı ~25, mobil ~32 parlaklıkta; siyah 5), yani
               katman kalkınca kenar gerçekten keskin.
            ⚠️ Geri almak için buraya şu katmanı koy:
               <div aria-hidden className="pointer-events-none absolute inset-x-0
               top-0 z-[1] h-16 bg-gradient-to-b from-gece to-transparent lg:h-24" /> */}

        {/* SİYAHA ERİME — alt yarıyı kaplıyor, metin bunun üstünde okunuyor. */}
        {/* ⚠️ İKİ KATMANLI PERDE. Tek katman yetmedi: başlık figürlerin
            ayaklarının hizasına geliyordu ve "karakterleri metinle kapatma"
            kuralı bozuluyordu. Üstteki katman genel karartma, alttaki 45%'ten
            aşağısını sertçe siyaha çekiyor; metin artık figürlerin ALTINDAKİ
            koyu bantta oturuyor. */}
        <div
          aria-hidden
          className="absolute inset-0 bg-gradient-to-b from-transparent via-[color-mix(in_srgb,var(--color-bg)_35%,transparent)] to-[color-mix(in_srgb,var(--color-bg)_88%,transparent)]"
        />
        <div
          aria-hidden
          className="absolute inset-x-0 bottom-0 h-[58%] bg-gradient-to-t from-gece via-[color-mix(in_srgb,var(--color-gece)_82%,transparent)] to-transparent"
        />

        <div className="absolute inset-0 flex items-end pb-9 sm:pb-12 lg:pb-16">
          <div className="wrap">
            <div className="max-w-[36rem]">
              <h2
                id="anlat-masa-baslik"
                className="font-display text-bolum leading-[1.12] font-semibold tracking-[-0.025em] text-balance text-t1"
              >
                {/* ⚠️ 09-20 (PDF çalışması): başlık ve paragraf kullanıcının
                    yazdığı cümlelerle değişti. Eskisi:
                      "Görünürlüğünüzü anlayın. Bir sonraki adımınızı bilin."
                      "Ölçüm tek başına bir rapor. Okami neyin eksik olduğunu
                       gösterir, sıradaki adımı sıraya koyar ve uyguladıktan
                       sonra tekrar ölçer."
                    Yeni metin "yapay zekâ" kelimesini başlığa taşıyor ve
                    paragrafı tek cümleye indiriyor. */}
                Yapay zekâ görünürlüğünüzü bilin, bir sonraki adım için
                hazırlıklı olun.
              </h2>
              <p className="mt-4 max-w-[34rem] text-lead leading-relaxed text-t2">
                Okami ölçmekle kalmaz, size ne yapmanız gerektiğini adım adım
                gösterir.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
