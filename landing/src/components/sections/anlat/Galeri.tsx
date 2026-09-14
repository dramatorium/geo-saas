"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";

/**
 * ANLAT · O2 — REHBER GALERİSİ
 *
 * ⚠️⚠️ PARKTA, SAYFADA KULLANILMIYOR (2026-09-13). `Anlat.tsx` bu bölümü
 *    artık çağırmıyor. Gerekçe: beş kartın dördü sayfada zaten anlatılıyordu
 *    (Bento'nun üç kartı + Capabilities'teki aynı cümle). Yerine bölüm
 *    konmadı. Geri almak için `Anlat.tsx`e import ve `<Galeri />` satırını
 *    ekle; `rehber-*-v6.webp` görselleri bunun için duruyor.
 *    ⚠️ Tek özgün kart "Site denetimi" idi ve sayfadan onunla birlikte
 *       çıktı. Bu yetenek başka bir yerde anlatılacaksa buradan taşıma,
 *       o yerin kendi diliyle yaz.
 *
 * Yatay kaydırılan portre kartlar. Referans kompozisyonun taşıyıcı bölümü.
 *
 * ⚠️ KARTLARDA KARAKTER YOK (2026-09-12 kararı). Referans site karakterleri
 *    isimli dijital personel gibi satıyor ("Milli, Sales Manager"); Okami öyle
 *    bir şey satmıyor. Maskotlu birkaç tur denendi ve kullanıcı "buralarda
 *    maskot olmasın" dedi; kartlar artık ürünün KENDİ ekranını gösteriyor,
 *    yani vaadi taşıyan şey çizim değil yazılımın kendisi. Kart eklerken
 *    karakter değil, o işe karşılık gelen panel ekranı koy.
 * ⚠️ BEŞ KARTIN BEŞİ DE ÜRÜNDE KARŞILIĞI OLAN İŞLER. Kaynakları:
 *      · görünürlük taraması · rakip karşılaştırması → panel ekranları
 *      · site denetimi → services/seo (2026-09-10 turunda genişledi)
 *      · içerik fırsatları → services/insights/firsatPuani
 *      · sitenize kurulum → Capabilities bölümündeki üçlünün üçüncüsü
 *    Yeni kart eklerken karşılığını üründe göster, yoksa ekleme.
 *
 * ⚠️⚠️ KART GÖRSELLERİ: STÜDYO ÇEKİMİ + GERÇEK PANEL (2026-09-12, -v4).
 *    Kartlarda artık MASKOT YOK. Her kare bir stüdyo ürün fotoğrafı ve
 *    ekranında Okami panelinin KENDİ arayüzü duruyor.
 *
 *    NASIL ÜRETİLDİ (tekrar üretmen gerekirse sıra budur):
 *      1. Sahne `gpt_image_2` ile üretildi: dikey bir ekran paneli, EKRANI
 *         KAPALI ve saf siyah, dört köşesi kare içinde, önünde hiçbir şey yok.
 *      2. Ekranın dört köşesi `kose-bul.mjs` ile ÖLÇÜLDÜ (parlaklık eşiği +
 *         en büyük bağlı bileşen + uç-nokta köşeleri). Gözle okumak yetmiyor:
 *         birkaç piksel şaşınca panel "yapıştırılmış" görünüyor.
 *      3. Panel gerçek yerel sunucudan çekildi, ekranın KENDİ oranında.
 *      4. Kaynak dikdörtgeni dörtgene taşıyan homografi CSS `matrix3d` olarak
 *         uygulandı; perspektif sharp ile yapılamıyor (`affine` yalnız 2x2).
 *
 *    ⚠️ EKRANDA TEK KART VAR, TÜM PANEL DEĞİL (-v5 turu). Galeri kartı
 *       sayfada ~320 piksel genişlikte duruyor; tam panel oraya sığınca
 *       kalabalık ve okunmaz görünüyordu. Artık her ekranda o işe karşılık
 *       gelen TEK kart var ve kart ekranın tamamına yayılmış durumda, yani
 *       çevresinde koyu boşluk kalmıyor. Panelin üst çubuğu da gizlendi.
 *    ⚠️ TABLOLARDA BOŞ SÜTUN YOK: başlığı boş olan kolon ve gövdesinin
 *       tamamı tire olan kolonlar çekim öncesi düşürülüyor. Ölçülmüş hiçbir
 *       sayı gizlenmiyor; tire dolu tablo görselde "verimiz yok" okunuyordu.
 *    ⚠️ CİHAZ BEŞ KAREDE AYNI, ORTAM FARKLI (-v6 turu, kullanıcının şartı).
 *       Tek bir ince gümüş çerçeveli dikey panel, aynı duruş, aynı arka ayak;
 *       değişen tek şey zemin ve ışığın rengi. Önceki turda her karede ayrı
 *       gövde vardı (seramik, boyalı çelik, şampanya anot, duvara montaj) ve
 *       şerit beş ayrı ürün gibi okunuyordu.
 *    ⚠️ ÇERÇEVE İNCE AMA AÇIK TONLU. Koyu çerçeve denenirse siyah ekran koyu
 *       ortamla birleşiyor ve `kose-bul.mjs` dört köşeyi ayıramıyor.
 *    ⚠️ RENK MALZEMEDE, EKRANDA DEĞİL. Beş kareyi ayıran şey aksan rengiyle
 *       yıkanan malzeme: fırçalanmış alüminyum · kireçtaşı-bazalt dikişi ·
 *       ham beton · mavi-gri arduvaz · sıvalı raf. Ekran nötr siyah kalıyor;
 *       cama renk sızdıran her deneme "yapay" okundu.
 *    ⚠️ ŞERİTTE TON DENGESİ: sıva sahnesi diğerlerinden belirgin açıktı ve göz
 *       oraya kayıyordu; birleştirmede parlaklığı 0,40 ile çarpılıyor.
 *    ⚠️ PANELDEKİ SAYILAR VE ADLAR ÖRNEK. Panelin kendi API cevabı alınıp
 *       birkaç alanı örnek değerle değiştirildi, veritabanına yazılmadı.
 *       Gerçek kiracı ve rakip adları, hesap e-postası ve site kimliği
 *       çekimden önce nötrleştirildi ("Örnek Marka", "Rakip A/B/C",
 *       ornekmarka.com). Herkese açık bir sayfada gerçek müşteri adı olmaz.
 *    ⚠️ Kartlarda ÜRETİLMİŞ YAZI YOK: karedeki tek metin panelin gerçek
 *       arayüzünden geliyor. Üretici modele metin yazdırma, bozuk çıkıyor.
 *    ⚠️ Dosya adı -v4: aynı yola yazmak `_next/image` önbelleğini geçersiz
 *       kılmıyor, ölçüldü. Görsel değişirse ad da değişmeli.
 *    ⚠️ Eski `-v3` (mat kurt) ve orijinal dosyalar silinmedi, kullanımdan çıktı.
 *
 * ⚠️ OTOMATİK KAYMA YOK (kullanıcı şartı). Kaydırma yalnız kullanıcı
 *    eylemiyle: ok düğmeleri, dokunmatik sürükleme, klavye ok tuşları.
 * ⚠️ Kenar karartmaları `pointer-events-none` ve DAR (48px). Geniş olursa
 *    kartların başlıkları perdenin altında kalıyor; ok düğmeleri perdenin
 *    ÜSTÜNDE (z sırası) ki tıklanabilir kalsınlar.
 */

