# SEO / GEO RAPORU — okamihub.com

**Tarih:** 2026-08-09 · **Yöntem:** 17 canlı sayfa Playwright ile tarandı + dış kaynak araştırması.
**Kural:** buradaki her sayı ölçüldü. Ölçülmemiş şey "tahmin" diye işaretli.

---

## 0. ÖZET — üç cümle

1. **Teknik hijyen iyi durumda**: 17 sayfanın hepsi 200, tek H1, başlık atlaması yok, `alt` eksiği yok, canonical ve `og:image` her yerde var.
2. **En büyük kayıp yapısal veride**: `/sss`'te **35 soru** var ama **`FAQPage` şeması yok**; sitede `Organization` ve `WebSite` şeması da yok. Yapay zekâ motorlarının kaynak seçerken en çok güvendiği katman bu.
3. **Asıl darboğaz teknik değil, otorite**: araştırma, AI alıntılarının yalnız **%38'inin ilk-10 organik sonuçtan** geldiğini gösteriyor. Yani sıralama tek başına yetmiyor; marka arama hacmi ve site dışı varlık gerekiyor.

---

## 1. ÖLÇÜLEN MEVCUT DURUM

| Sayfa | Kod | TTFB | Başlık | Açıklama | JSON-LD | Kelime |
|---|---|---|---|---|---|---|
| `/` | 200 | 657ms | 54 | **169** ⚠ | SoftwareApplication | 1204 |
| `/sss` | 200 | **1341ms** ⚠ | 55 | 140 | Breadcrumb + SoftwareApp | 360 |
| `/rehber` | 200 | 162ms | 24 | 88 | SoftwareApplication | 502 |
| `/blog` | 200 | 103ms | 12 | 94 | SoftwareApplication | **129** ⚠ |
| `/basari-hikayeleri` | 200 | 105ms | 25 | 87 | SoftwareApplication | **143** ⚠ |
| `/basari-hikayeleri/lagant-yapi` | 200 | 106ms | **80** ⚠ | **306** ⚠ | SoftwareApplication | 544 |
| `/degisiklikler` | 200 | 106ms | 21 | **60** ⚠ | SoftwareApplication | **86** ⚠ |
| `/geo/chatgptte-nasil-gorunulur` | 200 | 166ms | 35 | 142 | Breadcrumb + SoftwareApp | 535 |
| `/seo/seo-ve-geo` | 200 | 107ms | 31 | 107 | Breadcrumb + SoftwareApp | 372 |
| `/seo/topical-authority` | 200 | 138ms | 47 | 118 | Breadcrumb + SoftwareApp | 363 |
| `/blog/llms-txt-nedir-ne-ise-yarar` | 200 | 113ms | 52 | 113 | Breadcrumb + **Article** | 388 |
| `/blog/ai-tarayicilarini-engelliyor…` | 200 | 107ms | **67** ⚠ | 128 | Breadcrumb + **Article** | 407 |
| 5 yasal sayfa | 200 | 105–155ms | 25–31 | 83–146 | SoftwareApplication | 361–822 |

**Temiz çıkanlar:** HTTP kodları · tek H1 · başlık hiyerarşisi (h1→h2→h3 atlaması yok) · `img alt` (sıfır eksik) · canonical · `og:image` · AI tarayıcı erişimi (`robots.txt`te GPTBot/ClaudeBot/PerplexityBot/Google-Extended engeli **yok**).

---

## 2. KRİTİK EKSİKLER — yapısal veri

Araştırma bulgusu: şema işaretlemesi olan sayfalarda **GPT-4'ün yapısal içerik sorularındaki doğruluğu %16'dan %54'e çıkıyor.** Bu, listedeki en yüksek getirili kalem.

