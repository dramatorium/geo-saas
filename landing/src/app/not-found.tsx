import { Button } from "@/components/ui/Button";
import { KurtKlip } from "@/components/ui/KurtKlip";

/* ——— 404 ———
   Next'in varsayılan sayfası saf siyah zeminde İngilizce "404 | This page
   could not be found." basıyordu — ne sayfanın paletiyle ne diliyle ilgisi
   vardı. Bu sürüm sitenin kendi yüzeyini (`bg`, #1b1b1e) ve dilini kullanıyor.

   ⚠️ KURT METNİN ORTASINDA, kasıtlı: üstte "Uh-oh", altta soru. Karakter
      cümlenin içine giriyor, süs olarak kenarda durmuyor.
      Klip: kafa aşağıda → üzgün üzgün bize bakıyor → hayır der gibi başını
      sallıyor → tekrar aşağı. 66 kare / 2,75 sn.
      ⚠️ Döngü aralığı (kaynak klipte f55→f120) GÖZLE değil PİKSEL FARKIYLA
         seçildi: aday başlangıç/bitiş çiftleri arasında en düşük RMS farkı
         veren aralık alındı (16,9 — rastgele çiftte 26,5). Kısaltıp uzatırken
         dikiş görünür hâle gelebilir.

   ⚠️⚠️ KLİBİN ZEMİNİ BU SAYFANIN RENGİNE (#1b1b1e) KALİBRE EDİLDİ (dosyaya
      yazılan girdi 25,26,29). Sayfanın zeminini değiştirirsen video kutusu
      görünür hâle gelir — klibi yeniden üretmen gerekir. Footer'daki kurt
      `panel` için kalibre olduğu için buraya konulamaz, bilerek ayrı dosya.

   ⚠️ NAV VE FOOTER YOK, bilerek: footer'ın `--footer-bindirme` mekaniği
      kendinden önce 92svh'lik bir bölüm olduğunu varsayıyor (#iletisim'in
      üzerine biniyor). Bu kısa sayfada negatif marj tutunacak bir şey
      bulamaz ve düzen bozulur. Çıkış yolu tek butonla veriliyor. */

/* ⚠️⚠️ ZEMİN `bg-bg` (#1b1b1e) DEĞİL, HAM #191c1e — bilinçli bir ters çevirme.
   Klibin zemini kodlama sonrası ekranda tam olarak #191c1e çıkıyor (ölçüldü:
   25,28,30 · piksel aralığı 25-25, yani tek renk). Videonun rengini sayfaya
   kovalamak yerine SAYFAYI VİDEOYA eşitledim; fark sıfırlandı, kutu
   matematiksel olarak görünmez oldu.
   ⚠️ `--color-bg` TOKEN'INA DOKUNMA: sayfa genelinde kullanılıyor, oynatırsan
      ana sayfa da kayar. Bu değer YALNIZ bu sayfaya ait.
   ⚠️ Afiş görseli (reduce-motion) AYRI kalibre edildi: webp yolu videodan
      farklı çıkıyordu (24,26,28), kaynak kare +1/+2/+2 telafiyle yeniden
      kodlandı.
   ⚠️ Klibi yeniden üretirsen bu hex'i de yeniden ölç. */
export default function NotFound() {
  return (
    <main className="izgara-hafif grid min-h-svh place-items-center bg-[#191c1e] px-[var(--gutter)] py-16">
      <div className="flex flex-col items-center text-center">
        <p className="font-display text-[clamp(2.75rem,9vw,5rem)] leading-none font-bold tracking-tight text-t1">
          Uh-oh
        </p>

        {/* ⚠️ ÜSTTE negatif marj, ALTTA POZİTİF — ikisi ayrı iş, eşitleme.
            Klibin kadrajında figürün üstünde ve altında pay var (maske için
            bilerek bırakıldı; ayak tabanı karenin %89,5'inde, yani altta ~37px
            boş kutu kalıyor).
            ÜSTTE `-mt`: klibin tepesindeki ~%9'luk boş payı kısmen geri alır.
            ⚠️ ÖNCE -8 (`-mt-8`) İDİ VE FAZLAYDI: kurdun kafa çizgisi tam
               "Uh-oh"un dibine değiyordu (hesap: kutu tepesi metnin 32px
               üstünde başlıyor, kafa kutunun %9'unda ⇒ aradaki boşluk 1px).
               -2'ye çekilince kafa metinden ~24px aşağı iniyor; blok dikey
               ortalandığı için "Uh-oh" da yukarı çıkıyor. Kullanıcı
               "bunu biraz yukarı çek" dedi.
            ALTTA `mb`: önce burada da negatif marj vardı (`-my-6`) ve soru
            cümlesi kurdun ayaklarına yapışıyordu — görünen boşluk 37−24 = 13px
            kalmıştı. Kullanıcı "yazı ve butonu aşağıya al" dedi. */}
        <KurtKlip
          webm="/vid/kurt-uzgun.webm"
          mp4="/vid/kurt-uzgun.mp4"
          afis="/img/kurt-uzgun-afis.webp"
          en={520}
          boy={696}
          /* ⚠️ Yatay pay ÖLÇÜLDÜ: sol %22,0 · sağ %22,5 — footer klibinin iki
             katı. Dar bırakılınca kenarda çizgi görünüyordu. */
          tuyX={18}
          className="-mt-2 mb-4 w-[clamp(190px,42vw,260px)]"
        />

        <h1 className="text-lead leading-relaxed text-t2 measure-wide">
          Böyle bir sayfa var mı gerçekten?
        </h1>

        {/* ⚠️ `h1` YUKARIDAKİ CÜMLE, "Uh-oh" DEĞİL. Ekran okuyucu ve arama
            motoru için sayfanın başlığı bilgi taşıyan cümle olmalı; "Uh-oh"
            bir ünlem, tek başına ne olduğunu söylemiyor. */}
        <Button href="/" arrow className="mt-11">
          Ana sayfaya dön
        </Button>
      </div>
    </main>
  );
}
