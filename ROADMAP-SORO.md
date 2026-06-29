# ROADMAP — Soro (trysoro.com) rakip-boşluğu → Claude Code icra planı

> **Amaç:** trysoro.com (Soro = "SEO Autopilot & AI İçerik Yazarı") teardown'ından çıkan
> boşlukların, geo-saas'ın **"GEO ölçüm + yapısal sinyal deploy + dürüst kanıt"** kamasına
> uygun, kod-seviyesinde çalıştırılabilir hâli. Her madde gerçek dosyalara karşı boyutlandırıldı
> (5-ajan workflow, 2026-06-29). **Boyutlandırma kaynağı:** kod tabanı denetimi + Soro çoklu-kaynak doğrulama.
>
> **Bu dosya Claude Code icindir.** Bir madde alındığında: dosyaları aç → `scope` uygula →
> `kabul` kriterini karşıla → `npm test` yeşil tut (~813) → commit+push (CI auto-deploy).

---

## 0) Değişmez kurallar (her maddede geçerli)
1. **"Uydurma yok" kaması kutsal.** Hiçbir madde uydurma metin/skor/görsel/çeviri üretmez. Üretilen her şey gerçek site kanıtına dayanır.
2. **Çalışan mantığı yeniden yazma; DIŞARI doğru inşa et.** Backend ~%80 hazır; eksik olan ürün yüzeyi.
3. **Her push `npm test` yeşil (~813).** Test-korumalı davranışlar (app.js ~30, content-drafts XSS-escape, WP publisher payload) bozulmaz.
4. **Çıktı Türkçe.** İçerik `locale:'tr'` kilitli kalır.
5. **İnsan kapısı non-bypass.** WP yayını her zaman `status:'draft'` + APPROVED-only. Otomatik canlı-yayın yolu EKLENMEZ.
6. Bitince **CONTEXT.md** + bu dosyanın ilgili maddesini işaretle (kullanıcı kuralı).

## Stratejik tez
Birinci gerçek TR pilotunu **kazan + tut + ROI'yi kanıtla** (ilk gerçek before/after ~21 Haz 2026, şu an ~1 self-pilot).
Soro bir içerik fabrikası; biz ölçüm+kanıt platformuyuz. Boşlukların çoğu **eksiklik değil, bilinçli ayrışma**.
Yol haritası **parite değil, pilot-dönüşümü + kama-güçlendirme** sırasına göre dizildi.

---

## NOW — sıradaki 1-2 sprint (yüksek-uyum, hızlı kazanım)

### N1. Panelde "Sıradaki en değerli hamleler" bloğu  ·  efor **M**  ·  ALIGNED  ·  BUILD
**Hedef:** Soro'nun "ne yazacağını söyler" kozunu DÜRÜSTÇE karşıla — veri zaten var, sadece gömülü; tek sıralı "şimdi şunu yap" listesi yüzeye çıkar.
**Mevcut durum:** `getInsights.coaching` zaten `failingQueries` (funnelStage + estVolume GSC-proxy), `roiPriority` (volume×gap), `personaCoverage`, `funnel`, `contentBrief`, `sourceGap` döndürüyor. **Üretim değil, SUNUM boşluğu** — sinyaller 8+ ikincil panele dağılmış.
**Scope:** `coachingPanel` tepesine tek `roiPriority + failingQueries` (estVolume↓, sonra funnelStage = Karar/Değerlendirme önce) birleşik sıralı liste; her kart → `contentBrief` bölümü + eksik-persona `suggestedQuery` + tek-tık "Sorguyu ekle" (mevcut `data-qsugg`) ve "Taslak üret" (mevcut route). **Yeni backend matematiği YOK** — saf app.js sunum fonksiyonu.
**Dosyalar:** `public/app.js` (coachingPanel ~L5130-5260), `services/insights/coaching.js`, `controllers/insightsController.js` (zaten yanıtta).
**Kabul:** Tek sıralı "en değerli hamleler" listesi; çalışan tek-tık ekleme; GSC bağlı değilse (estVolume null) funnelStage'e göre sıralar, **sahte hacim göstermez**; `npm test` yeşil.
**Risk/test:** Düşük (saf frontend). Yeni DOM testleri: sıralama mantığı + GSC-off graceful + tek-tık add. **Niye şimdi:** Tek görünür "Soro paritesi" hissi, sıfır backend riski, doğrudan pilot-aktivasyon.

