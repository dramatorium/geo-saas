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

## ✅ Tier B — yapıldı (2026-06-15)
- **B1 — Sorgu hacmi proxy (GSC) + ROI-sıralı aksiyon.** `services/insights/queryVolume.js`
  (`buildVolumeIndex`/`estimateVolume`/`rankQueriesByRoi`): GSC arama gösterimini (impressions)
  hacim vekili alır, ROI = hacim × görünürlük-boşluğu ile sıralar. coaching → failingQueries'e
  `estVolume` + `roiPriority`; panelde "tahmini hacim (GSC proxy)" + ROI. Uydurma yok (yoksa
  null/`volumeSource:'none'`). `query-volume.test.js`.
- **B2 — Karşılaştırma tablosu + ItemList şema.** contentDrafts: decision/evaluation sorgularında
  GERÇEK `tenant.services` (≥2) → `wp:table` + gömülü `ItemList` JSON-LD (`buildServiceComparison`,
  `classifyQueryFunnel` gating). Yetersizse basmaz (uydurma yok). `content-comparison.test.js`.
- **B3 — İçerik tazelik çürümesi alarmı.** `services/content/freshness.js` `buildFreshnessAlerts`:
  yayınlanmış ama `staleDays`(90)+ güncellenmemiş sayfaları işaretler → getInsights `freshnessAlerts`
  + panel; technicalFix'e `freshness` görev tipi (WP "yenile" köprüsü). `content-freshness.test.js`.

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
