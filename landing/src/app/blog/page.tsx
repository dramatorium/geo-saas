import type { Metadata } from "next";
import Link from "next/link";
import { YaziSayfasi } from "@/components/ui/YaziSayfasi";

export const metadata: Metadata = {
  title: "Blog · Okami",
  description:
    "AI motorlarında görünürlük üzerine notlar: neyi nasıl ölçüyoruz, ne işe yarıyor, ne yaramıyor.",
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
type Yazi = { dilim: string; baslik: string; ozet: string; tarih: string };

const YAZILAR: Yazi[] = [];

const TR = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric" });

export default function Blog() {
  return (
    <YaziSayfasi
      baslik="Blog"
      ozet="AI motorlarında görünürlük üzerine notlar: neyi nasıl ölçüyoruz, ne işe yarıyor, ne yaramıyor."
      bosluk="İlk yazı hazırlanıyor. Burada ölçüme dayanan, tekrarlanabilir şeyler yayımlanacak; genel geçer SEO tavsiyesi değil."
    >
      {YAZILAR.length > 0 ? (
        <ul className="border-line/60 flex flex-col border-t">
          {YAZILAR.map((y) => (
            <li key={y.dilim} className="border-line/60 border-b">
              <Link href={`/blog/${y.dilim}`} className="group block py-7">
                <time dateTime={y.tarih} className="lab" suppressHydrationWarning>
                  {TR.format(new Date(y.tarih))}
                </time>
                <h2 className="text-t1 group-hover:text-ac mt-2 text-h4 transition-colors duration-200">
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
