import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "@/components/ui/Icons";

/**
 * ANLAT · O6 · ÇAĞRI BANDI (kapanış kartı)
 *
 * Kullanıcıya somut bir adım teklif eden kart. Giriş, masa sahnesi, bento ve
 * süreç anlatıyı kuruyor; bu kart o anlatının karşılığı olan eylemi veriyor.
 *
 * ⚠️ YERİ DEĞİŞİYOR (2026-09-13, kullanıcının onayladığı plan: "kapanış
 *    kartını SSS sonrasına taşı"). Önce Anlat bloğunun sonundaydı; yeni yeri
 *    sayfada SSS ile İletişim arası. Taşıma page.tsx ve Anlat.tsx'te yapılıyor,
 *    bu dosyada konuma bağlı tek şey "Fiyatları incele" çapası (aşağıdaki not).
 * ⚠️ `id="kapanis"` (2026-09-13): mobil alt çubuk (`MobilKabuk.tsx`) kartı bu
 *    kimlikten tanıyor ve kart ekrandayken çekiliyor. Taşımadan sonra kart
 *    İletişim'in hemen üstündeki kapanış çağrısı oldu ama izlenmiyordu;
 *    390x844'te kartın "Ücretsiz başla"sı ekranın ortasındayken çubuğun
 *    "Başla"sı da açıktı (ölçüldü). Kimliği değiştirirsen orayı da değiştir.
 *
 * ⚠️ NEDEN EKLENDİ: blok bir değer anlatısı kuruyordu ama hiçbir şey teklif
 *    etmeden bitiyordu. İncelenen her landing deseninde ortak nokta şu:
 *    CTA anlatıdan SONRA gelir. Bu bandı kaldırırsan blok yine "okunur" ama
 *    hiçbir yere çıkmaz.
 *
 * ⚠️⚠️ SOSYAL REFERANS YOK VE BU BİLİNÇLİ. Desen önerileri müşteri yorumu, puan
 *    ortalaması ve garanti öneriyordu; üçü de bu üründe UYDURMA olurdu.
 *    Buraya "X marka kullanıyor", "%N artış", "memnun kalmazsanız iade" gibi
 *    bir satır EKLEME. Gerçek bir referans çıkarsa ayrı bir bölüm olarak gelir.
 *
 * ⚠️ DÜĞME STİLİ HERO'DAN KOPYALANDI, yeniden yazılmadı (`Hero.tsx`in ana
 *    düğmesi). İkisi aynı eylemi (ücretsiz başlama) temsil ediyor ve farklı
 *    görünürlerse sayfa iki ayrı sistem gibi okunuyor. Hero'daki değişirse
 *    burası da değişmeli.
 * ⚠️ İKİNCİL BAĞLANTI DA HERO'DAN (2026-09-13). "Fiyatları incele" altı
 *    çizili, soluk (`text-t3`), dolgusuz bir satırdı; 89x20px ölçüldü (1512px),
 *    hem dokunma hedefi küçüktü hem Hero'daki aynı bağlantıdan farklı
 *    görünüyordu. Artık Hero'daki gibi ok ikonlu, `text-t2`, 44px yüksek.
 * ⚠️ Metin ürünün gerçekten verdiğini söylüyor: ücretsiz kademede bir manuel
 *    tarama var. "Sınırsız", "anında rapor" gibi bir vaat yazma.
 */

/* ⚠️ MAT KURT (2026-09-12 kullanıcı kararı): markanın kendi 3B modelinin
   render'ı, higgsfield ile üretilmiş parlak tüylü sürüm DEĞİL. Kaynak ve
   üretim yöntemi Bento.tsx dosya başında. Açık avuçlu poz bilerek seçildi:
   burası davet eden bir band, işaret eden poz emreder gibi okunuyor.
   ⚠️ Eski `cagri.webp` SİLİNMEDİ ama kullanılmıyor. */
const GORSEL = "/img/anlat/kurt-mat-kalkan.webp";

export function Cagri() {
  return (
    <section
      id="kapanis"
      /* ⚠️ ALT DOLGU SIFIR (2026-09-13). Kart SSS ile İletişim arasına taşınınca
         `band-genis`in alt 128px'i İletişim bandının üst 96px'iyle birleşip
         kart ile "İletişim" başlığı arasında ~220px boşluk bırakıyordu (mobilde
         ~150px). Aradaki pay artık yalnız İletişim bandının kendi üst dolgusu.
         Geri almak için `pb-0`ı sil. */
      className="band-genis pb-0"
      aria-labelledby="anlat-cagri-baslik"
    >
      <div className="wrap">
        <div className="relative mx-auto max-w-[1080px] overflow-hidden rounded-big bg-panel ring-1 ring-white/8">
          {/* ⚠️ Alt dolgu YOK (`pb-0`) ve görsel sütunu `self-end`: maskot kartın alt
                kenarına BASIYOR. Bir tur dolgu bırakıldı ve karakter kartın
                ortasında havada duruyordu, zemini olmayan bir figür gibi. */}
          <div className="grid items-end gap-8 p-9 pb-0 sm:p-12 sm:pb-0 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:gap-8 lg:p-14 lg:pb-0">
            <div className="pb-9 sm:pb-12 lg:pb-14">
              <p className="etiket">Sıradaki adım</p>
              <h2
                id="anlat-cagri-baslik"
                className="mt-5 font-display text-bolum-2 leading-[1.12] font-semibold tracking-[-0.03em] text-balance text-t1"
              >
                Yapay zekâ sizi görüyor mu?
              </h2>
              <p className="mt-4 max-w-[38ch] text-lead leading-relaxed text-t3">
                Sitenizin adresini girin, ilk ölçümü birlikte yapalım. Kurulum
                dört adım, ücretsiz kademede bir tarama hakkınız var.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-x-7 gap-y-4">
                {/* Sınıf dizesi Hero'nun ana düğmesiyle AYNI. Değiştirmen
                    gerekirse ikisini birlikte değiştir. */}
                <Link
                  href="/register"
                  className="inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-full bg-mavi px-8 text-[0.975rem] font-semibold text-white transition-colors duration-200 hover:bg-mavi-parlak focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mavi"
                >
                  Ücretsiz başla
                </Link>
                {/* ⚠️ ÇAPA `/#fiyat`, ÇIPLAK `#fiyat` DEĞİL (2026-09-13). Kart
                    taşınıyor; ana sayfa dışında bir yere düşerse çıplak çapa
                    hiçbir yere gitmez (kural Nav.tsx `LINKS` notunda). Sınıf
                    dizesi Hero'daki "Fiyatları incele" ile AYNI. */}
                <Link
                  href="/#fiyat"
                  className="group inline-flex min-h-11 items-center gap-1.5 text-sm text-t2 transition-colors duration-200 hover:text-t1"
                >
                  Fiyatları incele
                  <ArrowRight className="size-4 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5" />
                </Link>
              </div>
            </div>

            {/* ⚠️ Görsel dekoratif: anlamı metin taşıyor, `alt` boş ve
                `aria-hidden`. Anlamlı bir bilgi taşısaydı alt metni olurdu. */}
            <div
              aria-hidden
              className="relative mx-auto h-56 w-full max-w-[20rem] sm:h-64 lg:h-[19rem] lg:max-w-[22rem]"
            >
              <Image
                src={GORSEL}
                alt=""
                fill
                sizes="(max-width: 1024px) 60vw, 22rem"
                className="object-contain object-bottom"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
