/* ——— SSS / BİLGİ MERKEZİ — VERİ MODELİ ———
   `/sss` sayfasının tek içerik kaynağı. Bileşenin içine gömülü DEĞİL, çünkü
   aynı veri ilerde başka yerlerde de kullanılacak: arama, kategori filtresi,
   rehber sayfalarındaki "ilgili sorular" bloğu, hizmet iniş sayfaları.

   ⚠️⚠️ REHBER BAĞLANTISI YALNIZCA REHBER GERÇEKTEN VARSA GÖSTERİLİR.
      Bir sorunun `rehber` alanı dolu olması bağlantının çıkacağı anlamına
      GELMEZ; `REHBER_VAR` kümesinde de olmak zorunda. Sebebi basit: olmayan
      sayfaya bağlantı 404 üretir ve bu sayfanın tüm işi iç bağlantı ağı kurmak.
      Rehberi yazdığında slug'ı `REHBER_VAR`a ekle, bağlantı kendiliğinden
      belirir. Başka hiçbir yeri değiştirmen gerekmez.

   ⚠️ AYNI ARAMA NİYETİ = AYNI REHBER. Altı ayrı "ChatGPT'de nasıl görünürüm"
      varyantı için altı sayfa açmak kanibalizasyon üretir; hepsi tek rehbere
      bakıyor ve o rehberin içinde H2/H3 bölümleri oluyor. `rehber` alanını
      doldururken bu kuralı boz​ma.

   ⚠️ EM DASH (—) VE EN DASH (–) YASAK — kullanıcının açık kuralı, tüm görünür
      metinler için geçerli. Cevap yazarken virgül, noktalı virgül, iki nokta
      ya da ayrı cümle kullan.

   ⚠️ CEVAPLAR ÜRÜNÜN GERÇEKTEN YAPTIĞINI ANLATIR. Bu depoda daha önce
      karşılığı olmayan iddialar (otomatik yeniden ölçüm, koşulsuz deploy)
      eleniyordu. Yeni cevap yazarken önce `Pricing.tsx` matrisine ve
      `config/plans.js`e bak. */

export type SssKategoriId = "danismanlik" | "geo" | "seo";

export type SssKategori = {
  id: SssKategoriId;
  /** H2 olarak basılıyor, ayrıca kategori navigasyonunda ve `#` çapasında. */
  ad: string;
  /** Kategori altındaki tek cümlelik çerçeve. */
  ozet: string;
  /** Bu kategorinin işaret ettiği hizmet sayfası. Yoksa `null`. */
  hizmet: { et: string; href: string } | null;
};

export type SssGirdi = {
  /** Çapa ve React anahtarı. Türkçe karakter içermez, değiştirme: dış
      bağlantılar `#soru-id` biçiminde buraya gelebilir. */
  id: string;
  kategori: SssKategoriId;
  soru: string;
  /** 2 ile 4 arası kısa paragraf. İlk cümle soruya doğrudan cevap verir. */
  cevap: string[];
  /** Arama kutusunda eşleşecek ek kelimeler. Soru ve cevap zaten taranıyor;
      buraya yalnız metinde geçmeyen eşanlamlılar ve İngilizce karşılıklar. */
  anahtar: string[];
  /** Detaylı rehberin slug'ı (baştaki `/` olmadan). Boşsa rehber yok. */
  rehber?: string;
  /** Bağlantının metni. Yazılmazsa genel bir etiket üretilir. */
  rehberEt?: string;
};

/* ⚠️⚠️ REHBER KAYDI — BURASI BAĞLANTILARIN ANAHTARI.
   Yalnızca GERÇEKTEN YAYINDA olan rehberlerin slug'ı burada durur. Boş küme,
   hiçbir rehber bağlantısının render edilmediği anlamına gelir; sayfa yine
   çalışır, sadece "Detaylı rehberi inceleyin" satırları çıkmaz.
   ⚠️ Slug eklerken `landing/src/app/<slug>/page.tsx` dosyasının GERÇEKTEN var
      olduğundan emin ol. Buraya yazıp sayfayı yazmamak 404 üretir. */
export const REHBER_VAR: ReadonlySet<string> = new Set<string>([
  // Henüz yayında rehber yok. İlkini yazınca slug'ını buraya ekle.
]);

export function rehberVar(slug?: string): slug is string {
  return !!slug && REHBER_VAR.has(slug);
}

export const SSS_KATEGORILER: SssKategori[] = [
  {
    id: "danismanlik",
    ad: "Yapay zekâ danışmanlığı",
    ozet: "Yapay zekâyı işinize nereden ve nasıl sokacağınıza dair temel sorular.",
    hizmet: null,
  },
  {
    id: "geo",
    ad: "GEO ve yapay zekâ görünürlüğü",
    ozet: "AI cevaplarında görünmek, ölçmek ve rakiplerle aranızdaki farkı kapatmak.",
    /* ⚠️ Fiyat bölümü ana sayfada bir çapa; ayrı bir hizmet sayfası açılırsa
       burayı ona çevir. Var olmayan sayfaya bağlanma. */
    hizmet: { et: "GEO paketlerini gör", href: "/#fiyat" },
  },
  {
    id: "seo",
    ad: "SEO ve içerik stratejisi",
    ozet: "Klasik aramanın hâlâ neden önemli olduğu ve GEO ile nasıl birleştiği.",
    hizmet: { et: "SEO paketlerini gör", href: "/#fiyat" },
  },
];

/* ⚠️ İÇERİK AŞAĞIDA, `SSS` dizisinde. Ayrı dosyaya bölünmedi: 35 girdi tek
   dosyada okunabilir kalıyor ve arama/filtre tek yerden besleniyor. 100'ü
   geçerse kategori başına ayrı dosya + tek `index` daha iyi olur. */
export const SSS: SssGirdi[] = [];

/** Kategorisine göre gruplayıp sayfadaki sırayla döndürür. */
export function sssGruplu(): { kategori: SssKategori; girdiler: SssGirdi[] }[] {
  return SSS_KATEGORILER.map((k) => ({
    kategori: k,
    girdiler: SSS.filter((s) => s.kategori === k.id),
  }));
}