type Rehber = {
  ad: string;
  not: string;
  /* Higgsfield görseli yerine geçen alan. null iken kart yer tutucu gösteriyor;
     görsel üretilmeden "üretildi" gibi davranmıyoruz. */
  gorsel: string | null;
  alt: string;
};

const REHBERLER: Rehber[] = [
  {
    ad: "Görünürlük taraması",
    not: "Markanız yapay zekâ cevaplarında geçiyor mu? Sorularınızı motor motor sorup sonucu kaydediyoruz.",
    gorsel: "/img/anlat/rehber-gorunurluk-v6.webp",
    alt: "Stüdyo çekimi: fırçalanmış alüminyum tezgâhta duran dikey ekranda Okami panelinin AI görünürlük sayfası, örnek verilerle",
  },
  {
    ad: "Rakip karşılaştırması",
    not: "Aynı soruda kimler anılıyor? Rakiplerinizi yan yana koyup farkın nerede olduğunu gösteriyoruz.",
    gorsel: "/img/anlat/rehber-rakip-v6.webp",
    alt: "Stüdyo çekimi: açık ve koyu taşın birleştiği dikişte duran ekranda Okami panelinin rakip karşılaştırma sayfası, örnek verilerle",
  },
  {
    ad: "Site denetimi",
    not: "Sayfanızı motorun gözüyle okuyoruz: erişim engelleri, yapısal veri eksikleri ve teknik kusurlar.",
    gorsel: "/img/anlat/rehber-denetim-v6.webp",
    alt: "Stüdyo çekimi: ham beton eşikte yükselen ekranda Okami panelinin site denetimi sayfası, örnek verilerle",
  },
  {
    ad: "İçerik fırsatları",
    not: "Hangi sorularda hiç görünmüyorsunuz? Sıradaki adımı ölçüme dayanarak sıralıyoruz.",
    gorsel: "/img/anlat/rehber-firsat-v6.webp",
    alt: "Stüdyo çekimi: mavi-gri arduvaz levhada duran ekranda Okami panelinin içerik fırsatları listesi, örnek verilerle",
  },
  {
    ad: "Sitenize kurulum",
    not: "Markanızı yapay zekâya tanıtan dosyalar sitenize kuruluyor; kod yazmıyorsunuz.",
    gorsel: "/img/anlat/rehber-kurulum-v6.webp",
    alt: "Stüdyo çekimi: sıvalı bir raf üzerinde duran ekranda Okami panelinin kurulum seçenekleri, örnek verilerle",
  },
];