### 2.1 `FAQPage` şeması YOK — **EN YÜKSEK ÖNCELİK**
`/sss` sayfasında **35 soru-cevap** görsel olarak var ama makine okunur karşılığı yok. Sadece `BreadcrumbList` basılıyor.
**Neden kritik:** yapay zekâ motorları soru-cevap yapısını doğrudan alıntılıyor; bu şema o eşleşmeyi birebir kolaylaştırıyor. **Ürünün kendi vaadi bu** — sitede olmaması ayrıca tutarsızlık.
**İş:** `SssMerkezi.tsx` / `/sss` sayfasına `FAQPage` + `Question`/`Answer` JSON-LD. Veri zaten `lib/sss.ts`te duruyor, yeni içerik yazmak gerekmiyor.

### 2.2 `Organization` şeması YOK
Marka bir **varlık (entity)** olarak tanımlı değil. Yapay zekâ motorları "Okami kimdir" sorusunu bir varlık grafiğinden cevaplıyor; tanım yoksa marka bağlamsız kalıyor.
**İş:** `layout.tsx`e site geneli `Organization` (ad, logo, url, `sameAs` sosyal profiller, iletişim).
**⚠️ ADRES KOYMA** — kayıtlı adres ev adresi; kural `lib/kunye.ts`te.

