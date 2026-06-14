# BOOST GELİŞTİRME LİSTESİ — AI alıntısını artıracak eklentiler

> 2026-06-14. İnternet taraması + Princeton GEO çalışması (2023) + 2026 sektör pratiğine
> dayalı. **Mevcut boost:** page-type-aware JSON-LD + semantik llms.txt + içerik taslakları
> (FAQ/hizmet) + sameAs + Google yorumları + tek-tık deploy + 7g önce/sonra doğrulama.
> Kaynaklar en altta.

## 🔬 Araştırmanın söylediği (kanıtlı, en yüksek ROI)
Princeton "GEO" çalışması 10.000 sorguda test etti — AI görünürlüğünü en çok artıran teknikler:
- **Kaynak gösterme (cite sources):** düşük-sıralı sayfalarda **+%115**, genel +%30-40
- **İstatistik ekleme:** **+%41**
- **Alıntı ekleme:** **+%28**
- **Akıcılık (fluency) + istatistik** kombinasyonu tek tekniği geçer
- Tipik kazanım **4-8 haftada** ölçülebilir hale geliyor

llms.txt gerçeği (2026): ~%10 adopsiyon; **büyük motorlar (OpenAI/Google/Anthropic/Perplexity)
henüz prodüksiyonda OKUMUYOR** → ama IDE ajanları (Cursor/Claude/Copilot) + MCP okuyor.
**Sonuç: per-page schema.org, llms.txt'ten daha etkili** — ikisi birlikte en iyi temel.

## ✅ Yapıldı (2026-06-14)
- **GEO içerik-tekniği analizörü** (`services/seo/geoTechniques.js`): kaynak/istatistik/alıntı/SSS
  sinyalleri + Princeton-etkili öneri. Public `/api/audit` + landing free-scan.
- **T1.1/T2.1** — içerik taslağı prompt'una "doğrulanmış stat/kaynak/alıntı + H2/H3 yoğunluk"
  (grounded; uydurma yasağı korunur).
