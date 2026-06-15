# CHANGELOG — geo-saas

> 2026 GEO/AEO internet taraması + rakip teardown'a (Profound/Otterly/Peec/Scrunch/
> Goodie/Bluefish + TR: Visby/RoiGeo/Stradiji) dayalı, kademe kademe eklenen yetenekler.
> Her madde: ayrı commit + CI-yeşil + VPS'e canlı deploy + liveness doğrulaması.
> Çekirdek ilke: **uydurma yok** — yalnız doğrulanabilir veri; küçük örneklem/heuristik
> açıkça etiketlenir. Test paketi 532 → **731** (canlı bağımlılık yok, fake-Prisma).

## 2026-06-15 — GEO/AEO derinleştirme (A→G + moat + kanıt + rigor)

### Off-site & içerik (görünürlüğün kaynağı)
- **A1 — Off-site GEO oyun kitabı** (`offSiteSources.js`): alıntı kaynaklarını Reddit/
  Wikipedia/YouTube/haber türlerine ayırır → markanın görünmediği yüksek-değerli
  kaynaklar için önceliklendirilmiş aksiyon planı + `ownCited`.
- **B2 — Karşılaştırma tablosu + ItemList şema**: karar/değerlendirme sorgularında GERÇEK
  hizmetlerden `wp:table` + gömülü ItemList JSON-LD (AI tabloyu düz metinden iyi çıkarır).
- **B3 — İçerik tazelik çürümesi alarmı** (`freshness.js`): çeyrekten eski yayınlar
  → "yenile" görevi (WP köprüsü); çeyrekte güncellenmeyen sayfa alıntıyı ~3× hızlı kaybeder.
- **D2 — Query fan-out / alt-soru kapsama** (`queryFanOut.js`): sorguyu AI'ın böldüğü
  alt-sorulara ayırır + içerik kapsamanı ölçer (incumbent'lar bile yapmıyor).
- **D3 — Yayın-öncesi GEO skoru**: içerik taslağını Princeton-temelli `geoTechniques` ile
  yayından ÖNCE puanlar (üret→puanla→iyileştir→yayınla).
- **G3 — İçerik brief / topic-cluster**: fan-out'tan yazılacak sayfa iskeleti (H2'ler + durum).

### Ölçüm & kanıt (dürüstlük kaması)
- **A2 — AI trafiği → dönüşüm/gelir atfı** (`AiConversion` + WP v1.10.0 çerez-atıfı):
  AI ziyaretinin form/arama/satın almaya dönüşmesi; edge anahtarı istemciye sızmaz.
- **C2 — Yanıt-içi konum + sentiment**: kaçıncı sırada anılıyorsun + marka çevresi duygu
  (heuristik). **C2 persist bug fix** (compaction alanları düşürüyordu).
- **G1 — Rakip-başına sentiment**: "AI rakibini senden daha olumlu anlatıyor" açığı.
- **D1 — Olgusal doğruluk / halüsinasyon monitörü** (`factCheck.js`): AI iddialarını
  DOĞRULANMIŞ veriyle kıyaslar (kuruluş yılı/puan/sektör) → "AI seni yanlış anlatıyor olabilir".
- **D4 — Görünürlük düşüş / rakip-geçiş / halüsinasyon alarmı** → AnomalyLog (panel+e-posta).
- **ROI hesaplayıcı** (`roi.js`): dönüşümleri ₺ değere çevirir (ayarlanabilir lead değeri).
- **Vaka-çalışması üreteci + lift rozeti** (`caseStudy.js`): VERIFIED boost → paylaşılır
  `/r/:token` one-pager + siteye gömülebilir `/badge/:token.svg` (kanıt + viral).
- **Holdout / kontrol grubu** (`holdout.js`): boost'lanan vs boost'lanmayan diff-in-diff →
  korelasyon değil **NEDENSELLİK** ("genel trend mi boost mu" ayrımı).
- **İstatistiksel güç hesaplayıcı** (`power.js`): "n=X ile saptanabilir en küçük fark ≈Y;
  15 puan için ~Z koşu" — küçük örneklemin neden henüz güvenilir olmadığını dürüstçe söyler.