### N2. Ücretsiz araçlar hub'ı CANLI (`/araclar`) — ama DÜRÜST  ·  efor **M**  ·  ALIGNED  ·  BUILD-HONEST-VARIANT
**Hedef:** Lead-gen yüzeyi (Soro'nun ücretsiz-araç dizini açısı), uydurma OLMADAN.
**Mevcut durum:** `design-backup-v2/prototype-free-tools.html` UNTRACKED scratch ("Production DEĞİL"). 6 araçtan 4'ü dürüst (CTR/ROI/llms.txt/plan-quiz), **2'si UYDURMA çıktı veriyor:** "AI Schema Doctor" hash'le sahte 8-kontrol; "AI Otorite Skoru" Open-PageRank tarzı **var-olmayan** skor uydurur (kodda OPR/PageRank entegrasyonu YOK). İçeride inline JS/CSS (CSP ihlali).
**Scope:** `public/araclar.html` + `server.js` route. (1) 4 dürüst aracı koru; (2) Schema Doctor'ı **gerçek `POST /api/audit`'e bağla** (canlı GEO/SEO/şema bulguları); (3) "AI Otorite Skoru" **v1'de KALDIR** (gerçek OPR anahtarı gelirse geri); (4) inline JS/CSS harici dosyaya (CSP); (5) lead formu gerçek `createAuditLeadReport`'a bağla (mevcut `/r/:token` rapor). index.html'den nav linki.
**Dosyalar:** `public/araclar.html` (yeni), `server.js` (~L74-92 routes + L136 static), `routes/api.js` (`POST /audit` zaten canlı), `controllers/geoController.js` (auditHandler), `public/index.html`.
**Kabul:** `GET /araclar` 200; Schema Doctor gerçek `/api/audit` bulgusu döndürür; **hiçbir araç uydurma/hash skor göstermez**; lead formu e-posta saklar + `/r/:token` üretir; CSP testi yeşil.
**Risk:** Orta — **"AI Otorite" uydurma kompoziti ASLA yayınlanmaz** (markanın saldırdığı tam anti-pattern). **Niye şimdi:** Hesapsız lead-mıknatısı + kama-tutarlı pazarlama.

### N3. Panel içi taslak düzenleme (PATCH)  ·  efor **M**  ·  ALIGNED  ·  BUILD-HONEST-VARIANT
**Hedef:** Soro'nun "her şeyi değiştir, SEO bilgisi gerekmez" düzenleme UI'ı — güven/kontrol kapısı.
**Mevcut durum:** Taslaklar üretimden sonra DEĞİŞMEZ. `routes/insights.js` generate/approve/publish var, **gövde-düzenleme route'u YOK**. `contentHtml`, `renderContentDraftHtml(draft)` ile yapısal alanlardan türetiliyor (h2/shortAnswer/serviceScope/faqItems). Panel `contentDraftPanel` salt-okunur.
**Scope:** `PATCH /:tenantId/content-drafts/:draftId` → `editContentDraft(tenantId, draftId, patch)`. **Yalnız yapısal, sanitize-edilebilir alanları kabul et** (title/h2/shortAnswer/serviceScope/faqItems; mevcut `cleanText`/`sanitizeFaqs`). Kayıtta `renderContentDraftHtml()`'i **sunucuda yeniden çalıştır** (istemciden ham HTML ASLA kabul etme → escapeHtml/no-`<script>` invariantı + kama korunur). Sadece `status==='DRAFT'` düzenlenir (APPROVED/PUBLISHED → 409, edge-cache desync önlenir). `scoreDraftContent` ile yeniden skorla. Panel: alanlar inline düzenlenebilir + Kaydet → `renderTenant()` GEO skor tazeler.
**Dosyalar:** `routes/insights.js`, `controllers/insightsController.js`, `services/content/contentDrafts.js`, `public/app.js` (contentDraftPanel ~L4924 / wireContentDrafts ~L4995), `prisma/schema.prisma`, `test/content-drafts.test.js`.
**Kabul:** DRAFT PATCH yapısal alanları günceller, **contentHtml sunucuda yeniden render edilir (istemci HTML vermez)**, geoScore yeniden hesaplanır, edge-cache invalidate; APPROVED/PUBLISHED → 409; panel inline düzenleme + canlı skor; `npm test` yeşil + escaping invariantı asserted.
**Risk/test:** Orta — istemci ham `contentHtml` POST ederse escapeHtml bypass = kama kırılır; **yapısal-alan + sunucu-render kuralı load-bearing**. +4 test (re-derive+escape, `<script>` escape, 409, cache invalidate).

---

## NEXT — 1-2 ay (kama-güçlendiren, orta-derin)

### X1. Üretilen taslaklara gövde-içi iç+dış link (kanıt-bağlı)  ·  efor **M**  ·  ALIGNED  ·  BUILD-HONEST-VARIANT
**Hedef:** Soro'nun otomatik linkleme kozu — ama **yalnız kanıtlı** kaynaklara.
**Mevcut durum:** `renderContentDraftHtml` (contentDrafts.js:93-119) sadece başlık/paragraf/tablo/jsonLd basıyor, **sıfır `<a href>`**. Link adayları üretim anında ZATEN scope'ta: iç = `site.documents[].url` + `targetRoutes()` (same-site doğrulu, `sameSiteUrl`/`strictSameSiteUrl`); dış = `gap.sourceDomains` (AI'nın o sorgu için ZATEN alıntıladığı otoriteler, ör. tr.wikipedia.org).
**Scope:** `renderContentDraftHtml`'e link pass: iç link → `draft.targetPage` + 1-2 `site.documents` URL'i (anchor = kanıttaki sayfa başlığı, serbest LLM metni DEĞİL); dış link → **YALNIZ `gap.sourceDomains`** (LLM-uydurma URL ASLA), `rel='nofollow noopener'`. `links` arg'ı (`{internal,external}`) `sanitizeGeneratedDraft`/`renderContentDraftHtml`'e geç. **Deterministik (yeni LLM çağrısı yok)** → saf-render testinde kalır.
**Dosyalar:** `services/content/contentDrafts.js`, `test/content-drafts.test.js`, `test/unit/draft-geo-score.test.js`.
**Kabul:** contentHtml gövde-içi `<a href>` içerir; her iç link same-site (mevcut validatörle); her dış link o taslağın `gap.sourceDomains`'inde + `rel=nofollow`; hiçbir href/anchor sınırsız LLM metninden gelmez; render saf (ağsız) kalır; `npm test` yeşil.
**Risk:** **Dış link = kama riski** (keyfi LLM domain'i linklemek = atıf-yoluyla-uydurma). Mitigasyon: dış href yalnız zaten-alıntılı kanıttan. geoScore yukarı kayabilir → fixture güncellemesi. **Niye:** GEO sinyali güçlenir, uydurma yok.

### X2. WordPress'e makale-başı SEO meta (description/title/slug/excerpt + Yoast/Rank Math)  ·  efor **L**  ·  ALIGNED  ·  BUILD-HONEST-VARIANT
**Hedef:** Soro her posta meta basar; bizde meta yalnız **ana sayfa-seviyesi** edge enjektörü, WP postunun kendisine gitmez.
**Mevcut durum:** `ContentDraft` modelinde meta sütunu YOK. 3 yayın yüzeyi de sadece title+content+status yolluyor: REST `createWpDraftPost` (wordpressPublisher.js:222), plugin `wp_insert_post` (geo-saas-injector.php:1562), publicDraft projeksiyonu. **Plugin ZATEN Yoast/Rank Math algılıyor** (php:323-332) ve ana-sayfa META_TAGS enjektörü SEO-plugin varsa geri çekiliyor (php:701-709) → makale-başı meta, plugin varsa onun postmeta anahtarlarını kullanmalı, yoksa native `post_excerpt`/`slug`.
**Scope:** **Schema:** `ContentDraft`'a `metaDescription/seoTitle/slug/excerpt` + migration. **Üretim:** LLM JSON kontratına grounded `metaDescription` (≤160) + `excerpt`; `slug` `targetQuery`'den TR-uyumlu slugify (`tenantSlug.js`); `sanitizeGeneratedDraft`'te sanitize. **REST:** payload'a excerpt+slug (Yoast'ı REST üzerinden yazma — native excerpt+slug güvenli). **Plugin:** `post_excerpt`+`post_name`; `meta_input`'a Yoast algılanırsa `_yoast_wpseo_metadesc/_title`, Rank Math ise `rank_math_description/title`, yoksa native excerpt (mevcut geri-çekilme mantığını aynala). **Test edilebilirlik:** saf `buildSeoMeta(draft, {seoPlugin})` mapper'ı ayıkla.
**Dosyalar:** `prisma/schema.prisma`, `services/content/contentDrafts.js`, `services/content/wordpressPublisher.js`, `wp-plugin/geo-saas-injector/geo-saas-injector.php`, `test/wordpress-publisher.test.js`, `test/content-drafts.test.js`.
**Kabul:** ContentDraft meta'yı saklar; üretim grounded (uydurmasız) meta verir; REST excerpt+slug yollar; plugin algılanan SEO-plugin'e doğru anahtarı yazar (yoksa native excerpt, **duplicate tag yok**); `buildSeoMeta` her branch için unit-test'li; `npm test` yeşil.
**Risk:** **En yüksek-bağ (highest-coupling)** — Prisma migration + REST/plugin/edge kilitli-adım. Yanlış Yoast anahtarı = duplicate/boş meta (kod bundan açıkça korkuyor, php:701-703). `wordpress-publisher.test.js:116-127` POST gövde assertion'ı güncellenir.

### X3. Giden deploy/yayın webhook'ları (tenant-başı, HMAC-imzalı)  ·  efor **M**  ·  ALIGNED  ·  BUILD
**Hedef:** Soro'nun webhook/export kozunun **kanıt-odaklı** hâli — deploy+publish kanıtını Slack/Zapier/kendi dashboard'a akıt.
**Mevcut durum:** Giden içerik webhook'u YOK. Tek giden HTTP: `ga4Forward.js` (fire-and-forget, asla throw etmez — **ideal şablon**) + `alerts.js postWebhook` (tek global env URL, imzasız). Deploy-event geçiş noktaları temiz: `boostVerifier.verifyBoostDeployment` (GENERATED→DEPLOYED), `publishContentDraftToWordpress`.
**Scope:** `services/webhooks/outbound.js` → `emitWebhook(tenantId, eventType, payload)` (fire-and-forget, never-throws, `ga4Forward` modelinde). Tenant-başı `webhookUrl`+`webhookSecretEnc` (secretBox); JSON `{event,tenantId,occurredAt,data}` **SSRF-guard'lı** fetch + `X-GeoSaaS-Signature` (HMAC-SHA256) + 5s timeout. İki noktada emit: (1) `verifyBoostDeployment` DEPLOYED → `deploy.verified`; (2) publish başarısı → `draft.published`. Panel: GA4 kart desenini aynala. **Scope dışı:** retry queue, delivery log, event-tipi filtresi.
**Dosyalar:** `services/webhooks/outbound.js` (yeni), `services/boost/boostVerifier.js`, `services/content/wordpressPublisher.js`, `services/crypto/secretBox.js`, `prisma/schema.prisma`, `controllers/insightsController.js`, `routes/insights.js`, `test/outbound-webhook.test.js` (yeni).
**Kabul:** Tenant bir giden webhook URL+secret ayarlar (SSRF-doğrulu, secret şifreli); DEPLOYED/publish'te imzalı JSON POST'lanır; **fire-and-forget** (yavaş/hatalı webhook deploy/publish'i ASLA bloklamaz); ayarsızsa no-op; `npm test` yeşil.
**Risk:** **SSRF kritik** — URL kullanıcı-kontrollü + prod'dan DIŞARI → `assertPublicHttpUrl`+`safeHttpAgents` ZORUNLU. Emit, prisma commit'inden SONRA (transaction içinde değil).

---

## LATER — fırsatçı

### L1. İkinci gerçek CMS yayını — Ghost Admin API (Shopify DEĞİL)  ·  efor **L**  ·  ALIGNED  ·  BUILD-HONEST-VARIANT
**Mevcut durum:** Gerçek yayın YALNIZ WordPress (`wordpressPublisher.js`). Shopify/Webflow/Wix "entegrasyonu" ölü MOCK (`boostEngine.simulateWebhookDeploy` → `config/mockStore.json`, eski `/api/boost` yolu).
**Scope:** `services/content/ghostPublisher.js` — `wordpressPublisher.js`'i birebir aynala (connectGhost: Admin API key id:secret doğrula + secretBox; createGhostDraftPost: `POST /ghost/api/admin/posts/?source=html` `status:'draft'`, hepsi SSRF-guard + same-host; autoPublish). Taslak yaşam-döngüsünü genelleştir (`wpPostId/wpUrl`→`publishedPostId/publishedUrl` + `publishTarget` enum) **VEYA** düşük-risk: `WpConnection` dokunma, ayrı `GhostConnection` ekle. **`boostEngine.js` mock'una DOKUNMA.** **Neden Ghost, Shopify değil:** Ghost API WP'nin yapısal ikizi (status:draft+html, OAuth app-review yok); Shopify OAuth+blog_id+body_html ister VE head'e JSON-LD enjekte EDEMEZ → kamayı kırar.
**Dosyalar:** `services/content/ghostPublisher.js` (yeni), `wordpressPublisher.js`, `contentDrafts.js`, `secretBox.js`, `ssrfGuard.js`, `insightsController.js`, `routes/insights.js`, `prisma/schema.prisma`, `public/app.js`, `test/ghost-publisher.test.js` (yeni).
**Kabul:** Tenant Ghost Admin key+URL girer (canlı doğrulanır, şifreli saklanır, host≠tenant.url → red); APPROVED taslak Ghost'a **DRAFT** olarak gider (insan Ghost'ta yayınlar — 2-kapı kuralı); autopilot bağlıysa Ghost'a basar; **WP testleri hâlâ yeşil**.
**Risk:** Sütun rename destructive migration (düşük-risk: ayrı GhostConnection ile rename'den kaçın). Ghost JWT (HS256, kid, 5dk exp) WP Basic'ten farklı auth.

### L2. Autopilot kadans görünürlüğü (UI)  ·  efor **M**  ·  ANTI-WEDGE→honest  ·  BUILD-HONEST-VARIANT
**Mevcut durum:** Dürüst varyant ZATEN var — `autoPublishApprovedDrafts` `status:'draft'` hardcoded + haftalık heartbeat + `autoGenerate` onay-kuyruğu doluysa no-op. **Kör günlük-yayın YOK.**
**Scope:** Kör günlük yayın **YAPMA**. Sadece mevcut kadansı GÖRÜNÜR kıl: panelde haftalık program + "sonraki çalışma" + "onayını bekleyen (N)" durumu (kadans = bilinçli ürün kararı, eksik özellik değil). Opsiyonel tenant-başı kadans düğmesi (haftalık default; günlük yalnız opt-in ve **STILL WP draft**, asla auto-live). `status:'draft'` hardcoded kalır.
**Dosyalar:** `services/scheduler/agentHeartbeat.js`, `services/content/wordpressPublisher.js`, `services/content/contentDrafts.js`, `config/env.js`.
**Kabul:** Panel kadans + bekleyen-onay sayısını dürüstçe gösterir; **hiçbir yol insan onayı olmadan canlı yayınlayamaz** (test korur); CONTEXT.md güncellenir.

### L3. Türkçe "GEO öğren" pazarlama kütüphanesi + sözlük  ·  efor **M**  ·  ALIGNED  ·  BUILD
**Mevcut durum:** Pazarlama "öğren" kütüphanesi/sözlük YOK. `/rehber` = auth-arkası in-app KURULUM how-to (`renderGuide`), pazarlama değil.
**Scope:** Minimum yüzey: statik `public/ogren.html` hub + `public/sozluk.html` (~15-25 TR GEO/AEO terimi: GEO, AEO, llms.txt, JSON-LD, AI Overviews, atıf, entity, sameAs, schema.org, funnel...) + 3-5 evergreen açıklayıcı. Her sayfa Article/FAQ JSON-LD + TR meta → **sayfalar kendileri AI yanıtında çıksın (ürünü dogfood = kanıt)**. index.html footer + araçlar hub'ından link. CMS/DB yok, düz HTML.
**Dosyalar:** `server.js` (yeni `/ogren`, `/sozluk` route), `public/ogren.html` + `public/sozluk.html` (yeni), `public/index.html`, `public/llms-full.txt` (çapraz-link).
**Kabul:** `/ogren` + `/sozluk` 200; sözlük ≥15 terim + anchor; geçerli Article/FAQ JSON-LD + TR meta; footer link; **içerik el-yazımı (auto-bulk YOK)**; `npm test` yeşil.
**Risk:** Mühendislik düşük; gerçek maliyet TR içerik yazımı — **küçük küratörlü kütüphane, içerik-fabrikası tuzağına düşme** (v1 = 1 hub + 1 sözlük + birkaç makale).

### L4. Ajans/partner atıf (referans kodu — ÖDEME YOK)  ·  efor **L**  ·  NEUTRAL  ·  BUILD-HONEST-VARIANT
**Mevcut durum:** Affiliate/referral PROGRAMI yok. Var olan: AGENCY plan tier + çok-tenant portföy + white-label (`updateWorkspaceBranding`) + `WorkspaceInvite` (ekip daveti, affiliate değil). `AiReferralHit` = AI-trafik atıfı (alakasız).
**Scope:** **Tam affiliate ödemesi YAPMA** (~1 self-pilot iken komisyon motoru erken + odağı dağıtır). Dürüst minimum: (1) signup'a `referredByCode` + hafif `Partner/ReferralCode` modeli, register'da kod yakala, admin'de "kimleri getirdin" göster; (2) "Ortak/Ajans" salt-okunur atıf paneli (mevcut white-label+portföy yüzeyini kullan). **Komisyon %/ödeme + Iyzico payout → ayrı sonraki epic, ödeyen müşteri gelince.** (Ödeyen müşteri yokken "sana öderiz" = uydurma kazanç hikâyesi.)
**Dosyalar:** `prisma/schema.prisma`, `services/auth/workspaceInvites.js` (token deseni), `controllers/adminController.js` (PLANS/branding), `controllers/authController.js` (register).
**Kabul:** Workspace/partner referans kodu/linki üretir; kodlu signup atfedilir (saklanır, admin/partner görünür) **uydurma komisyon/kazanç rakamı OLMADAN**; v1'de payout yok (açıkça ertelendi); AGENCY+white-label dokunulmaz; migration temiz + `npm test` yeşil.

---

## WON'T BUILD — bilinçli (anti-wedge). Bunları "boşluk" sanıp eklemeye çalışma.

| Soro özelliği | Karar | Gerekçe |
|---|---|---|
| **Kör günlük canlı otomatik yayın** | SKIP (honest var olan) | "Uydurma yok" + dürüst before/after kanıtı, haftalık + **2 insan kapısını** gerektirir. Dürüst varyant zaten yaşıyor (`agentHeartbeat` haftalık, WP `status:'draft'`). Bkz. L2 = sadece görünürlük. |
| **AI görsel üretimi** | SKIP (honest var olan) | Soro'nun en-şikayetçi özelliği. Dürüst varyant ZATEN canlı: `multimodal.js` gerçek sayfa medyasını denetler + müşterinin KENDİ görseline `ImageObject` şeması önerir (uydurma yok). Opsiyonel ekstra: gerçek img+alt'tan **yapıştırılabilir ImageObject JSON-LD** üret (efor S, sıfır uydurma). CONTEXT.md:171'de "Kasıtlı YAPILMADI". |
| **50+ dilde içerik (makine çeviri)** | SKIP (honest var olan) | TR first-mover tezine + kamaya aykırı. Dürüst varyant ZATEN canlı: `internationalReadiness.js` hreflang/lang DENETLER ("tek-pazar için gerekmez, eksiklik hata değil"). İçerik `locale:'tr'` kilitli kalır. |
| **Marka-sesi öğrenme (tone/style mill)** | SKIP | İçerik-fabrikası estetiği; ölçülebilir AEO/atıf getirisi YOK + uydurma üslup davet eder. AI atıfı için önemli "ses" yapısaldır (H2/H3, grounded cevap, şema) — `contentDrafts`/`geoTechniques` zaten zorluyor. CONTEXT.md'ye non-goal satırı ekle. |
| **Uzun-form makale fabrikası (kelime-sayısı)** | SKIP-as-mill / X1'le honest | Uzunluk için uydurma dolgusu = tam anti-pattern (Soro/AutoSEO eleştirisi). Grounded kısa-form + kanıt-bağlı uzunluk korunur. Gövde-içi link X1'de honest çözülür. `MAX_DRAFTS=3` + grounding prompt + `geoTechniques` skoru sert kapı. |
| **Referral ÖDEME motoru** | DEFER | Ödeyen müşteri yokken komisyon/payout = erken + uydurma kazanç. L4 yalnız atıf (ödemesiz). |

---

## Önerilen sıra (özet)
**NOW:** N1 (next-best-actions) → N2 (araçlar hub) → N3 (taslak düzenleme)
**NEXT:** X1 (gövde-içi link) → X3 (giden webhook) → X2 (WP makale-meta, en ağır)
**LATER:** L2 (kadans UI) → L3 (öğren+sözlük) → L1 (Ghost) → L4 (referral atıf)

> En düşük-risk + en yüksek pilot-getiri **N1** ile başla (saf frontend, veri zaten var).
> Tek "para/CMS" dokunan ağır iş **X2/L1** — pilot doğrulandıktan sonra.
