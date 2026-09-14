import { Button } from "@/components/ui/Button";
import { ArrowRight } from "@/components/ui/Icons";
import { Reveal, RevealItem } from "@/components/ui/Reveal";

/**
 * ARA ÇAĞRI BANDI · Kimler (`Buyume`) ile panel sahnesi (`Capabilities`) arası
 *
 * ⚠️⚠️ NEDEN VAR (2026-09-13, kullanıcının onayladığı plan: masaüstündeki
 *    uzun sahnelerin arasındaki boşluğa düğme koymak). Masaüstünde Kimler
 *    `lg:h-[460svh]` ve arkasından gelen panel sahnesi (o gün
 *    `lg:h-[360svh]`, aynı gün 260svh'ye kısaltıldı) arka arkaya geliyor,
 *    ikisinde de düğme yok. ÖLÇÜLDÜ (1440x900, bu bant eklenmeden önce):
 *    Anlat bloğunun sonundaki çağrı kartından fiyat bölümünün ilk düğmesine
 *    8.333px, yani 9,26 ekran boyunca sayfada tek bir eylem yoktu.
 *    ⚠️ Kimler bu turda BİLEREK kısaltılmadı: aşama başına kaydırma mesafesini
 *       kullanıcı daha önce "çok hızlı geçiliyor" diyerek uzattırdı
 *       (`Buyume.tsx`, `ASAMALAR` üstündeki not). Aralığı bir düğmeyle bölmek
 *       o kararı bozmuyor.
 *    ⚠️⚠️ AYNI GÜNÜN SON HÂLİ (1440x900, ölçüldü). O gün dört şey birlikte
 *       değişti: bu bant geldi, çağrı kartı SSS'nin altına taşındı, Süreç
 *       listesinin altına bir düğme eklendi (`anlat/Surec.tsx`) ve panel
 *       sahnesi kısaldı. Sonuç: hero'nun "Fiyatları incele" bağlantısından
 *       Süreç düğmesine 5.246px (5,83 ekran), Süreç düğmesinden bu banda
 *       4.480px (4,98 ekran), bu banttan fiyatın ilk düğmesine 3.905px (4,34
 *       ekran). 390x844'te en uzun aralık hero ile Süreç düğmesi arası,
 *       4.939px (5,85 ekran).
 *       GÜNCEL DEĞERLER, YUKARIDAKİLER ESKİDİ (2026-09-14): Anlat bloğuna Süreç'in
 *          üstüne Yöntem bölümü geldi (`Yontem.tsx`). Aynı yöntemle (hero'daki
 *          "Fiyatları incele" bağlantısının üst kenarından Süreç düğmesinin
 *          üst kenarına; reduce-motion açık, çerez bandı gizli, yerel
 *          geliştirme sunucusu), düzeltme turu 2'nin sonunda: 1440x900
 *          6.524px (7,25 ekran), 390x844 5.986px (7,09 ekran); 1512x900
 *          7,29, 1400x900 7,22, 1280x800 7,71, 1024x768 7,49 ekran. Süreç
 *          düğmesinin alt kenarından bu bandın düğmesinin üst kenarına 1440'ta
 *          4.416px (4,91 ekran). 10 ekran eşiği kararını bu değerlerle ver.
 *       ⚠️ Süreç düğmesi KALKARSA bu denge bozulur: Süreç düğmesi yokken,
 *          yalnız bu bant ve kart taşımasıyla, hero'dan bu banda 9.520px
 *          (10,58 ekran) ölçülmüştü; taşımadan önceki en uzun aralıktan da
 *          uzun.
 *       Ölçüm yalnız sayfa içindeki düğmeleri sayıyor; üst çubuk ve mobil alt
 *       çubuk (`MobilKabuk`) sayılmadı.
 *
 * ⚠️⚠️ METİN UYDURMASIZ, her parçanın karşılığı var. Satır numaraları
 *    2026-09-13'te okundu; dosyalar değiştikçe kayabilir.
 *    · "ilk ölçüm ücretsiz": `lib/paketler.ts` "Test et" paketi, `ayl: 0`
 *      (:57) ve özetinde "Ömür boyu 1 ölçüm" (:99); fiyat kartının notu
 *      "Ödeme gerekmez" (`Pricing.tsx:634`, `p.ayl === 0` dalı; numara
 *      2026-09-13'te iki kez kaydı, tutmazsa dizeyle ara).
 *    · "paket seçmeden önce": ücretsiz kayıtta paket ya da ödeme adımı yok
 *      (`panel/00-cekirdek.js:681` `WIZARD_STEPS` ve :1081-1083; Ödeme adımı
 *      yalnız `?paket=` ile gelen kayıtta açılıyor).
 *    · "Sitenizin adresiyle başlayın": hesap adımından sonraki ilk sihirbaz
 *      adımı zorunlu "Web siteniz" alanı (`panel/01-sihirbaz.js:276`).
 *    · Fiyat bölümünün girişi aynı sırayı söylüyor: "Ücretsiz ölçün, sonra
 *      kapsamınıza göre paket seçin" (`Pricing.tsx`, `SectionHead` lede'inin
 *      ilk cümlesi; satır numarası kayıyor, dizeyle ara).
 *    "Sınırsız", "anında rapor", garanti gibi bir vaat EKLEME.
 *    ⚠️ "Hangi ölçekte olursanız olun" yeni bir iddia değil, hemen üstteki
 *       Kimler bölümünün cümlesine bağlanıyor ("Kuruluş aşamasındaki bir ekip
 *       de olsanız, dev bir şirket de olsanız fark etmez"; `Buyume.tsx:482`
 *       mobil, :592 masaüstü). O cümle değişirse bu başlığı da oku.
 *
 * ⚠️ ZEMİN `bg-bg` (sayfa gövdesi) ve ÜST KENAR KESKİN. Kimler iki dalda da
 *    KREM bitiyor: masaüstünde sahnenin zemini koyudan kreme dönüp öyle
 *    kalıyor, mobilde bölümün zemini baştan krem. Yani bandın tepesinde krem,
 *    sonra koyu gövde (ölçüldü, 1440 ve 390: 244,241,234 ile 27,27,30). Bu YENİ
 *    bir kenar değil: bant yokken aynı kenar Kimler ile panel sahnesinin
 *    arasındaydı (sahne masaüstünde `#1c1c1f`, mobilde `bg-bg`). Kenarı
 *    gradyanla yumuşatmaya kalkma: bu sayfada geçişler bilerek kısa ve keskin
 *    (`globals.css`, `.hero-dip-sonum` ve `.anlat-gece` notları). Alttaki
 *    panel sahnesiyle arada 1 basamak fark var (27,27,30 ile 28,28,31; eski
 *    ölçümü `Capabilities.tsx:340` çevresindeki notta), gözle seçilmiyor.
 * ⚠️ BOŞLUK `band` (64 / 96px), `band-genis` DEĞİL: bu bir anlatı bölümü değil,
 *    iki uzun sahnenin arasındaki kısa bir durak. Geniş boşluk bırakırsan
 *    kapattığın aralığı yeniden uzatırsın.
 *
 * ⚠️ DÜZEN: `lg` ve üstünde metin solda, eylemler sağda; altında alt alta ve
 *    sola yaslı. Başlık kart kademesinde (`text-bolum-2`), kapanış kartıyla
 *    (`anlat/Cagri.tsx`) aynı; bölüm kademesi (`text-bolum`) kullanma, bu bant
 *    bir bölüm açmıyor.
 * ⚠️ ANA DÜĞME `Button` bileşeninden, sınıf dizesi KOPYALANMADI: aynı planın
 *    "tek ana düğme rengi" kararı o bileşende uygulanıyor. Burada elle renk
 *    yazarsan bu düğme o karardan kopar.
 *    ⚠️ `data-ana-eylem` (2026-09-13, denetim bulgusu): mobil alt çubuk
 *       (`MobilKabuk.tsx`) bu düğme ekrandayken çekiliyor; bant ile çubuğun
 *       iki "Başla"sı aynı ekranda durmasın. `Button` özniteliği `rest` ile
 *       `a`ya geçiriyor.
 * ⚠️ İKİNCİL BAĞLANTI Hero'daki "Fiyatları incele"nin BİREBİR sınıfı
 *    (`Hero.tsx`, 2026-09-13'te :634; ilk yazımda ":633" yazıyordu).
 *    Çapa `/#fiyat`, çıplak `#fiyat` DEĞİL (kural `Nav.tsx` ve `Hero.tsx`te).
 * ⚠️ HAREKET: `Reveal` kalıbı; reduce-motion açıkken öğeler son hâlinde
 *    basılıyor (`lib/motion.ts`, `useReveal`), burada ayrıca koşul yazma.
 *    Ölçüldü: reduce açıkken sayfa tepesindeyken iki öğe opaklık 1, dönüşüm
 *    yok; normal kipte aynı anda 0 ve 16px aşağıda bekliyor.
 */
