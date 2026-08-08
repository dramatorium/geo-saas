import type { MetadataRoute } from "next";
import { VAKALAR } from "@/app/basari-hikayeleri/vakalar";

/* ——— SITEMAP ———
   ⚠️ CUTOVER TAMAMLANDI (08-08): üretimde artık YALNIZ bu dosya yayında.
      Express'in elle yazılmış `public/sitemap.xml`i (dört adres: `/`,
      `/sss.html`, `/gizlilik.html`, `/kvkk.html`) o gün SİLİNDİ. Geri
      gelirse iki farklı liste yayınlanır — gözcü bunu `sitemap Next'in
      ürettiği sürüm` kontrolüyle izliyor.
   ⚠️ Eski üç `.html` adresi artık kalıcı yönlendirme; sitemap'te yönlendirme
      listelemek istenmeyen bir durum, o yüzden burada yalnız nihai adresler
      var.

   ⚠️⚠️ `lastModified` BİLEREK YOK — "her deploy'da bugünün tarihi" YAZMA.
      Google güvenilmez bulduğu `lastmod` değerlerini tamamen yok sayıyor;
      her yayında tüm sayfaları "değişti" diye işaretlemek kısa vadede
      taranma isteği gibi görünüp uzun vadede sinyali değersizleştiriyor.
      Doğru değer sayfanın GERÇEK son değişim tarihi. Eklenecekse tek
      kaynaktan gelmeli — yasal sayfaların zaten görünür bir "Son güncelleme"
      satırı var; o tarihleri ortak bir modüle taşıyıp hem sayfaya hem buraya
      beslemek gerekir. Elle ikinci bir tarih tablosu tutma, sessizce eskir.

   ⚠️ LİSTE ELLE TUTULUYOR, DOSYA SİSTEMİNDEN TÜRETİLMİYOR. Sebep: `app/`
      altındaki her sayfa indekslenmeli demek değil (ör. panel rotaları
      Express'te ve `noindex` olmalı). Yeni bir indekslenebilir sayfa
      eklediğinde BURAYA DA EKLE; unutulursa belirtisi "sayfa var ama
      sitemap'te yok".
   ⚠️ Vaka detayları `VAKALAR`dan türetiliyor, elle yazılmıyor: yeni vaka
      eklendiğinde sitemap kendiliğinden büyüyor. */

const SITE = "https://www.okamihub.com";

const SABIT: { yol: string; oncelik: number; siklik: MetadataRoute.Sitemap[number]["changeFrequency"] }[] = [
  { yol: "", oncelik: 1, siklik: "weekly" },
  { yol: "/sss", oncelik: 0.9, siklik: "monthly" },
  { yol: "/rehber", oncelik: 0.7, siklik: "monthly" },
  { yol: "/basari-hikayeleri", oncelik: 0.7, siklik: "monthly" },
  { yol: "/blog", oncelik: 0.5, siklik: "weekly" },
  { yol: "/degisiklikler", oncelik: 0.4, siklik: "weekly" },
  { yol: "/kvkk", oncelik: 0.3, siklik: "yearly" },
  { yol: "/gizlilik", oncelik: 0.3, siklik: "yearly" },
  { yol: "/cerezler", oncelik: 0.3, siklik: "yearly" },
  { yol: "/sozlesme", oncelik: 0.3, siklik: "yearly" },
  /* ⚠️ iyzico üye işyeri koşulu gereği zorunlu sayfa; dizinden düşmesin. */
  { yol: "/iade", oncelik: 0.3, siklik: "yearly" },
];

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    ...SABIT.map((x) => ({
      url: `${SITE}${x.yol}`,
      changeFrequency: x.siklik,
      priority: x.oncelik,
    })),
    ...VAKALAR.map((v) => ({
      url: `${SITE}/basari-hikayeleri/${v.dilim}`,
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
  ];
}
