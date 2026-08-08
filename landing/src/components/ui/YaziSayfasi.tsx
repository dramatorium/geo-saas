import Link from "next/link";
import { ArrowRight } from "@/components/ui/Icons";
import { AltSayfa } from "@/components/ui/AltSayfa";

/* ——— İÇERİK SAYFASI KABUĞU ———
   Değişiklikler, Blog ve Başarı hikayeleri aynı iskeleti paylaşıyor: dar ölçü,
   üstte başlık, altta içerik ya da boş durum, en altta ana sayfaya dönüş.

   ⚠️ NAV VE FOOTER ARTIK VAR (kullanıcı isteği). Önceki hâlinde yoktu ve
      gerekçesi şuydu: "footer'ın `--footer-bindirme` mekaniği kendinden önce
      92svh'lik bir bölüm olduğunu varsayıyor, bu kısa sayfalarda negatif marj
      tutunacak yer bulamıyor". Gerekçe DOĞRUYDU — bu yüzden footer bindirmesi
      opsiyonel hâle getirildi ve `AltSayfa` kabuğu onu kapalı veriyor.
      Nav/footer'ı buraya elle yazma, kabuk zaten sarıyor.
   ⚠️ Alttaki "Ana sayfaya dön" bağlantısı KALDI: footer geldi diye gereksiz
      değil — uzun bir listenin dibinde okuyucu footer'a inmeden çıkabilmeli.

   ⚠️⚠️ BOŞ DURUM ÖZÜR DİLEMİYOR. "Henüz içerik yok, yakında!" yazan sayfa
      ürünü terk edilmiş gösterir — özellikle konumlandırması "sürekli ölçüyoruz,
      taze veri veriyoruz" olan bir üründe. Bunun yerine sayfanın NE OLACAĞINI
      söyleyen bir cümle var; ziyaretçi boşluğu değil niyeti okuyor.
      ⚠️ İçerik eklenene kadar footer bağlantısını görünür tutmak bilinçli bir
         risk: boş sayfa gören ziyaretçi ürünü genç sanır. Kabul edilebilir,
         ama ilk girdiyi geciktirme. */

export function YaziSayfasi({
  baslik,
  ozet,
  bosluk,
  children,
}: {
  baslik: string;
  ozet: string;
  /** İçerik yokken gösterilecek tek cümle — sayfanın ne olacağını söyler. */
  bosluk: string;
  children?: React.ReactNode;
}) {
  const bos = !children;
  return (
    <AltSayfa>
      {/* ⚠️ `id="main"` — kök layout'taki "İçeriğe geç" atlama bağlantısı
          `#main`e bakıyor. Ana sayfada bu id vardı, alt sayfalarda YOKTU:
          bağlantı hiçbir yere gitmiyordu. Nav gelince atlama bağlantısının
          işlevi asıl şimdi başlıyor, o yüzden burada. */}
      <main id="main" className="band bg-bg izgara-hafif min-h-svh">
        <div className="wrap">
          <div className="measure-wide">
            <h1 className="baslik-duz text-h2 text-t1">
              {baslik}
            </h1>
            <p className="text-lead mt-4 leading-relaxed text-t2">{ozet}</p>
          </div>

          <div className="mt-12">
            {bos ? (
              <p className="measure-wide text-t3 border-line-2 border-t pt-8 text-sm leading-relaxed">
                {bosluk}
              </p>
            ) : (
              children
            )}
          </div>

          <Link
            href="/"
            className="text-ac hover:text-ac-dim mt-14 inline-flex min-h-11 items-center gap-2 text-sm font-semibold transition-colors duration-200"
          >
            Ana sayfaya dön
            <ArrowRight className="size-4" />
          </Link>
        </div>
      </main>
    </AltSayfa>
  );
}