export function AraCagri() {
  return (
    <section aria-labelledby="ara-cagri-baslik" className="band bg-bg">
      <div className="wrap">
        {/* ⚠️ Metin sütunu `max-w-[34rem]`: 1024px'te eylemlerle YAN YANA
            sığsın diye. Ölçüldü (1024x768): içerik 960px, metin 544 + boşluk
            48 + eylemler 311 = 903px, yan yana; 1400, 1440 ve 1512'de de yan
            yana, 390'da alt alta. Sınırı genişletirsen 1024'te eylemler alt
            satıra düşebilir; ölçmeden değiştirme. */}
        <Reveal className="flex flex-col items-start gap-8 lg:flex-row lg:items-center lg:justify-between lg:gap-12">
          <RevealItem className="max-w-[34rem]">
            <h2
              id="ara-cagri-baslik"
              className="font-display text-bolum-2 leading-[1.12] font-semibold tracking-[-0.03em] text-balance text-t1"
            >
              Hangi ölçekte olursanız olun, ilk ölçüm ücretsiz.
            </h2>
            <p className="mt-4 text-lead leading-relaxed text-t2">
              Sitenizin adresiyle başlayın; paket seçmeden önce nerede
              durduğunuzu görün.
            </p>
          </RevealItem>

          <RevealItem className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-3">
            <Button href="/register" arrow size="lg" data-ana-eylem>
              Ücretsiz başla
            </Button>
            <a
              href="/#fiyat"
              className="group inline-flex min-h-11 items-center gap-1.5 text-sm text-t2 transition-colors duration-200 hover:text-t1"
            >
              Fiyatları incele
              <ArrowRight className="size-4 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5" />
            </a>
          </RevealItem>
        </Reveal>
      </div>
    </section>
  );
}
