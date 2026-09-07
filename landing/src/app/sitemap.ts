import type { MetadataRoute } from "next";
import { VAKALAR } from "@/app/basari-hikayeleri/vakalar";
import { SAYFA_TARIHI, type SayfaYolu } from "@/lib/sayfa-tarihleri";
import { REHBERLER } from "@/lib/rehberler";
import { blogListesi } from "@/lib/blogVerisi";

/* ——— SITEMAP ———
   ⚠️ CUTOVER TAMAMLANDI (08-08): üretimde artık YALNIZ bu dosya yayında.
      Express'in elle yazılmış `public/sitemap.xml`i (dört adres: `/`,
      `/sss.html`, `/gizlilik.html`, `/kvkk.html`) o gün SİLİNDİ. Geri
      gelirse iki farklı liste yayınlanır — gözcü bunu `sitemap Next'in
      ürettiği sürüm` kontrolüyle izliyor.
   ⚠️ Eski üç `.html` adresi artık kalıcı yönlendirme; sitemap'te yönlendirme
      listelemek istenmeyen bir durum, o yüzden burada yalnız nihai adresler
      var.

   ⚠️⚠️ `lastModified` ARTIK VAR VE `src/lib/sayfa-tarihleri.ts`TEN GELİYOR.
      Aynı dosya yasal sayfaların görünen "Son güncelleme" satırını da
      besliyor — yani tarih TEK yerde. Buraya ikinci bir tarih listesi açma:
      biri metni günceller, sayfadaki tarihi değiştirir, buradakini unutur ve
      Google'a "değişmedi" denir.
      ⚠️ `new Date()` KOYMA. Google güvenilmez bulduğu `lastmod` değerlerini
         tamamen yok sayıyor; her yayında tüm sayfaları "değişti" işaretlemek
         kısa vadede taranma isteği gibi görünüp sinyali değersizleştiriyor.

   ⚠️ LİSTE ELLE TUTULUYOR, DOSYA SİSTEMİNDEN TÜRETİLMİYOR. Sebep: `app/`
      altındaki her sayfa indekslenmeli demek değil (ör. panel rotaları
      Express'te ve `noindex` olmalı). Yeni bir indekslenebilir sayfa
      eklediğinde BURAYA DA EKLE; unutulursa belirtisi "sayfa var ama
      sitemap'te yok".
   ⚠️ Vaka detayları `VAKALAR`dan türetiliyor, elle yazılmıyor: yeni vaka
      eklendiğinde sitemap kendiliğinden büyüyor. */

const SITE = "https://www.okamihub.com";

/* ⚠️ `yol` tipi `SayfaYolu`: burada olup `sayfa-tarihleri.ts`te olmayan bir
   yol yazarsan TypeScript derlemede yakalıyor. İki listenin ayrışması bu
   sayede sessiz kalamıyor. */
const SABIT: { yol: SayfaYolu; oncelik: number; siklik: MetadataRoute.Sitemap[number]["changeFrequency"] }[] = [
  { yol: "", oncelik: 1, siklik: "weekly" },
  { yol: "/sss", oncelik: 0.9, siklik: "monthly" },
  { yol: "/rehber", oncelik: 0.7, siklik: "monthly" },
  /* ——— ÜÇ KATEGORİ KAPISI ———
     ⚠️ `/geo` 08-11'de, `/seo` ve `/danismanlik` 08-19'da açıldı; üçü de
        `kategoriRehberleri(...)` ile 18 rehberi gruplayan liste sayfaları.
        Açılmadan önce ikisi de 404 veriyordu ve altlarındaki 11 rehber
        hiçbir liste sayfasından erişilemiyordu (ölçüm: üretim build'inde
        `/seo` ve `/danismanlik` 404, `/geo` 200).
     ⚠️ Öncelik üçünde de 0.8: aynı işi yapıyorlar, birini öne çıkarmak için
        sebep yok. `/sss` (0.9) hâlâ üstte çünkü 35 sorunun tamamı orada. */
  { yol: "/geo", oncelik: 0.8, siklik: "monthly" },
  { yol: "/seo", oncelik: 0.8, siklik: "monthly" },
  { yol: "/danismanlik", oncelik: 0.8, siklik: "monthly" },
  { yol: "/basari-hikayeleri", oncelik: 0.7, siklik: "monthly" },
  { yol: "/blog", oncelik: 0.5, siklik: "weekly" },
  /* ⚠️ `/degisiklikler` site haritasından çıkarıldı (2026-09-07 kullanıcı
     kararı): sayfa duruyor ve adresle açılıyor, ama arama motoruna da
     tanıtılmıyor. Hero ve footer bağlantıları aynı turda kaldırıldı. */
  { yol: "/kvkk", oncelik: 0.3, siklik: "yearly" },
  { yol: "/gizlilik", oncelik: 0.3, siklik: "yearly" },
  { yol: "/cerezler", oncelik: 0.3, siklik: "yearly" },
  { yol: "/sozlesme", oncelik: 0.3, siklik: "yearly" },
  /* ⚠️ iyzico üye işyeri koşulu gereği zorunlu sayfa; dizinden düşmesin. */
  { yol: "/iade", oncelik: 0.3, siklik: "yearly" },
];

