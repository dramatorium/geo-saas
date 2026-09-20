import type { Metadata } from "next";
import Link from "next/link";
import { YaziSayfasi } from "@/components/ui/YaziSayfasi";
import { YaziPaneliGirisi } from "@/components/ui/YaziPaneliGirisi";
import { blogListesi, tarihYaz } from "@/lib/blogVerisi";

export const metadata: Metadata = {
  /* ⚠️ 09-19: biçim "| Okami Hub" (kullanıcı SEO isteği). Tekil yazı
     sayfasıyla (`/blog/[dilim]`) aynı kalmak zorunda. */
  /* ⚠️ 09-20: sıra TERSİNE döndü (PDF çalışması): marka ÖNDE.
     Eskisi "Blog | Okami Hub". Tekil yazı sayfasıyla aynı kalmak zorunda. */
  title: "Okami Hub | Blog",
  description:
    "AI motorlarında görünürlük üzerine notlar: neyi nasıl ölçüyoruz, ne işe yarıyor, ne yaramıyor.",
  /* ⚠️⚠️ CANONICAL BURADA OLMAK ZORUNDA. Kök `layout.tsx` `canonical: "/"`
     taşıyor ve tanımlamayan sayfa onu MİRAS ALIYOR — yani Google'a "bu sayfa
     ana sayfanın kopyası" deniyor. 08-09'da beş sayfada birden ölçüldü
     (`/rehber`, `/blog`, `/basari-hikayeleri`, `/degisiklikler`,
     `/basari-hikayeleri/[dilim]`). Yeni sayfa eklerken ATLAMA. */
  alternates: { canonical: "/blog" }
};

/* ——— BLOG ———
   ⚠️⚠️ LİSTE BİLEREK BOŞ. Örnek/temsili yazı BAŞLIĞI bile konmadı: olmayan
      yazıya bağlantı 404 üretir, "yakında" diyen sahte kart ise ürünü terk
      edilmiş gösterir.

   ⚠️ BU SAYFA BİR TAAHHÜT. Blog, changelog'dan farklı olarak sürekli emek
      istiyor; üç ay güncellenmeyen bir blog, hiç olmayan bloktan daha kötü
      görünüyor — özellikle sattığın şey "taze içerik AI'da görünür kılar"
      olduğunda. İlk üç yazıyı yazmadan footer bağlantısını kalıcı sayma.

   ⚠️ ÜRÜNLE İLİŞKİSİ: burada yayımlanan her yazı aynı zamanda kendi ürününün
      test alanı — yapısal sinyalleri kendi blogunda deneyip ölçebilirsin.
      Yazı formatı belirlenirken bunu düşün (başlık hiyerarşisi, tarih, yazar,
      şema işaretlemesi).

   ⚠️ GİRDİ FORMATI: { dilim, baslik, ozet, tarih }. Yazı gövdeleri için ayrı
      bir `blog/[dilim]/page.tsx` gerekecek — bugün yok, ilk yazıyla birlikte
      açılmalı. */
/* ⚠️ Yazılar artık VERİTABANINDA (`BlogYazisi`) ve panelden yazılıyor
   (`/yazipaneli`). Liste yeni -> eski sıralı geliyor; sıralamayı sunucu
   yapıyor, burada tekrar sıralama. */

/* ⚠️⚠️ VERİ ARTIK VERİTABANINDAN (08-15). Sabit dizi yerine Express'ten
   çekiliyor; gerekçe ve derleme-anı tuzağı `lib/blogVerisi.ts` başında.
   ⚠️ `revalidate`: sayfa statik kalmaya devam ediyor, panelden yayınlanınca
      Express `/api/yenile` ile önbelleği anında düşürüyor. */
export const revalidate = 300;

export default async function Blog() {
  const { yazilar, hata } = await blogListesi();
  /* ⚠️⚠️ OKUNAMAYAN LİSTE "YAZI YOK" DEMEK DEĞİL (08-20, canlıda ölçüldü).
     Yayın sonrası yeniden üretimde tek çekim boş döndü ve Next BOŞ RENDER'I
     ÖNBELLEĞE ALDI: yedi yazı dururken sayfa "İlk yazı hazırlanıyor" diyordu,
     yani ürün kendini terk edilmiş gösteriyordu. `hata` dalında farklı cümle
     basılıyor ve önbelleğe alınmıyor (aşağıdaki `noStore`). */
  return (
    <YaziSayfasi
      baslik="Blog"
      /* Panele giriş: navbarda YOK, bilerek (kullanıcı kararı). Yalnız blog
         yüzeyinde ve sağ üstte duruyor.
         ⚠️ Hedef BLOG paneli. Güncellemelerin kendi paneli var; ikisini
            karıştırma (gerekçe `YaziPaneliGirisi` tanımında). */
      sagUst={<YaziPaneliGirisi hedef="/yazipaneli" etiket="Blog paneline giriş" />}
      ozet="AI motorlarında görünürlük üzerine notlar: neyi nasıl ölçüyoruz, ne işe yarıyor, ne yaramıyor."
      giris="Yapay zekâ görünürlüğü hızlı değişen bir alan ve etrafında çok kesin konuşan var. Burada yalnız ölçtüğümüz, tekrarlayabildiğimiz ve kaynağını gösterebildiğimiz şeyleri yazıyoruz. Bir iddia ölçülmediyse ölçülmediğini söylüyoruz."
      bosluk={hata
        ? "Yazı listesi şu anda alınamadı. Birkaç saniye sonra sayfayı yenileyin."
        : "İlk yazı hazırlanıyor. Burada ölçüme dayanan, tekrarlanabilir şeyler yayımlanacak; genel geçer SEO tavsiyesi değil."}
    >
      {yazilar.length > 0 ? (
        <ul className="border-line/60 flex flex-col border-t">
          {yazilar.map((y) => (
            <li key={y.dilim} className="border-line/60 border-b">
              <Link href={`/blog/${y.dilim}`} className="group block py-7">
                <time dateTime={y.yayinTarihi ?? undefined} className="lab" suppressHydrationWarning>
                  {tarihYaz(y.yayinTarihi)}
                </time>
                <h2 className="text-t1 mt-2 text-h4 transition-colors duration-200">
                  {y.baslik}
                </h2>
                <p className="text-t2 mt-2 max-w-prose text-sm leading-relaxed">{y.ozet}</p>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </YaziSayfasi>
  );
}