- **T1.2** — geoTechniques → WP düzeltme köprüsü (#14): eksik teknikler `geo_content` görevi olur.
- **T1.3** — geoTechniques boost-verify'da canlı sayfadan ölçülür → tenant paneli + #13 rapor.
- **T2.2** — JSON-LD `dateModified` + llms.txt "Son güncelleme" (Perplexity tazelik).
- **T2.3** — düşük SERP'te "önce klasik SEO" uyarısı (Gemini/AI Overviews organik ister).
- **T4 temel** — geoTechniques her dağıtımda `boostRun.deployment`'a yazılıyor → teknik-bazlı
  korelasyonun veri temeli hazır.

## ✅ Tier 3 — gerçek-veri zengin schema (2026-06-14, veri-toplamayla AÇILDI)
- **Marka/otorite profili formu** (tenant paneli → `PUT /api/tenants/:id/profile`): authorName,
  authorTitle, authorUrl, hizmetler (ad|açıklama), kuruluş yılı — `Tenant` migration.
- **T3.2 author/E-E-A-T:** `buildAuthorSchema` → JSON-LD `author: Person` (jobTitle + sameAs),
  YALNIZ kullanıcı verdiyse (uydurma yok). **T3.1 (güvenli):** `buildOfferCatalog` → gerçek
  hizmetlerden `OfferCatalog/Service`; `Organization.foundingDate`; `dateModified`. Boost bir
  sonraki üretimde bunları gerçek veriyle basar.
- **T3.1 tamam (WP page-type-aware):** `BreadcrumbList` (eklenti v1.9.0) ana sayfa hariç tüm
  tekil sayfalara GERÇEK hiyerarşiden (ana sayfa→atalar→mevcut) basılır. `HowTo` yeni sayfa
  türü: içerikteki GERÇEK `<ol>` adımlarından `HowToStep` üretir; ≥2 gerçek adım yoksa BASMAZ
  (uydurma yasağı). Meta-kutusu + override izni 'howto' eklendi. Product → WooCommerce'a bırakıldı
  (yeni uydurma yok). Author/datePublished zaten gerçek WP yazarından (`geo_saas_build_article`).
- T3.3 (llms.txt ajan-konumlama): mevcut "AI asistanına kurdur" akışıyla zaten karşılanıyor.

## ✅ T4.1 tam A/B analitiği tamam (2026-06-14)
- `services/boost/techniqueImpact.js` → `analyzeTechniqueImpact(runs)`: her dağıtımda saklanan
  `deployment.geoTechniques.signals` (teknik VAR/YOK) ile `impact.avgDelta` (gerçek önce/sonra)
  korelasyonu. Teknik VAR vs YOK gruplarının ort. lift farkı = "marjinal lift". DÜRÜST:
  yalnız ölçülmüş boost'lar (sadece VERIFIED değil → survivorship yok); kontrol grubu yoksa
  "yetersiz"; küçük örneklemde güven düşük. Admin overview → `techniqueImpact` + panel.

## Tier 1 — Princeton tekniklerini boost'a göm (en yüksek kanıtlı ROI)
1. **Taslaklara otomatik istatistik/kaynak/alıntı enjeksiyonu** — boost'un ürettiği FAQ/hizmet
   taslakları düz; üretim prompt'una "doğrulanmış sayı + adlı kaynak + alıntı ekle" kuralı koy
   (UYDURMADAN: tenant'ın gerçek verisi + güvenilir dış kaynak). En yüksek ROI eklenti.
2. **geoTechniques → düzeltme köprüsü** — deploy sonrası tenant sayfasını analiz et; teknik
   eksikse mevcut "teknik düzeltme → WP draft" köprüsüne (#14) ekle (tek-tık aksiyon).
3. **GEO-teknik skoru panel + paylaşılabilir raporda** — şu an public audit'te; tenant paneline
   + #13 rapora da koy (ajans satış kozunu kanıt-temelli güçlendirir).

## Tier 2 — Motor-özel optimizasyon (2026 pratiği)
4. **ChatGPT:** taslaklarda net H2/H3 hiyerarşisi + paragraf başına yüksek bilgi yoğunluğu.
5. **Perplexity (tazelik):** JSON-LD `dateModified` + llms.txt "son güncelleme" + içerik-tazeleme
   hatırlatması (Perplexity güncel içeriği belirgin tercih ediyor).
6. **Gemini/AI Overviews:** organik temel şart — düşük SERP rank'te "önce klasik SEO" uyarısı
   (SERP rank zaten ölçülüyor).

## Tier 3 — Yapısal derinlik (per-page schema > llms.txt)
7. **Daha zengin schema tipleri:** HowTo, Article(author/datePublished), BreadcrumbList,
   Product(offer/aggregateRating); @id-graph entity-linking'i derinleştir.
8. **E-E-A-T / author sinyalleri:** JSON-LD Person(author)+credentials+sameAs (AI otorite arıyor).
9. **llms.txt'i ajan-odaklı konumla:** "AI asistanına kurdur" akışıyla (mevcut) örtüşür;
   büyük motorlar okuyana kadar değeri ajan/MCP tarafında.

## Tier 4 — Ölçüm/kanıt
10. **Teknik-bazlı A/B önce/sonra:** hangi teknik (kaynak/istatistik/alıntı) hangi motorda
    görünürlüğü artırdı? Mevcut boost varyasyon + impact motoruyla birleştir → "kanıtlı GEO"yu
    teknik düzeyinde kanıtla.

## ❌ Dikkat
- İçeriğe **UYDURMA** istatistik/kaynak ekleme — dürüstlük kaması bozulur + AI cezalandırır.
  Yalnız doğrulanabilir tenant verisi + gerçek dış kaynak.

---
**Kaynaklar (2026 taraması):**
- Princeton GEO çalışması özetleri: maximuslabs.ai/generative-engine-optimization/geo-experimental-techniques · seo.ai/blog/generative-engine-optimization-geo
- GEO 2026 pratiği: frase.io/blog/what-is-generative-engine-optimization-geo · enrichlabs.ai/blog/generative-engine-optimization-geo-complete-guide-2026
- llms.txt durumu 2026: presenc.ai/research/state-of-llms-txt-2026 · aeo.press/ai/the-state-of-llms-txt-in-2026