/* ⚠️⚠️ ASENKRON OLDU (08-15): blog yazıları artık veritabanından geliyor.
   `blogListesi()` derleme anında API ayakta olmadığı için BOŞ dönebilir ve
   throw ETMEZ; site haritası o turda blog yazılarını atlar, sonraki
   yenilemede geri gelir. Sayfanın komple kırılmasındansa eksik girdi. */
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  /* ⚠️ `hata` burada BİLEREK yok sayılıyor: site haritası eksik girdiyle
     ayakta kalmalı, komple kırılmasındansa o turda blog yazıları atlanıyor
     (yukarıdaki gerekçe). Liste sayfası ise ikisini AYIRT EDİYOR. */
  const { yazilar } = await blogListesi();
  return [
    ...SABIT.map((x) => ({
      url: `${SITE}${x.yol}`,
      lastModified: SAYFA_TARIHI[x.yol],
      changeFrequency: x.siklik,
      priority: x.oncelik,
    })),
    /* ⚠️ Vaka detaylarının tarihi de tek kaynaktan. Yeni vaka eklendiğinde
       `sayfa-tarihleri.ts`e satırı eklemeyi unutursan TypeScript burada
       patlar — sessizce tarihsiz kalmasındansa build'in kırılması iyi.

       ——— GÖRSEL SITEMAP UZANTISI ———
       ⚠️⚠️ YALNIZ VAKA DETAYINDA VAR, BİLEREK. Sitedeki diğer görseller
          dekoratif (sahne, kurt, kil objeler, panel maketleri); görsel
          sitemap'i ARANAN içerik için, süs için değil. Vaka sonuçları ise
          gerçek içerik: Search Console ve AI motoru ekran görüntüleri,
          hepsi açıklayıcı `alt` metniyle.
       ⚠️⚠️ VİDEO SITEMAP'İ EKLENMEDİ ve eklenmemeli: `public/vid/` altındaki
          11 dosya dekoratif sahne döngüsü, izlenecek içerik değil. Video
          sitemap'i başlık, açıklama, küçük resim ve oynatma sayfası ister;
          dekoratif döngü için doldurmak gürültü olur.
       ⚠️ Next yalnız `<image:loc>` üretiyor, `image:title`/`image:caption`
          ÜRETMİYOR — ve bu DOĞRU: Google 2022'de o etiketlerin desteğini
          bıraktı, bugün sadece `loc` okunuyor. Alt metinler sayfada zaten
          `alt` niteliğinde ve asıl oradan işe yarıyor.
       ⚠️ MUTLAK URL ŞART: `image:loc` göreli yol kabul etmiyor. `SITE` ile
          birleştiriliyor; `v.sonuc[].src` başında `/` ile geliyor. */
    ...VAKALAR.map((v) => ({
      url: `${SITE}/basari-hikayeleri/${v.dilim}`,
      lastModified: SAYFA_TARIHI[`/basari-hikayeleri/${v.dilim}` as SayfaYolu],
      changeFrequency: "monthly" as const,
      priority: 0.6,
      images: v.sonuc.map((k) => `${SITE}${k.src}`),
    })),
    /* ——— REHBERLER ———
       ⚠️ `REHBER_VAR` (sss.ts) ile bu liste ELLE eşleşiyor: burada olup orada
          olmayan rehberin sayfası var ama SSS'ten bağlantısı yok; tersi ise
          404 bağlantı üretir. İkisini birlikte güncelle. */
    ...REHBERLER.map((r) => ({
      url: `${SITE}/${r.slug}`,
      lastModified: r.guncelleme,
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
    /* ——— BLOG YAZILARI ——— tarih artık veritabanından. */
    ...yazilar.map((y) => ({
      url: `${SITE}/blog/${y.dilim}`,
      lastModified: y.yayinTarihi ?? undefined,
      changeFrequency: "yearly" as const,
      priority: 0.5,
    })),
  ];
}