export function Galeri() {
  const ray = useRef<HTMLUListElement>(null);
  const reduce = useReducedMotion();
  const [solAcik, setSolAcik] = useState(false);
  const [sagAcik, setSagAcik] = useState(true);

  /* ⚠️ Ok düğmelerinin AÇIK/KAPALI durumu kaydırma konumundan okunuyor, kart
     indeksinden değil: dokunmatik sürükleme indeksi güncellemiyor ve iki
     kaynak hemen ayrışıyor. Tek doğruluk kaynağı `scrollLeft`. */
  const durumOku = useCallback(() => {
    const el = ray.current;
    if (!el) return;
    const enFazla = el.scrollWidth - el.clientWidth;
    setSolAcik(el.scrollLeft > 8);
    setSagAcik(el.scrollLeft < enFazla - 8);
  }, []);

  useEffect(() => {
    durumOku();
    const el = ray.current;
    if (!el) return;
    el.addEventListener("scroll", durumOku, { passive: true });
    window.addEventListener("resize", durumOku);
    return () => {
      el.removeEventListener("scroll", durumOku);
      window.removeEventListener("resize", durumOku);
    };
  }, [durumOku]);

  /* Bir kart + boşluk kadar kaydırıyor. Ölçü sabit yazılmıyor, ilk karttan
     okunuyor; kart genişliği `clamp` ile ekrana göre değişiyor. */
  const kaydir = useCallback(
    (yon: 1 | -1) => {
      const el = ray.current;
      if (!el) return;
      const kart = el.querySelector("li");
      const adim = kart ? kart.getBoundingClientRect().width + 20 : 300;
      el.scrollBy({ left: yon * adim, behavior: reduce ? "auto" : "smooth" });
    },
    [reduce],
  );

  return (
    <section
      /* ⚠️ Alt dolgu `band-genis`ten KISA: hemen altındaki masa sahnesi
         tam-taşma bir görsel ve kendi görsel ağırlığı var. Tam dolgu
         bırakılınca aralarında ~290px saf siyah kalıyordu (1440px'te
         ölçüldü). */
      className="band-genis pb-14 lg:pb-20"
      aria-labelledby="anlat-galeri-baslik"
    >
      <div className="wrap">
        <p className="etiket">
          Ne yapıyoruz
        </p>
        <h2
          id="anlat-galeri-baslik"
          className="mt-5 max-w-[24ch] font-display text-bolum-2 leading-[1.12] font-semibold tracking-[-0.03em] text-balance text-t1"
        >
          Görünürlüğü ölçüyoruz, eksiği buluyoruz, sitenize uyguluyoruz.
        </h2>
      </div>

      <div className="relative mt-14">
        {/* ⚠️ Ray `wrap` İÇİNDE DEĞİL: kartların sağdan ve soldan taşıp "devam
            ediyor" hissi vermesi gerekiyor. İçerideki dolgu `wrap` ile aynı
            hizaya oturtuluyor ki ilk kart sayfanın kolonuyla başlasın. */}
        <ul
          ref={ray}
          tabIndex={0}
          role="region"
          aria-label="Rehber kartları, yatay liste"
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") {
              e.preventDefault();
              kaydir(1);
            } else if (e.key === "ArrowLeft") {
              e.preventDefault();
              kaydir(-1);
            }
          }}
          /* ⚠️ YAN DOLGU SATIR İÇİ STİLDE, Tailwind keyfi değer sınıfında DEĞİL.
             Bir tur `px-[max(var(--gutter),calc((100vw-var(--wrap))/2))]` yazıldı
             ve sınıf HİÇ ÜRETİLMEDİ (değerin içindeki virgül), dolgu sıfır kaldı:
             ilk kart sol kenardan taşıp başlığı ekran dışında kaldı. Ölçüldü,
             1440px'te 150px olması gerekirken 0'dı. Buraya sınıf yazma. */
          /* ⚠️⚠️ `scrollPaddingInline` ŞART VE `paddingInline` İLE AYNI DEĞER OLMALI.
             Sebebi ölçüldü: `snap-mandatory` ilk kartı açılışta zorla hizalıyor
             ve hizalama noktası (snapport) varsayılan olarak kabın DOLGUSUNU
             SAYMIYOR. Sonuç: kap tam dolgu kadar sağa kayıyor, sol dolgu ekranda
             yok oluyor ve ilk kartın başlığı soldan kesiliyor (1440px'te 150px
             dolgu vardı, görünen 0'dı). Dolguyu büyütüp küçültmek işe YARAMIYOR,
             iki değeri birlikte değiştir. */
          style={{
            paddingInline: "max(var(--gutter), calc((100vw - var(--wrap)) / 2))",
            scrollPaddingInline: "max(var(--gutter), calc((100vw - var(--wrap)) / 2))",
          }}
          className="flex snap-x snap-mandatory gap-5 overflow-x-auto pb-2 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-mavi [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {REHBERLER.map((r) => (
            <li
              key={r.ad}
              className="w-[clamp(15rem,26vw,20rem)] shrink-0 snap-start"
            >
              {/* ⚠️ Hover'da GÖRSEL ölçekleniyor, kart DEĞİL: kartı ölçeklemek
                  yerleşimi kaydırıyor ve komşu kartların altındaki metni
                  titretiyor. Kap `overflow-hidden`, yani büyüyen görsel dışarı
                  taşmıyor. `motion-reduce:transform-none` ile hareket
                  tercihine saygı. */}
              <div className="group relative aspect-[9/16] overflow-hidden rounded-big bg-panel ring-1 ring-white/8 transition-[box-shadow,--tw-ring-color] duration-200 hover:ring-white/18">
                {r.gorsel ? (
                  /* ⚠️ İLK KART `priority`, kalanlar tembel. Galeri hero'nun
                     hemen altında; beş 9:16 görselin beşini birden çekmek ilk
                     ekranın yükünü boşuna büyütüyor. */
                  <Image
                    src={r.gorsel}
                    alt={r.alt}
                    fill
                    priority={r.gorsel.includes("gorunurluk")}
                    sizes="(max-width: 768px) 60vw, 20rem"
                    className="object-cover transition-transform duration-[400ms] ease-[var(--ease-out-quart)] group-hover:scale-[1.035] motion-reduce:transform-none"
                  />
                ) : (
                  /* YER TUTUCU — görsel henüz üretilmedi. Bilerek sade ve
                     "boş" görünüyor; sahte bir görsel koyup üretilmiş gibi
                     davranmıyoruz. */
                  <div
                    aria-hidden
                    className="grid h-full place-items-center border border-dashed border-line-2 text-mini text-t4"
                  >
                    görsel bekleniyor
                  </div>
                )}
                {/* ALT PERDE — görselin dibi sayfanın siyahına eriyor, kart
                    kesik bir dikdörtgen gibi durmuyor. Referans kompozisyonun
                    da yaptığı şey. */}
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-bg to-transparent"
                />
              </div>
              <h3 className="mt-5 font-display text-h4 leading-tight font-semibold tracking-[-0.02em] text-t1">
                {r.ad}
              </h3>
              <p className="mt-2 max-w-[30ch] text-sm leading-relaxed text-t3">
                {r.not}
              </p>
            </li>
          ))}
        </ul>

        {/* KENAR PERDELERİ — dar, tıklamayı geçiriyor. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 left-0 w-12 bg-gradient-to-r from-bg to-transparent"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-0 w-12 bg-gradient-to-l from-bg to-transparent"
        />

        {/* OK DÜĞMELERİ — perdenin üstünde. Kaydırma sonuna gelince pasif. */}
        <div className="wrap mt-10 flex justify-end gap-3">
          <button
            type="button"
            onClick={() => kaydir(-1)}
            disabled={!solAcik}
            aria-label="Önceki kart"
            className="grid size-11 cursor-pointer place-items-center rounded-full border border-line-2 text-t2 transition-colors duration-200 hover:border-white/25 hover:bg-panel focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mavi disabled:cursor-default disabled:opacity-30 disabled:hover:border-line-2 disabled:hover:bg-transparent"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="size-5">
              <path d="M15 6l-6 6 6 6" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => kaydir(1)}
            disabled={!sagAcik}
            aria-label="Sonraki kart"
            className="grid size-11 cursor-pointer place-items-center rounded-full border border-line-2 text-t2 transition-colors duration-200 hover:border-white/25 hover:bg-panel focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mavi disabled:cursor-default disabled:opacity-30 disabled:hover:border-line-2 disabled:hover:bg-transparent"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="size-5">
              <path d="M9 6l6 6-6 6" />
            </svg>
          </button>
        </div>
      </div>
    </section>
  );
}