### 2.3 `WebSite` + `SearchAction` YOK
Site içi arama (`/sss`'te arama var) motorlara bildirilmiyor.

### 2.4 `Article` yalnız blog yazılarında
Üç rehber (`/geo/…`, `/seo/…`) `Article` taşımıyor — yalnız `BreadcrumbList` var. Rehberler daha uzun ve daha değerli içerik.

### 2.5 Fiyat sayfasında `Offer` / `Service` yok
Fiyatlar ekranda var, makine okunur değil. AI'ya "Okami ne kadar" diye sorulduğunda kaynak yok.
**⚠️ Bunu yaparken fiyat sürüklenmesi tuzağına dikkat** — 08-08'de JSON-LD sitede görünenin 5-7 katı düşük fiyat bildiriyordu. Tek kaynaktan besle.

---

## 3. İÇERİK VE META KUSURLARI

| Sorun | Nerede | Ölçüm | Etki |
|---|---|---|---|
| Açıklama kesilir | `/` | 169 krk (>160) | Arama sonucunda cümle yarım görünür |
| Başlık **ve** açıklama kesilir | `/basari-hikayeleri/lagant-yapi` | 80 krk / 306 krk | En değerli sayfa (tek gerçek vaka) en kötü meta'ya sahip |
| Başlık kesilir | `/blog/ai-tarayicilarini-…` | 67 krk | — |
| Açıklama kısa | `/degisiklikler` | 60 krk | Zayıf tıklama daveti |
| **İnce içerik** | `/blog` 129 · `/basari-hikayeleri` 143 · `/degisiklikler` 86 kelime | — | Liste sayfaları kendi başına sıralanamıyor |

**Not:** başlık/açıklama metinleri **içerik kararı** — kısaltmaları senin onayın olmadan yapmadım.

---

## 4. ARAŞTIRMADAN GELEN YAPILACAKLAR

### 4.1 İçerik biçimi (AI alıntısı için)
- **Tanım-önce cümle**: her sayfa/bölüm ilk cümlede tanımı versin ("GEO, … demektir").
- **Soru biçiminde başlıklar** (H2/H3) — motorlar soruyla eşleştiriyor.
- **Kendi kendine yeten paragraflar**: bağlamdan koparıldığında da anlamlı olsun; alıntı böyle alınıyor.
- **Kaynaklı istatistik**: sayı verirken kaynağı da yaz.

### 4.2 Tazelik
Araştırma: 2024'te yayımlanıp güncellenmemiş rehber, aynı konudaki 2026 içeriğine yeniliyor. **Bizde altyapı hazır** (`sayfa-tarihleri.ts` tek kaynak, sitemap `lastModified` besleniyor) — eksik olan düzenli güncelleme alışkanlığı.
⚠️ Sahte `lastmod` basma; Google güvenilmez bulduğunu tamamen yok sayıyor.

### 4.3 Site dışı otorite — **asıl darboğaz**
En güçlü alıntı faktörleri: **marka arama hacmi**, eğitim verisinde geçme sıklığı, çapraz platform varlığı.
Bunların hiçbiri site içi düzenlemeyle çözülmüyor. Somut adımlar:
- TR haber/liste sitelerindeki **"Türkiye'nin en iyi GEO ajansları"** derlemelerine girmek (aşağıda kaynaklar var; bu listeler AI cevaplarında sık kaynak oluyor)
- Sektör dizinleri + LinkedIn şirket sayfası + G2/Clutch benzeri profiller → `sameAs` ile `Organization` şemasına bağla
- Üçüncü taraf içerikte anılmak: kendi sitende "biz iyiyiz" demek yetmiyor (bunu zaten kendi blog yazımızda yazmışız)

---

## 5. TÜRKİYE PAZARI — rakip konumu

Aramada öne çıkanlar: **Lein Digital** ("Türkiye'nin İlk GEO Ajansı" iddiası), **Listaim**, **Brifing**, **LookPRO**.
⚠️ "Türkiye'nin ilk" iddiası en az dört firmada birden var — sinyal değeri sıfır, o şeride girme (hero notunda da yazılı).
**Fark edilen boşluk:** bu ajansların hepsi *hizmet* satıyor; ölçüm + deploy + öncesi/sonrası gösterimi yapan bir *ürün* konumu hâlâ boş.

---

## 6. ÖNCELİK SIRASI

| # | İş | Tür | Etki | Onay gerekir mi |
|---|---|---|---|---|
| 1 | `FAQPage` şeması (`/sss`, 35 soru) | Kod | **Çok yüksek** | Hayır — mevcut içeriğin makine karşılığı |
| 2 | `Organization` şeması (site geneli) | Kod | Yüksek | Hayır (adres YOK) |
| 3 | `Article` şeması rehberlere | Kod | Orta-yüksek | Hayır |
| 4 | `WebSite` + `SearchAction` | Kod | Orta | Hayır |
| 5 | Vaka sayfası başlık/açıklama kısalt | İçerik | Yüksek | **Evet** |
| 6 | `/` açıklaması 169→≤160 | İçerik | Orta | **Evet** |
| 7 | Liste sayfalarına giriş metni | İçerik | Orta | **Evet** |
| 8 | `Offer`/`Service` şeması (fiyat) | Kod | Orta | **Evet** (fiyat sürüklenmesi riski) |
| 9 | `/sss` TTFB 1341ms → düşür | Perf | Düşük-orta | Hayır |
| 10 | Site dışı otorite (dizin, liste, profil) | GTM | **Çok yüksek, yavaş** | **Evet** |

---

## Kaynaklar

- [Mastering generative engine optimization in 2026 — Search Engine Land](https://searchengineland.com/mastering-generative-engine-optimization-in-2026-full-guide-469142)
- [GEO Best Practices Backed by Latest Research — Erlin](https://www.erlin.ai/blog/generative-engine-optimization-best-practices)
- [GEO: The 2026 Guide to AI Search Visibility — LLMrefs](https://llmrefs.com/generative-engine-optimization)
- [GEO for B2B: Complete 2026 Guide — Mersel AI](https://www.mersel.ai/generative-engine-optimization)
- [SEO and GEO: A Practical Guide for 2026 — Progress Sitefinity](https://www.progress.com/blogs/seo-and-geo-guide)
- [2026'da Türkiye'nin En İyi 10 GEO ve Yapay Zekâ Optimizasyon Ajansı](https://www.habergazetesi.com.tr/2026-yilinda-turkiyenin-en-iyi-10-geo-ve-yapay-zeka-optimizasyon-ajansi)
- [Geo Ajansı Nedir? — LookPRO](https://lookpro.com.tr/geo-ajansi/)
- [En İyi Dijital Pazarlama ve GEO Ajansları (2026)](https://yapayzekafirmasi.com/en-iyi-dijital-pazarlama-ajanslari-ve-geo-ajanslari-2026-guncel-liste/)
