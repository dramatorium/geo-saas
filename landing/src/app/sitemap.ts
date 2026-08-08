import type { MetadataRoute } from "next";
import { VAKALAR } from "@/app/basari-hikayeleri/vakalar";
import { SAYFA_TARIHI, type SayfaYolu } from "@/lib/sayfa-tarihleri";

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
      lastModified: SAYFA_TARIHI[x.yol],
      changeFrequency: x.siklik,
      priority: x.oncelik,
    })),
    /* ⚠️ Vaka detaylarının tarihi de tek kaynaktan. Yeni vaka eklendiğinde
       `sayfa-tarihleri.ts`e satırı eklemeyi unutursan TypeScript burada
       patlar — sessizce tarihsiz kalmasındansa build'in kırılması iyi. */
    ...VAKALAR.map((v) => ({
      url: `${SITE}/basari-hikayeleri/${v.dilim}`,
      lastModified: SAYFA_TARIHI[`/basari-hikayeleri/${v.dilim}` as SayfaYolu],
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
  ];
}