### Motor & multimodal & entity
- **C1 — Motor genişletme**: Grok (xAI) + Google AI Mode (SerpApi) atıf motorları → 8 motor;
  Meta AI referral tespiti (citation API'si yok → dürüstçe yalnız atıf).
- **C3 — Entity/otorite hazırlığı** (`entityAudit.js`): sameAs boşlukları + konum + GERÇEK
  Wikidata kontrolü → hazırlık skoru.
- **E3 — Multimodal GEO** (`multimodal.js`): görsel alt/ImageObject/video/VideoObject/Speakable
  sinyalleri + öneri.
- **G2 — Persona simülasyonu** (`personas.js`): fiyat/kalite/aciliyet/güven/yerel zihniyet
  kapsaması (funnel aşamayı, persona niyet-tonunu ölçer).
- **Agent Analytics — crawl→atıf korelasyonu** (`agentAnalytics.js`): AI seni tarıyor mu ×
  alıntılıyor mu → "tarıyor ama seçmiyor = fırsat".
- **G5 — Eğitim-botu & Pay-Per-Crawl advisory**: izin ver / robots ile engelle / Cloudflare
  Pay Per Crawl ile paraya çevir (tradeoff açık).

### Moat (müşteri arttıkça güçlenen)
- **Sektör benchmark** (`sectorBenchmark.js`): anonim cross-tenant agrega — "sektör ort. %X
  vs sen %Y"; k-anonimlik ≥3 marka. Network-effect.

### Ajans & altyapı & entegrasyon
- **F3 — GA4 köprüsü** (`ga4Forward.js`): A2'nin AI ziyaret/dönüşümünü tenant'ın KENDİ
  GA4'üne `ai_referral`/`ai_conversion` event'i olarak iter (OAuth gerektirmez; Measurement
  ID + şifreli API secret). Ajansın GA4/Looker panosunda AI trafiği görünür.
- **E2 — AI-shopping readiness audit** (`commerceReadiness.js`): ticaret sayfasında Product/
  Offer/fiyat/stok/AggregateRating/SKU denetimi + öneri (şema BASMAZ → duplicate riski yok).
- **F2 — robots.txt AI-bot erişim denetimi** (`robotsAudit.js`): cevap-motoru botları (GPTBot/
  PerplexityBot/Google-Extended…) `Disallow: /` ile engelliyse uyarır ("görünmezsin").
- **F4 — i18n/hreflang hazırlık** (`internationalReadiness.js`): `<html lang>`+hreflang+og:locale
  → multi-locale tespit (tek-pazar TR için hreflang gerekmez — dürüst).
- **CSV export** (`csvExport.js`): metrik geçmişi → Excel-uyumlu CSV (BOM/TR).
- **Deploy disk-hijyeni**: `deploy.sh` + `deploy-local.sh` başarılı deploy sonrası
  `docker image/builder prune` (image/cache birikmesin; volume'a dokunmaz).

### Boost Tier (Princeton-temelli, daha önce 2026-06-14)
- Tier 1-2: içerik prompt'una doğrulanmış stat/kaynak/alıntı + dateModified tazelik + düşük-SERP uyarısı.
- Tier 3: marka/otorite formu → gerçek-veri zengin schema (author/OfferCatalog/foundingDate);
  WP v1.9.0 BreadcrumbList + HowTo (gerçek `<ol>`, uydurma adım yok).
- Tier 4: `analyzeTechniqueImpact` — hangi teknik hangi motorda lift getirdi (admin paneli).

---
**Ayrıntılı yetenek haritası:** `CONTEXT.md`. **Yol haritası:** `GELISTIRILECEKLER_V2.md`.
**Rakip haritası:** memory `competitive-landscape-2026`.
**Yol haritası TAMAM:** A→G + moat (sektör benchmark, holdout-nedensellik) + kanıt
(ROI/vaka/rozet) + rigor (güç) + entegrasyon (GA4 köprüsü, CSV) + audit (multimodal/commerce/
robots/i18n) hepsi canlı. F2 Cloudflare-log'un dış-API gerektiren kısmı yerine robots.txt
AI-erişim denetimi (dış-secret'sız) yapıldı.
**Asıl darboğaz teknik DEĞİL: ilk ödeyen TR pilotu + before/after vaka** (artık tüm kanıt
araçları hazır: ROI/vaka/rozet/holdout/benchmark/güç + GA4 köprüsü + CSV).
