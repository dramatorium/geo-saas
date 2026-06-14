# GELİŞTİRİLECEKLER V2 — 2026 GEO/AEO internet taraması

> 2026-06-14. İnternet taraması (GEO/AEO 2026 pratiği + rakip teardown: Profound/Otterly/
> Semrush/Ahrefs) ile geo-saas'ın MEVCUT durumuna göre elenmiş, dürüstlük kamasına ve
> "kanıtlı GEO" konumuna oturan boşluklar. Kaynaklar en altta.

## ✅ Tier A — yapıldı (2026-06-14)
- **A1 — Off-site GEO oyun kitabı.** AI motorları en çok bağımsız 3. taraf kaynakları
  (Reddit #2, Wikipedia, YouTube, haber) alıntılar. `services/citation/offSiteSources.js`:
  alıntı kaynaklarını türlere ayırır + markanın görünmediği yüksek-değerli kaynaklar için
  önceliklendirilmiş aksiyon planı (`buildOffSiteStrategy`) + `ownCited`. coaching →
  `offSiteStrategy`; panelde `offSitePanel`. (bkz. CONTEXT.md, `off-site-sources.test.js`)
- **A2 — AI trafiği → dönüşüm/gelir atfı (ROI kanıtı).** `AiConversion` modeli + edge
  `POST /edge/conversion/:tenantId` + `recordAiConversion` + `getAiTrafficSummary.conversions`
  (oran/gelir/tür/motor) + WP v1.10.0 (çerez-atıflı; WooCommerce + CF7/WPForms/Gravity +
  tel/mailto; edge anahtarı admin-ajax ile istemciden gizli). Panelde "💰 dönüşümler".

## ⏳ Tier B — sıradaki (güçlü, farklılaştırıcı)
- **B1 — Sorgu hacmi tahmini (dürüst proxy) + ROI-sıralı aksiyon.** Profound'un amiral
  özelliği "Prompt Volumes" tescilli veri; biz UYDURAMAYIZ ama **GSC arama hacmi (zaten
  entegre) + keyword** ile tahmini hacim ver, boost/içeriği (hacim × alıntı-boşluğu) ile
  sırala. "tahmini (GSC proxy)" diye açık etiketle. Veri temeli: GSC entegrasyonu hazır.
- **B2 — Karşılaştırma tablosu içeriği + Table/ItemList şeması.** AI tabloları düz metinden
  daha güvenilir çıkarır; karar/comparison sorguları paranın olduğu yer. İçerik taslağı
  üreticisini gerçek hizmet/özelliklerden tablo + yapısal veri üretecek şekilde genişlet
  (query-funnel'da decision aşaması zaten var). Uydurma yok (yalnız gerçek nitelik).
- **B3 — İçerik tazelik çürümesi alarmı.** Çeyrekte güncellenmeyen sayfa alıntıyı 3× hızlı
  kaybeder. `dateModified` + içerik-monitör var; proaktif çürüme ALARMI yok → N aydır
  güncellenmemiş sayfaları işaretle, WP düzeltme köprüsüyle "yenile" görevi.

## 🔭 Tier C — değerli, düşük öncelik
- **C1 — Motor genişletme:** Google AI Mode (AI Overviews'tan ayrı konuşma yüzeyi) + Grok/
  Meta AI. Engine-pluggable mimari hazır.
- **C2 — Yanıt-içi konum + sentiment derinleştirme:** sadece var/yok değil kaçıncı sırada +
  yanıt-bazlı sentiment + "AI seni şöyle anlatıyor" alarmı + rakip sentiment.
- **C3 — Entity/knowledge panel denetimi:** Wikidata kaydı, NAP tutarlılığı, sameAs eksikleri
  (off-site A1 ile birleşir).

## ❌ Dikkat (kama)
- Profound tarzı "prompt volume" gibi TESCİLLİ veriyi UYDURMA — dürüst proxy (GSC) + açık
  etiket. Uydurma istatistik/kaynak/öneri yok; AI cezalandırır + dürüstlük kaması bozulur.

---
**Kaynaklar (2026 taraması):**
- AI en çok Reddit/YouTube/LinkedIn alıntılıyor: searchengineland.com/ai-search-engines-cite-reddit-youtube-and-linkedin-most-study-473138 · almcorp.com/blog/reddit-ai-search-citations-geo-for-brands
- AI trafiği 4–23× daha iyi dönüşüyor + GA4 referrer kaybı: authoritytech.io/curated/ai-search-traffic-conversion-measurement-2026 · asklantern.com/blogs/chatgpt-drives-87-of-ai-referral-traffic
- Profound Prompt Volumes / $96M: surmado.com/blog/best-ai-visibility-tools-2026 · tryprofound.com/blog/best-generative-engine-optimization-tools
- citation gap önceliklendirme: scalenut.com/blogs/best-geo-tools-for-competitor-analysis-2026
- AEO 2026 (tablolar, tazelik 3×): gen-optima.com/blog/aeo-techniques-2026-complete-guide · frase.io/blog/how-to-get-cited-by-ai-search-engines-the-complete-geo-playbook
