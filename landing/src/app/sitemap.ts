import type { MetadataRoute } from "next";
import { VAKALAR } from "@/app/basari-hikayeleri/vakalar";

/* ——— SITEMAP ———
   ⚠️⚠️ BUGÜN İKİ SITEMAP VAR VE BU BİLİNÇLİ BİR GEÇİŞ DURUMU:
     · `public/sitemap.xml` (Express) — ÜRETİMDE YAYINDA OLAN. Dört adres
       listeliyor: `/`, `/sss.html`, `/gizlilik.html`, `/kvkk.html`.
     · Bu dosya (Next) — cutover'da devralacak olan.
   Caddy'de Next rotası olmadığı sürece üretimde Express'inki geçerli. Cutover
   günü `public/sitemap.xml` SİLİNMELİ, yoksa iki farklı liste yayınlanır.
   ⚠️ Express'in listesindeki üç `.html` adresi artık kalıcı yönlendirme;
      sitemap'te yönlendirme listelemek istenmeyen bir durum, o yüzden burada
      yalnız nihai adresler var.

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
