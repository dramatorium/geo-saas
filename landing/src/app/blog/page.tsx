import type { Metadata } from "next";
import { YaziPaneliGirisi } from "@/components/ui/YaziPaneliGirisi";
import { blogListesi } from "@/lib/blogVerisi";
import { BlogListe } from "@/components/landing/BlogListe";
import { MaketNav } from "@/components/landing/MaketNav";
import { MaketKunye } from "@/components/landing/MaketKunye";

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

/* ⚠️⚠️ SAYFA `AltSayfa` KABUGUNU KULLANMIYOR (2026-09-30). Kullanici blog
   sayfasini referans bir duzene gore yeniden istedi; o duzen tam genislikte
   bir ust blok ve kendi izgaralarini tasiyor, `AltSayfa`nin dar yazi kabina
   sigmiyor. Ust menu ve kunye yine ORTAK bilesenler, yani site geneliyle
   tutarli; degisen yalnizca aradaki govde.
   ⚠️ `YaziPaneliGirisi` DURUYOR ama yeri degisti: yeni ust blok ortali
      oldugu icin sag ust koseden "Tum yazilar" basligina tasindi. Bir ara
      tamamen cikarilmisti ve `test/blog-paneli.test.js` yakaladi; o nobetci
      her yazi yuzeyinde kendi paneline GORUNUR bir yol olmasini sart
      kosuyor.
   ⚠️ `<main id="main">` SART: layouttaki "icerige atla" baglantisi o capaya
      gidiyor. */

export default async function Blog() {
  const { yazilar, hata } = await blogListesi();
  /* ⚠️⚠️ OKUNAMAYAN LISTE "YAZI YOK" DEMEK DEGIL (08-20, canlida olculdu).
     Yayin sonrasi yeniden uretimde tek cekim bos dondu ve Next BOS RENDER'I
     ONBELLEGE ALDI: yedi yazi dururken sayfa "Ilk yazi hazirlaniyor" diyordu.
     `hata` dalinda farkli cumle basiliyor. */
  return (
    <>
      <MaketNav />
      <main id="main">
        <BlogListe
          yazilar={yazilar}
          bosluk={
            hata
              ? "Yazı listesi şu anda alınamadı. Birkaç saniye sonra sayfayı yenileyin."
              : "İlk yazı hazırlanıyor. Burada ölçüme dayanan, tekrarlanabilir şeyler yayımlanacak; genel geçer SEO tavsiyesi değil."
          }
          /* ⚠️ Hedef BLOG paneli. Guncellemelerin kendi paneli var; ikisini
             karistirma (gerekce `YaziPaneliGirisi` taniminda). */
          panelGirisi={<YaziPaneliGirisi hedef="/yazipaneli" etiket="Blog paneline giriş" />}
        />
      </main>
      <MaketKunye />
    </>
  );
}
