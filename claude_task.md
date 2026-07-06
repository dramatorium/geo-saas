# CLAUDE_TASK — GEO SaaS Devir Notu (2026-06-17)

> Context sıfırlanınca soğuk-başlangıç için. Kodda/CONTEXT.md'de olmayan
> **operasyonel + stratejik + oturum-log** bilgiyi taşır. Kod yapısı detayı için
> **`CONTEXT.md`** (her özellikte güncel), deploy için `DEPLOY.md`, migration için
> `MIGRATIONS.md`. **Sırlar burada YOK** — VPS `/opt/geo-saas/.env` tek doğru kaynak.

---

## 0) ⚠️ DESIGN RESET (2026-06-22) — ÖNCE BUNU OKU

Kullanıcı bu oturumda yapılan **v2 panel + landing tasarımını BEĞENMEDİ** → "her şeyi yedekle + sil, sıfırdan yeni tasarım." **§12/§13'teki v2 prototip/tasarım işi GERİ ALINDI — geçerli değil, yanıltıcı.** (Detay handoff: `.remember/remember.md`.)

**Canlı durum (deploy edildi, başarılı):**
- **PANEL** (`app.html`/`app.js`): `efd64db` baseline'a döndürüldü → **gv2pf YOK, eski v1.9 top-nav tasarımı** (commit `bd43769`). Kod %100 temiz (0 gv2pf). _Not: gv2pf bu oturumda eklenmişti (`d90cf8f`/`ce7a732`), tümü geri alındı._
- **LANDING** (`index.html`): temiz **placeholder** (commit `2491963`). `landing.js` orphan.
- ⚠️ Kullanıcı eski tasarımı görürse = **tarayıcı cache** (SPA app.js); hard-refresh/incognito.

**YEDEK (kayıp yok):** branch `backup/design-v2-2026-06-22` + `design-backup-v2/` klasörü (eski index/landing + 30+ prototip). Geri dön: `git checkout backup/design-v2-2026-06-22 -- public/`

**KORUNDU — bu oturumun backend işi (SİLME, tasarımdan bağımsız):** XSS escape (`boostEngine.escapeJsonLdForHtml`) · ödeme grace (`resolveSubscriptionPlan`) · hesap-kilidi (`countRecentAuthFailures`) · graceful shutdown · DLQ retention · route-smoke + çapraz-workspace · kod-incelemesi #1-7/9b/9c (GSC enc-key/req.user.sub/conversion-clamp/admin-brand-audit/gsc-revoke/render-self-heal/withRetry-quota/mentionSentiment/alert-cooldown). Hepsi commit'li + canlı. **`npm test` = 808 pass / 0 fail / 1 skip.**

**SIRADAKİ (taze oturum, görsel-odaklı):** Kullanıcı **yeni referans** verince → prototip → onay → `app.html`/`app.js`/`index.html`'e uygula. Geri aç: `frontend-smoke.test.js` test 128 landing assert'leri + test ~150 (`test.skip` "public audit SEO checklist") — yeni landing gelince. Referanslar **net adlandırılsın** (hash-isim sorunu yaşandı).

---

## 1) Proje nedir
**geo-saas** — Türkiye pazarı için B2B **GEO (Generative Engine Optimization)** SaaS.
İşletmeyi AI motorlarında (ChatGPT/Gemini/Perplexity/**Google AI Overviews**/**Copilot**)
"alıntılanabilir" yapar: JSON-LD + llms.txt üretir → sunucu tarafında basar (WP
eklentisi / Cloudflare Worker / edge API) → AI atıf oranını ölçer → otonom yeniden
optimize eder. **Canlı:** https://api.ogrehub.com/app.html

**Kullanıcı:** kadirhanaydin15@gmail.com. **Ekip BÜYÜYOR — artık 2 kişi değil**
(2026-06-13 kullanıcı belirtti; önerileri "küçük ekip" diye kısıtlama). **Tez:**
Türkiye first-mover; Türkçe kaması + ajans kanalı. Yanıtlar **Türkçe**, kısa + stratejik.

---

## 2) Altyapı & erişim
- **VPS:** `ssh root@187.124.176.114` (anahtar dev Mac'te, şifresiz). Dizin `/opt/geo-saas`. **8GB RAM.**
- **Stack (tek VPS, Docker Compose, Caddy HTTPS):** api (Express 5) · worker (BullMQ) · semantic (Python FastAPI :8000, ~2GB NLP) · render (Playwright/Chromium :3000) · postgres · redis. Cloudflare Worker + WP eklentisi yan kanallar.
- **Node 24** standardize (bu oturum): CI (`setup-node 24`) + Dockerfile (`node:24-slim`) + `.nvmrc` + `package.json engines >=24`.
- **Deploy akışı (YERLEŞİK):** `main`'e push → GitHub Actions CI (`verify`: prisma validate + `node --check` + `npm test`; geçerse self-hosted runner'da `deploy`: VPS'te `deploy.sh`, health-gate + otomatik rollback). **Bu oturumda push akışı aktifleşti** (öncesinde commit'ler yalnız lokaldi + `./deploy.sh` manuel; artık push = CI + auto-deploy, 12+ deploy yeşil geçti).
- **Migration:** startup'ta `migrate deploy` otomatik uygular (yeni tablolar deploy'da gelir).
- **⚠️ render VE semantic deploy'da OTOMATİK build EDİLMEZ** (2026-06-29 hız fix, §19) — değişince manuel: `docker compose up -d --build render` / `... semantic`. (Eskiden `up -d --build api worker` ikisini de gereksiz derliyordu → deploy ~5dk; artık `build api` + `up -d api worker` → semantic/render dokunulmaz, deploy ~224s→~99s.)
- **CI takılma tuzağı:** Redis bağlantısı açan testler `after()`'da `connection.disconnect()`+`cacheConnection.disconnect()` yapmalı; yoksa `node --test` per-dosya alt-süreçte asılı kalır (`--test-isolation=process`). **Bu oturumda `admin-delete-user.test.js` bu yüzden TÜM yerel suite'i blokluyordu → `after()` cleanup eklendi (commit 1cf8d29).**
- **VPS komut (ben):** `ssh root@187.124.176.114 "cd /opt/geo-saas && docker compose exec -T api node --input-type=module -e '...' </dev/null"` — `exec` heredoc stdin'i yutar → `</dev/null` ekle.

---

## 3) OTURUMLAR — yapılanlar (hepsi commit + CI-yeşil + canlı + push'lu)

### 2026-06-17 — FRONTEND/TASARIM (landing tam yeniden tasarım) + Agentic Web (Web 4.0) → **detay: CONTEXT.md**

**Landing `public/index.html` — çok-tur, görsel-odaklı tasarım keşfi** (kullanıcı referans paylaşır → prototip → onaylanınca canlı). Yön evrimi: Midjourney CRT token-yağmuru → Apple → füzyon(CRT+Apple+toggle) → editoryal/Tavus → İsviçre/grid → sentez → **editoryal-mono füzyon, Apple-hakim (`b274d1e`)** → **Apple tarzı navbar (`1787575` + ölü-link fix `1b01130`)**. Prototipler `public/prototype-*.html` (**untracked scratch**); canlı kaynağı `prototype-swiss.html` → `cp` ile `index.html` (workflow: kaynağı düzenle → cp → `npm test` → push).
- **CRT "girdap" token-yağmuru hero (canvas `#rain`):** polar-disk tohumlama (alansal-uniform, TAM halkalar → dönerken BOŞLUK yok), diferansiyel vorteks (`omega=SWIRL/(1+rho/R0)`), CRT barrel distortion, flicker (havuzdan yeniden-seçim), tema-duyarlı monokrom palet + veil, ~30fps throttle, visibilitychange pause. **Windows bug:** `prefers-reduced-motion:reduce` (Windows "animasyonları kapat") → girdap statik kalıyordu → düzeltme **MO=1 (TAM hız, reduce'tan bağımsız) + SWIRL 0.18** (`817065f`).
- **Aksan rengi: Type O Negative koyu orman yeşili** `#2b5d34` (dark `#3f9d5a`) — kullanıcı tercihi (turuncu→yeşil).
- **Apple navbar (bugünün son işi):** kapsül/pill nav SÖKÜLDÜ → `position:sticky;top:0`, **tam-genişlik**, **frosted** (`backdrop-filter: saturate(180%) blur(20px)`), ince alt hairline, 48px; logo solda (■ yeşil + GEO SaaS) · menü eşit yayılır (`Ürün`→#surec · `Ölçüm`→#model · `SSS`→#sss · `Rehber`→/rehber) · sağda ara/Giriş/tema(☾)/yeşil `Hesap aç`; **pill/çerçeve/dock YOK** (saf Apple). Yeni var `--nav-bg` (light/dark). `id="theme-toggle"` korundu. Prototip `prototype-applenav.html`. (Eski kapsül nav'dan kalma ölü link `#nasil` → gerçek `#surec`'e bağlandı.)

**Agentic Web / Web 4.0 (kullanıcı "1-4 yap") — geo-saas'ı AI'ya hem ARAÇ hem OKUNABİLİR yaptık:**
1. **MCP sunucusu** (`services/mcp/server.js` + `routes/mcp.js` + `test/mcp.test.js` 6 test): durumsuz Streamable HTTP, JSON-RPC 2.0 (`initialize`/`tools/list`/`tools/call`/`ping`), uç `POST /mcp`. Araç **`geo_audit`** → mevcut `/api/audit`'i iç HTTP (`127.0.0.1`) ile yeniden kullanır (controller'a dokunmadan; companyName boşsa host'tan türetir). PROTOCOL_VERSION `2025-06-18`.
2. **OpenAPI + ai-plugin manifest:** `public/openapi.json` + `public/.well-known/ai-plugin.json` (server.js route'u `dotfiles:'allow'`).
3. **llms.txt + llms-full.txt:** `public/llms.txt` (+ `/.well-known/llms.txt` route) + `public/llms-full.txt`.
4. **Semantik HTML + JSON-LD `@graph` dogfood:** Organization + SoftwareApplication + FAQPage + WebSite + WebPage/**Speakable** + OG/Twitter/canonical + `public/logo.svg`.

**⚠️ frontend-smoke kontratı (`test/frontend-smoke.test.js`) — landing'in İÇERMESİ ZORUNLU:** metrik-ayrımı ("Gerçek AI Görünürlüğü" / "Teknik AI Hazırlık Skoru" / "AI Performans Skoru" / "Gerçek görünürlük ölçülmeden birleşik skor yayınlanmaz") + "Sektöre uygun schema" + "On-page SEO denetimi" + `id="seo-block"` + `function renderSeo(seo)` + `renderSeo(data.seo)` + tarama akışı IDleri (scan-form/websiteUrl/scan-btn/score-ring/share-link/readiness-summary-value…). **DERS:** bir redesign bunları düşürdü → CI `verify` yakaladı → **deploy ATLANDI (canlı bozulmadı)** → geri eklendi. **Landing değişince push ÖNCESİ `npm test` ŞART** (kullanıcı-onaylı kural). **Test: 773 → 779 yeşil.**

**KASITLI ERTELENEN (riskli, kullanıcı-onaylı):** `app.js` tam token/ikon redesign (5561 satır, login-arkası, ~30 test'li davranış) · Vite build migrasyonu · auth sayfaları + paylaşılabilir rapor restyle (sadece SF/Inter font down-payment yapıldı). Asıl darboğaz hâlâ **ticari pilot (~21 Haz, §7)**.

### 2026-06-16 — güvenlik sertleştirme + rakip-boşluğu + frontend/UX + bugfix → **detay: CONTEXT.md**

**Bugfix:**
- **F4** i18n/hreflang denetimi (önceki oturumdan sarkan) tamamlandı + canlı.
- **"Yükleniyor…" sonsuz takılma** (`num()` global helper): `num` ~47 panelde global sanılıyordu ama yalnız 2 fonksiyonda `const num` idi → `ReferenceError` (renderTenant→coachingPanel→offSitePanel) tüm tenant detay sayfasını donduruyordu. `pct` yanında global yapıldı. **(Kullanıcı F12 konsol hatasını paylaştı → tek satırda bulundu.)**
- **Kota "300'e sıçrama"** (`resolveScanCoverage`): citation scanner etkin motorlardan biri (SerpApi kotası/xAI limiti) eksik kalınca TÜM taramayı atıp kota tüketmiyordu → rezervasyon retry/6sa-sweep ile RELEASED → kullanıcıya "tarama hakkı ~1 gün sonra sıfırlanır" görünüyordu (çok-motor sonrası her tarama). Artık tamamlanan motor alt-kümesiyle KAYDET+consume; yalnız hiç motor tamamlanmadıysa retry.

**Güvenlik denetimi + sertleştirme:** Denetim → **IDOR/SQLi/SSRF YOK** (requireTenantAccess tutarlı, Prisma query-builder, safeGet). Düzeltmeler: **#1** `/login` authLimiter (brute-force açığıydı — tek limitsiz auth route'u) · **#2** form-data CVE (`npm audit fix`→4.0.6; kalan 19 moderate Sentry/OTel transitive, `--force` riskli→bırakıldı) · **#3** `jwt.verify algorithms:['HS256']` pin · **#5** CSP güvenli alt-küme (base-uri/object-src/frame-ancestors/form-action; script/style KASITLI serbest — Tailwind Play CDN unsafe-eval ister) · **rate-limiter konsolidasyon** (in-memory `rateLimiter.js` SİLİNDİ → tek Redis sistemi) · **Python deps `==` pin** · **disk-şifreleme ATLANDI** (bulut VPS'te düşük ROI).
- **Yedek şifreleme:** `GEO_BACKUP_ENC_PASSPHRASE` set'liyse `backup-db.sh` AES-256-CBC+PBKDF2 → `.sql.gz.enc` (offsite şifreli); `verify-backup.sh`+`install-cron.sh` uyumlu. **⚠️ passphrase kaybolursa yedek kurtarılamaz** (parola yöneticisinde sakla).
- **Audit log:** `AuditLog` modeli + `recordAudit` (best-effort/defansif/asla fırlatmaz). login·login_failed·password_change·account_delete·logout_all·admin_plan_change·admin_user_delete (IP'li); `GET /admin/audit-logs` + renderAdmin paneli; retention `AUDIT_LOG_RETENTION_DAYS` (365).
- **2FA/TOTP:** `User.totpSecret`(secretBox şifreli)/`totpEnabled`/`totpBackupCodes`(sha256); `/auth/2fa/{setup,enable,disable}`; login `totpRequired` → 2-adım (totpToken/backupCode); Profil 2FA kartı (kur→QR→onay→yedek kodlar) + login kod ekranı. Lib: otpauth+qrcode. **2FA-kapalı login yolu değişmedi.**
- **Sahte/geçici e-posta savunması:** format + **121k disposable liste** (`disposable-email-domains` pkg) + curated + **validator.pizza gerçek-zamanlı API** (fail-open + Redis cache; offline kaçırırsa) + **junk-hesap otomatik temizliği** (doğrulanmamış+disposable+7g+ADMIN-değil → sil, haftalık) + **`BlockedEmailDomain` otomatik-büyüyen kara liste** (silinen domain register'da reddedilir). DÜRÜST sınır: %100 yeni-disposable yakalanamaz (arms race).

**Rakip-boşluğu (7 site teardown — Sheltron/Visby/AIOSEO/Roible/Flatart/Kentmedia/geohizmetleri):** **3. taraf dizin varlık denetimi** (`directoryPresence` — Wikipedia/G2/Crunchbase/Trustpilot/Şikayetvar… proaktif "profilin var mı" checklist; cited>detected>missing) · **sonuç-bazlı garanti** (`guarantee` — proof'tan met/on_track/not_met; Sheltron blöfüne karşı holdout-kanıtlı GTM kozu) · **sektör sorgu paketleri** (`sectorQueryPacks` — 10 TR sektör, query-manager'da tıkla-ekle). **Kasıtlı YAPILMADI:** derin AI içerik/görsel üretimi (Visby'nin en şikayet edilen özelliği + uydurma-yok kamasına aykırı).

**Frontend/UX:**
- **Kapsamlı 2-sütun kayıt/giriş sayfası** (`renderAuth`): solda ürün değer-önerisi paneli (6-motor/deploy/kanıt/ajans), sağda form. Boş ortalı kart → dolu/ikna edici sayfa.
- **Tenant URL slug** (`Tenant.slug` + `services/tenantSlug.js`): ham CUID `/tenant/cmqb88…` → `/tenant/lagantyapi-com`. `requireTenantAccess` artık **id VEYA slug** çözer (findUnique→findFirst) + `req.params.id/tenantId`'yi gerçek id'ye yazar (handler'lar şeffaf); yeni onboarding'de, eski getTenant'ta lazy-backfill. Güvenlik/ownership değişmedi.
- **Kayıt formu genişletildi → TÜM alanlar ZORUNLU** (kullanıcı tercihi): Ad Soyad·Şirket·Web sitesi·Sektör·Telefon·"nereden duydunuz" (form `required` + backend `400 FIELDS_REQUIRED`; sıra email/password→fields→disposable); `User.name`/`phone` + `Workspace.signupMeta{sector,website,heardFrom}`. ⚠️ **zorunlu telefon → KVKK aydınlatmaya ekle** + friction artar.

**Backend provizyon (KULLANICI `.env`'e girdi — kod değil):** OpenAI/Perplexity/Anthropic/xAI/SerpApi anahtarları + **SMTP Hostinger** (`noreply@ogreweb.com`, 465/secure) + `GSC_TOKEN_ENC_KEY` → çok-motor ölçüm + gerçek e-posta gönderimi + 2FA/secret-şifreleme CANLI. **Sentry/alert:** kod HAZIR, `SENTRY_DSN`+`ALERT_WEBHOOK_URL` env bekliyor. **⚠️ Kullanıcı prod sırlarını ekran-görüntüsüyle sohbete sızdırdı → rotasyon önerildi (JWT_SECRET/AI anahtarları/MAIL_PASS); yapıldı mı teyit edilmedi.**

**Migration (bu oturum):** `add_tenant_ga4`(sarkan) · `add_blocked_email_domain` · `add_audit_log` · `add_user_2fa` · `add_tenant_slug` · `add_signup_fields`. **Test: 716 → 773 yeşil.** **Commit footer bu oturum: `Co-Authored-By: Claude Opus 4.8`** (önceki oturumlar Fable 5).

**SIRADAKİ: FRONTEND/TASARIM** — kullanıcı tasarım görselleri/referansları toplayıp paylaşacak → BİRLİKTE önceliklendirilmiş yol planı + mockup (görsel-odaklı/plan-önce, hemen kodlama YOK; memory `frontend-design-workflow`). Profesyonelleştirme kaldıraçları konuşuldu: tasarım sistemi/token · tipografi (Inter/Geist) · emoji→çizgi-ikon · veri-viz · skeleton/empty states · marka kimliği · (ops.) Vite build adımı.

### 2026-06-15 — GEO/AEO derinleştirme (17 özellik, internet-tarama temelli) → **detay: `CHANGELOG.md`**
A1 off-site oyun kitabı · A2 AI dönüşüm/gelir atfı · B1 sorgu-hacmi (GSC proxy) · B2 karşılaştırma
tablosu+ItemList · B3 tazelik alarmı · C1 Grok+AI Mode motorları (8 motor) · C2 yanıt konum+sentiment ·
C3 entity/Wikidata · D1 **olgusal doğruluk/halüsinasyon monitörü** · D2 query fan-out · D3 yayın-öncesi
GEO skoru · D4 düşüş/rakip-geçiş/halüsinasyon alarmı · E3 multimodal/Speakable · G1 rakip sentiment ·
G2 persona · G3 içerik brief · G5 pay-per-crawl advisory · **ROI hesaplayıcı + vaka-üreteci + lift rozeti**
(kanıt-ürünleştirme) · **sektör benchmark + holdout/nedensellik** (moat) · Agent Analytics (crawl→atıf) ·
CSV export · güç hesaplayıcı · deploy disk-hijyeni prune. **Test: 532 → 716, hepsi yeşil.** G4(E-E-A-T) +
onboarding sihirbazı zaten vardı; E4 redundant → dürüstçe atlandı. **Temiz/dış-bağımlılıksız backlog bitti.**

### 2026-06-14 — TİCARİ KAMA + güvenlik + boost Tier 1-4
> Numaralar bu oturumun kendi backlog'u (eski güvenlik-incelemesi #16-20 ile karıştırma).
> Detay CONTEXT.md'de. **Test: 455 → 532, hepsi yeşil.**

**Admin & hesap yönetimi:**
- **Admin kullanıcı silme** (`11956de`): `DELETE /api/admin/users/:userId` + panelde "Sil" butonu. Guardrail: kendini silemez, son ADMIN silinemez. → Prod'da ikinci admin (`admin@ogrehub.com`) SİLİNDİ; **tek admin `admin@ogreweb.com`** kaldı.
- **Self-servis hesap silme (#16, KVKK, `66cc58e`):** `DELETE /api/auth/me` — parola re-auth + son-ADMIN guard; tek kullanıcıysa workspace + tüm tenant verisi silinir (Tenant.workspace SetNull → tenant'lar açıkça silinir; sonra workspace cascade), paylaşılan workspace'te yalnız kullanıcı. Dashboard'da "Hesabı sil" tehlikeli-bölgesi.

**Güvenlik sertleştirme turu (#1–#5 + CORS + Node24, `7dd8b28`/`2d5d831`/`dc1970a`/`02f23fa`/`f0416e9`):**
- **#1 Beacon DoS:** `beaconLimiter` — `/edge/visit`+`/edge/crawl` tenant-scoped (IP değil → IP rotasyonu tavanı aşamaz), `BEACON_RATE_MAX`/dk (vars. 60).
- **#2 Retention:** `services/maintenance/retention.js` `runRetention()` haftalık heartbeat'te — YAŞ: AiReferralHit/AiCrawlHit (180g), SerpRankCheck/TechnicalCrawl (365g); SAYI: CitationMetric tenant başına en yeni `METRIC_RETENTION_KEEP` (200, baseline-güvenli). + #9'da usageEvent/usageReservation eklendi.
- **#3 JWT iptal:** kısa access (`JWT_TTL` 12h→**1h**) + rotasyonlu refresh token (`RefreshToken` modeli, reuse=hırsızlık→aile iptal+sessionVersion bump) `services/auth/refreshTokens.js`. `POST /auth/refresh`+`/logout`+`/logout-all`. Frontend `api()` 401'de sessiz yeniler. Topbar "Tüm oturumları kapat".
- **#4 Plan-gating tutarlılığı:** injector erişimi her katmanda **tenant workspace planı** (edge runtime rol göremez). `requireTenantInjectorAccess` + UI flag rol-OR'u kaldırıldı.
- **#5 bcrypt cost 10→12** (`BCRYPT_COST`) + login'de şeffaf rehash (eski kullanıcılar girişte yükselir).
- **CORS allowlist** (`middleware/cors.js`): `CORS_ALLOWED_ORIGINS` env, VARSAYILAN BOŞ = same-origin (mevcut davranış; `*` asla açılmaz).
- **#6 Plan-gating friction + WP 1.8.1:** ADMIN-onboard tenant `workspaceId=null` → **workspace'siz tenant = pilot → injector AÇIK** (manuel PRO gerekmez); WP eklentisi doğrulama panelinde 403'ü plan-reddi ("planı yükselt") vs anahtar-reddi olarak AYIRIR (zip yeniden derlendi, `public/downloads/`).

**#7 CI (`1cf8d29`):** `actions/checkout@v5` + `setup-node@v5` (16 Haz deprecation) + admin-delete-user CI-hang fix.

**#9 Kredi→abonelik denetimi (`6fb46e5`):** Codex'in kredi→abonelik geçişi denetlendi (SAĞLAM: serializable + UsageEvent.reservationId @unique üç-katmanlı çift-tüketim koruması). 1 boşluk düzeltildi: **sızan RESERVED rezervasyon sweep'i** (`sweepStaleReservations` — reserveUsage'da lazy self-heal + haftalık global; >6sa RESERVED→RELEASED). + usage tabloları retention'a. + **stale-doc temizliği** (CONTEXT hâlâ kaldırılmış `creditService.js`/`creditGuard.js`/`CreditLog`'a atıf yapıyordu → usageService/usageGuard gerçeğiyle güncellendi).

**Yeni özellikler #10–#15:**
- **#10 GSC → marka talebi** (`64a3b82`): GSC gerçek aramaları huni sınıflamasından geçer → tracked'da boş kalan **Karar/marka talebi** aşaması gerçek tık/gösterimle dolar (`buildGscFunnelDemand`). Panelde "Gerçek arama talebi · Search Console".
- **#11 Pilot rapora SEO** (`24dc1e1`): haftalık pilot e-postasına SERP rank trendi + teknik crawl özeti (`buildSeoSummary`).
- **#12 Rakip karşılaştırması** (`516c104`+`d33d313`, Visby'nin yapamadığı): rakip on-page audit (ucuz) + SERP rank (rakip domainleri AYNI SerpApi çağrısından, ekstra maliyet yok) + rakip teknik crawl (ADMIN, `TechnicalCrawl.competitorId` migration). Panelde "🆚 Rakip karşılaştırması". `GET /insights/:id/competitor-seo`.
- **#13 Paylaşılabilir sağlık raporu** (`1714b52`, AJANS SATIŞ KOZU): tek tık → dondurulmuş GEO+SEO snapshot, public login'siz token link `GET /r/:token`, print→PDF. `SharedReport` modeli/migration. Dashboard'da "📄 Paylaşılabilir rapor".
- **#14 Teknik düzeltme → WP köprüsü** (`c03b928`): crawl+audit bulguları → düzeltme listesi → tek tık WP DRAFT görev-sayfası (`createWpDraftPost` ortak aktüatör, içerik autopilot WP yolunu paylaşır). Panelde ADMIN "WP'ye düzeltme taslağı gönder".
- **#15 Copilot/Bing citation motoru** (`d7cfc2c`): `engines/copilot.js` SerpApi `engine=bing` AI cevap yüzeyi (organik SAYILMAZ; env-gated SERPAPI_KEY). TR'de Copilot artıyor.

---

## 4) Aktive edilen gated özellikler — VPS .env durumu
> Yeni env'lerin hepsi `required:false` + default → prod `.env`'e EKLENMESE de kod
> default'u geçerli. (Prod `.env` `JWT_TTL`'i hiç pinlememiş → kod default 1h otomatik geçerli.)
- `RENDER_SERVICE_URL=http://render:3000` — render build+çalışıyor (mem_limit 1.5GB; `docker stats` izle).
- `SERPAPI_KEY` — AI Overviews + **Copilot (#15)** + SERP rank bununla aktif. **Free 100 arama/ay** → çabuk biter; SerpApi panelinden izle.
- `GOOGLE_OAUTH_*` + `GSC_TOKEN_ENC_KEY` — GSC configured. **⚠️ OAuth app "Testing" modunda → refresh token ~7g'de geçersiz** (kalıcı için app publish + Google doğrulaması, `webmasters.readonly` sensitive scope).
- Yeni env default'ları (kod): `JWT_TTL=1h`, `REFRESH_TTL_DAYS=30`, `BCRYPT_COST=12`, `BEACON_RATE_MAX=60`, `BEACON/SERP/CRAWL_RETENTION_DAYS=180/365/365`, `METRIC_RETENTION_KEEP=200`, `USAGE_RETENTION_DAYS=365`, `CORS_ALLOWED_ORIGINS=` (boş).
- **2026-06-16 PROVİZYON (kullanıcı `.env`'e girdi):** `OPENAI/PERPLEXITY/ANTHROPIC/XAI/SERPAPI` anahtarları + SMTP (`MAIL_*` Hostinger, `noreply@ogreweb.com`) + `GSC_TOKEN_ENC_KEY` → **çok-motor + e-posta + 2FA/secret-şifreleme CANLI** (artık "motor/SMTP ekle" diye önerme). Yeni env default'ları: `BLOCK_DISPOSABLE_EMAILS=true` · `EMAIL_DISPOSABLE_API=true` (validator.pizza, anahtarsız) · `REQUIRE_EMAIL_MX=false` · `JUNK_ACCOUNT_CLEANUP=true` · `JUNK_ACCOUNT_GRACE_DAYS=7` · `AUDIT_LOG_RETENTION_DAYS=365`. Opsiyonel (boşsa kapalı): `GEO_BACKUP_ENC_PASSPHRASE` (yedek şifreleme — set'lemek kullanıcının işi), `SENTRY_DSN`+`ALERT_WEBHOOK_URL` (observability, kod hazır).

---

## 5) Rakip analizi & moat
Rakip: **Visby AI** (ölçer, deploy ETMEZ) · AutoSEO (içerik+backlink, ölçüm yok) · Roible/RoiGeo (TR). Memory: `visby-ai-teardown`, `autoseo-teardown`, `roible-roigeo`.
**Kama:** *Diagnose → Fix → Deploy → **PROVE*** → mesaj **"kanıtlı GEO."**
Bu oturumla genişledi: **rakip teknik+GEO karşılaştırması (#12)** + **paylaşılabilir sağlık raporu (#13, ajans kozu)** + **çok-motor citation** (Gemini/OpenAI/Perplexity/Claude/AI Overviews/**Copilot**).
- **2026-06-29 — Soro (trysoro.com) teardown + icra yol haritası:** Soro = "SEO Autopilot & AI İçerik Yazarı" (anahtar kelime→uzun yazı→AI görsel→günlük otomatik yayın, 50+ dil, çoklu-CMS). **Farklı kategori** (içerik fabrikası vs bizim ölçüm/kanıt). Boşlukların çoğu eksiklik değil bilinçli ayrışma ("uydurma yok"). Kod-seviyesi boyutlandırılmış, çalıştırılabilir plan: **`ROADMAP-SORO.md`** (NOW/NEXT/LATER + WON'T-BUILD; her madde dosya+efor+kabul kriteri). NOW-1 = panelde "Sıradaki en değerli hamleler" bloğu (saf frontend, veri zaten `coaching.*`'ta). ⚠️ free-tools prototipi uydurma "AI Otorite Skoru" içeriyor → olduğu gibi YAYINLANMAZ (N2'de dürüstleştirilir).

---

## 6) ⚠️ Codex eşzamanlılık uyarısı
Kullanıcı geçmişte **Codex'i aynı repo'da paralel** çalıştırdı (bu oturumda OLMADI). Yine de: yeni işe başlamadan `git status`; commit'siz başka değişiklik varsa üstüne yazma. **Bir seferde tek araç.**

---

## 7) Dürüst değerlendirme — ASIL DARBOĞAZ TİCARİ
- **Teknik:** derin + çalışıyor + kanıtlı (canlı /api/audit, render, AI Overviews, 532 test yeşil).
- **Ticari KANIT YOK:** Iyzico sandbox, **ödeyen müşteri yok**, merkezi hipotez (GEO ölçülebilir uplift sağlar) gerçek pilotta kanıtlanmadı.
- **Pilot GERÇEĞİ (2026-06-14 prod incelendi):** "lagantyapi.com pilotu" = kullanıcının kendi TEST/demo kayıtları — **gerçek ödeyen müşteri YOK** (6 dublike tenant / 6 workspace; bazıları çöp: asdasdsadas@, workspace-null, "test"). Mekanizma kanıtlı: injektör "test" workspace tenant'ında (cmqb88huy) 12 Haz CANLIDA doğrulandı (/llms.txt birebir eşleşti; gerçek AI crawl gelen TEK tenant — 6 hit). AMA 11 tenant'ta **0 VERIFIED** — proof döngüsü hiç kapanmamıştı, çünkü ONBOARDING boost'u **boş targetQueries** ile doğuyor → measureBoostImpact "no_target_queries" ile çıkıyordu.
- **İLK GERÇEK SELF-PİLOT KURULDU (2026-06-14):** (a) kod düzeltmesi `resolveTargetQueries` (commit `e93d7aa`, CI-yeşil+canlı): boost targetQueries boşsa tenant.trackedQueries'e düşer → her boost ölçülebilir. (b) "test" tenant DEPLOYED boost'una (`cmqb89c90`) 5 targetQueries backfill edildi. **deployedAt 12 Haz 18:28 → 7g eşiği 19 Haz 18:28 → ~21 Haz haftalık tarama İLK verdict'i üretecek.** Baseline ≈ %32 görünürlük (14 Haz erken okuma 38 — gürültü olabilir). **lagantyapi.com'u 21 Haz'a kadar ELLEME** (injektör canlı kalsın ki "sonra" metriği oluşsun).
- **Kullanıcı commercial bottleneck'i bilinçli erteledi** ("sonra halledelim"). İlk adım: pilotun ölçülebilir önce/sonra sonucuna bakmak → varsa #13 ile case-study/paylaşılabilir rapor üret → ajans kanalı outreach.
- **2026-06-16 güncelleme:** Prod artık TAM PROVİZE (çok-motor + SMTP + güvenlik sertleştirildi — §3) + tüm kanıt araçları hazır. Self-pilot verdict'i ~21 Haz (~5 gün). Kullanıcı bu turda güvenlik + frontend'e odaklandı; **ticari pilot hâlâ asıl darboğaz**, bilinçli sırada. Verdict gününde §7-sıra-1'i çalıştır.
- **2026-06-17 güncelleme:** Kullanıcı frontend/tasarım turuna devam etti (landing tam yeniden tasarım + Apple navbar + Agentic Web — §3). **Self-pilot verdict'i artık ~4 gün** (~21 Haz). Ticari pilot hâlâ asıl darboğaz; verdict gününde §10-sıra-1.

---

## 8) Çalışma kuralları / kullanıcı tercihleri
- **Her yeni güncelleme/özellik ekleme-kaldırmada ÜÇ dokümanı BİRLİKTE güncelle: `CONTEXT.md` + `claude_task.md` + `brain/` Obsidian vault** (kullanıcının açık kuralı, 2026-06-21). Vault tarafı: ilgili `svc-*`/`ctrl-*`/`data-*`/`flow-*` notu + gerekirse `brain/HOME.md` haritası. (`brain/` untracked yerel ikinci beyin; cold-start'ta `brain/HOME.md` oku.)
- Yanıtlar **Türkçe**, kısa + stratejik.
- **Ekip büyüyor → "2 kişi yapamaz" gerekçesi KULLANMA**; paralel/iddialı iş makul.
- **Commit footer:** aktif modelle imzala — 2026-06-16 oturumu `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>` (önceki oturumlar Fable 5).
- **Tasarım/frontend işinde:** **görsel-odaklı + plan-önce** — hemen kodlama YOK, çok-soru'lu AskUserQuestion YOK; kullanıcı görsel/referans paylaşır, birlikte yol planı + mockup yaparız (memory `frontend-design-workflow`). Backend/özellikte TERSİ: "yap/ekle" → uygula + commit + push.
- **Akış (kullanıcının açığa çıkan tercihi):** "ekle" deyince **otomatik commit + push** (push = CI + auto-deploy); ayrıca sorma — bir sorun olursa CI/health + rollback yakalar. (Oturum ortasında bu moda geçildi.)
- Migration ekleyince: startup'ta otomatik uygulanır; prod `.env`'e elle bir şey eklemek GEREKMEZ (yeni env'ler default'lu).
- Park: geo-saas olgunlaşınca Claude'la C++ 3B oyun motoru (memory `game-engine-side-project`).

---

## 9) Hızlı komut referansı
```bash
# yerel
npm test            # node --test, fake-prisma, ağsız (~4s, 779 test)
npm run check       # node --check tüm js
npx prisma validate

# VPS
ssh root@187.124.176.114
cd /opt/geo-saas && docker compose ps
docker compose logs -f api worker
docker stats                        # render RAM
docker compose up -d api worker     # .env değişince reload
docker compose up -d --build render   # render güncelle (otomatik DEĞİL)
docker compose up -d --build semantic # semantic/NLP güncelle (otomatik DEĞİL)

# deploy + CI (yerelden)
git push origin main                # CI verify + auto-deploy (health-gate + rollback)
gh run list --limit 3
gh run watch <RID> --exit-status

# admin parola sıfırlama (VPS)
docker compose exec -T api node --input-type=module -e '
import bcrypt from "bcryptjs"; import prisma from "./services/db/prisma.js";
const h = await bcrypt.hash("YENI_PAROLA", 12);
await prisma.user.update({ where:{ email:"admin@ogreweb.com" }, data:{ password:h, sessionVersion:{ increment:1 } } });
console.log("ok"); process.exit(0);' </dev/null
```

---

## 10) Hemen sıradaki iş
**🎨 AKTİF YÖN (2026-06-17): FRONTEND/TASARIM — landing yapıldı, devam ediyor.** Akış: kullanıcı görsel/referans
paylaşır → prototip (`public/prototype-*.html`, **untracked**) → onaylanınca canlı (kaynağı `prototype-swiss.html`
→ `cp index.html`). **Görsel-odaklı/plan-önce** (§8 + memory `frontend-design-workflow`): hemen kodlama YOK,
çok-soru YOK; referans gelince uygula. **TAMAMLANAN (2026-06-17, canlı):** landing tam yeniden tasarım (editoryal-mono
füzyon Apple-hakim + CRT girdap hero + ToN yeşil aksan `#2b5d34` + **Apple tarzı frosted navbar**) + Agentic Web/Web 4.0
(MCP `/mcp` + OpenAPI/ai-plugin + llms.txt/full + JSON-LD `@graph` dogfood). **Sıradaki frontend adayları (KASITLI ertelendi,
riskli — kullanıcı-onaylı):** `app.js` (login-arkası panel) token/ikon redesign · Vite build · auth + paylaşılabilir rapor
restyle. **Landing değişince push öncesi `npm test` ŞART** (frontend-smoke kontratı — §3).

**Teknik backlog TÜKENDİ (2026-06-15) + güvenlik/UX turu (2026-06-16):** güvenlik/altyapı + boost Tier 1-4 +
GEO/AEO A→G + moat + kanıt-ürünleştirme + rigor + (2026-06-16) güvenlik sertleştirme (2FA · audit log ·
e-posta guard · yedek şifreleme · login limiter) + rakip-boşluğu (dizin denetimi · garanti · sektör paketi) +
frontend (kapsamlı kayıt sayfası · tenant slug · zorunlu kayıt alanları) hepsi canlı + (2026-06-17) landing yeniden tasarım
+ Apple navbar + Agentic Web/Web 4.0 (**779 test**). Kalan
teknik maddeler dış-girdi/niş. **Detay: `CHANGELOG.md` + `CONTEXT.md`.**

> 📋 **Önceliklendirilmiş geliştirme listesi: `GELISTIRILECEKLER.md`** (2026-06-14, kaldıraca göre).
> ✅ **Tier 1–3 (8 madde) TAMAMLANDI (2026-06-14):** white-label rapor, otomatik kanıt kartı,
> lead-magnet (anonim public rapor), ajans portföy panosu, deploy-takip & nudge, duplicate
> guard, karşılaştırılabilir skor, sorgu-seti drift uyarısı (+ boost ölçülebilirlik fix).
> Hepsi commit + 565 test yeşil + deploy. Detay: CONTEXT.md "2026-06-14 — TİCARİ KAMA".
> **Kalan:** Tier 4 (observability prod-DSN/Iyzico/GSC publish/KVKK — çoğu dış) + Tier 5 (NER).

**ASIL ODAK: TİCARİ DARBOĞAZ (bkz. §7).** Sıra:
1. **Self-pilot verdict'ine bak (~21 Haz+)** — "test" tenant boost `cmqb89c90` (bkz. §7): VERIFIED/flat/worse? Önce/sonra (baseline ≈ %32). Proof döngüsünün İLK KEZ kapanması. **Pozitifse** → #13 paylaşılabilir rapor → ajans outreach; **düzse/negatifse** → merkezi hipotez (GEO ölçülebilir uplift) konuşuyordur — şimdi öğrenmek bir satır backend'den kıymetli. Önce/sonra okumayı VPS'te `runTenantBoostVerification(cmqb88huy...)` ya da read-only boostRun sorgusuyla yap.
2. Sonuç varsa → **#13 paylaşılabilir rapor** ile somut kanıt belgesi üret → **ajans kanalı outreach** (Türkçe e-posta/DM şablonu + one-pager). Çoğu sizin işiniz; kod sadece kolaylaştırır.
3. Kalan opsiyonel teknik backlog (düşük öncelik): GSC OAuth app publish (testing-mode 7g token sorunu), observability (SENTRY_DSN/ALERT_WEBHOOK_URL prod'a), Iyzico production kimlikleri, KVKK sayfası finalize + lawyer review.

**Not:** Kullanıcı "context dolacak, sohbeti sileceğim" dedi → bu dosya o yüzden güncellendi. Yeni oturum: önce bu dosyayı + `CONTEXT.md`'yi + **`brain/HOME.md` (Obsidian ikinci beyin — kod-seviyesi harita)** + `git log --oneline -20`'yi oku.

---

## 11) 2026-06-20 oturumu — Panel + Landing + Onboarding UI/UX yeniden tasarım

Tümü frontend/sunum ağırlıklı; backend yalnız 1 yeni uç (infer-site) + sektör LLM. Her madde commit + **789 test yeşil** + prod deploy. Detaylar `CONTEXT.md`'ye de işlendi.

### A. Tenant panel — sol sidebar + TAM MONOKROM
- Yatay 4 sekme → **sol sticky sidebar** (Genel bakış / AI görünürlük / SEO / İçerik / Kurulum). Üst kartlar (AI Performans Skoru, ölçüm kapsamı, motor trendi, marka/otorite) → "Genel bakış" bölümü. `public/app.js` (`tenantSidebar`/`tenantNavItem`/`wireTenantTabs` — `is-active` toggle), `public/app.html` (`.tenant-shell`/`.tenant-sidebar`/`.tenant-nav` CSS). Lazy panel + `[data-tab-panel]` sözleşmeleri KORUNDU.
- **Monokrom kök neden:** panelin AKTİF token sistemi "TERMINAL FÜZYON" bloğu (`app.html` ~205-229) baştan sona yeşil-tonluydu (`--page/--ink/--sub/--accent/--pos/--term-*`). Çözüm GLOBAL: `:root` + `html[data-theme=dark]` nötr gri palet override + emerald Tailwind sınıf remap + topbar logo gradient (`.terminal-brand-mark`) → `var(--accent)` + solid buton metni `var(--page)` kontrast. Negatif=kırmızı, uyarı=amber kalır. **Landing (index.html) yeşili korunur.**
- Açık-tema uyarı bandı kontrastı düzeltildi (amber/orange/rose açık tonlar → koyu okunur; `app.html` ~satır 171 remap genişletildi).

### B. Uyarı bandı kapat/ertele
- `anomalyBanner` başlığına **✕ (kalıcı kapat)** + **"Sonra hatırlat" (1 gün)**. Durum `localStorage` `geo_anomaly_dismiss_<tenantId>` = `{sig, until}`; uyarı setinin imzasına bağlı (yeni/farklı uyarı → bant tekrar görünür). `wireAnomalyBanner`. Backend yok.

### C. Kayıtta otomatik sektör çıkarımı (BACKEND eklendi)
- Yeni PUBLIC uç **`POST /api/auth/infer-site`** (`routes/auth.js`, `authLimiter`) → `inferSiteProfile` (`controllers/tenantController.js`): `onboardFromUrl` (SSRF-korumalı) + `detectLocation` + **LLM** (`classifySectorLlm` → `services/llm/generate.js`, Gemini→OpenAI) ile TEMIZ sektör; graceful (hata=boş, kaydı bloklamaz). Register'da website blur'da çağrılır (`wireSectorAutofill`). **Bug fix:** sektör çıkarımı şehri büyük/küçük harf farkından eleyemiyordu → case-insensitive (`validateTenantUrl` de düzeltildi). Canlı: lagantyapi→"Boya ve dekorasyon", sputnikedu→"Eğitim Danışmanlığı".

### D. Landing nav hesaba duyarlı + çok-kolonlu footer'lar
- `landing.js` IIFE: `geo_token` (JWT exp) varsa nav `Giriş→Profil` (/profil), `Hesap aç→Panelim` (/dashboard) + **Çıkış** (logout: `/api/auth/logout` + token temizle + reload). Süresi dolmuş/yok → default nav.
- **Footer** (21st.dev tarzı): landing (yeşil) + panel `app.html` (monokrom). Marka bloğu + **Ürün/Kaynaklar/Hesap** kolonları + yasal alt bar (`.foot-grid`/`.foot-link`). YALNIZ gerçek linkler (ölü kolon kopyalanmadı).

### E. Onboarding sihirbazı GÖRSEL yenileme
- Mevcut 5-adım sihirbaz (`renderOnboardingWizard`) sunumu eski koyu utility sınıflarından → açık monokrom: `wizardField/wizardSectorField` → `.field`, `wizardProgress` → alt **nokta-adım** (`.wizard-dots`), her adıma `.wizard-head` başlık + `.wizard-note` + ortalı Geri/Devam (`.dbtn`/`.dbtn-solid`), `competitorRows`/install/özet → hairline kart. **Handler/ID/backend DEĞİŞMEDİ** (tenant oluşturma korundu).

### F. Kayıt sayfası ortalı + parola göster toggle
- `renderAuth` kayıt modu → **`auth-solo`** ortalı tek-kolon kart (sol hero gizli) + alt **"Adım 1/5 · Hesap"** nokta-adım. Login iki-kolon kalır. Form/onsubmit/alan adları/sektör-autofill AYNI.
- Parola alanına **"şifreyi göster" göz toggle** (`data-pw-toggle`, login+register): tıkla → `type` password↔text, ikon eye↔eye-off. **"Şifre tekrar" EKLENMEDİ** (modern UX kararı: göster toggle yazım hatasını daha iyi yakalar + form kısa; e-posta doğrulama + şifre sıfırlama zaten güvenlik ağı).

### G. Prototip (production değil)
- `public/prototype-register.html` — **interaktif 7-ekran birleşik akış prototipi**: Hesap → Marka profili → Promptlar (Keşif/Değerlendirme/Karar huni rozetli) → Rakipler → Tamamla → **atıf taraması yükleme** (spinner+ilerleme) → **otomatik tenant açılır** (ilk skor). Deploy edildi ama gerçek kayıt/onboarding akışını DEĞİŞTİRMEZ — sadece tasarım.

### Önemli deploy run ID'leri
27851523595 (monokrom) · 27852977649 (infer-site sektör) · 27869439322 (landing nav) · 27869699365 (landing Çıkış) · 27873152951 (landing footer) · 27873524439 (panel footer) · 27874248388 (sihirbaz görsel) · 27883054442 (kayıt ortalı kart) · 27883399524 (parola toggle) · 27882755411 (prototip).

### KALAN — BÜYÜK İŞ (bkz. `.remember/remember.md`)
1. **Kayıt + onboarding'i TEK akışta birleştir:** Hesap → Domain → Marka → Promptlar → Rakipler → atıf taraması → otomatik tenant. **Kısıt:** sihirbaz adımları (tenant oluştur) auth ister ama kayıtta e-posta DOĞRULANMAMIŞ. **Çözüm:** onboarding verisi `workspace.signupMeta`'ya yazılsın → İLK DOĞRULANMIŞ GİRİŞTE saklanan veriden tenant OTOMATİK oluşturulsun (`verifyEmail`/ilk dashboard). Hazır prototip: `prototype-register.html`.
2. Sihirbaza zengin marka açıklamaları (Kısa/Temel/Detaylı — LLM) + huni-aşamalı **"Promptları İnceleyin"** adımı (yeni `suggest-queries` ucu) + tam-ekran takeover.

### Bu oturumda teyit edilen kurallar
- **Panel (`app.html`) TAMAMEN monokrom** (topbar/dashboard/tenant); yeşil EKLEME. Yeşil marka (#2b5d34) yalnız landing `index.html`.
- Açık tema varsayılan. "ekle"→sormadan commit+push (CI deploy). Landing/panel değişince **push öncesi `npm test` ŞART** (789). Tasarımda görsel-odaklı + plan/prototip-önce. Fact-forcing gate aktif (her ilk edit'te importer/etki/şema/talimat söyle).

---

## 12) 2026-06-21 — GÜVENLİK: JSON-LD stored XSS kapatıldı

**Bulgu (yüksek):** `boostEngine.generateSemanticAssets`, `<script type="application/ld+json">` bloğuna tenant verisini ham `JSON.stringify` ile gömüyordu (`<`/`/` kaçışsız). Saldırgan-etkili alan `</script><script>…` içerirse bloktan kaçar → worker `head.append(scriptBlock,{html:true})` (Cloudflare HTMLRewriter) **müşterinin CANLI sitesine** stored XSS basar. Kaynaklar: **`reviewBody`** (ham Google yorumu, `services/reviews/googlePlaces.js` — saldırgan hedef işletmeye kötü yorum yazar) + **`companyName`** (`safe()` yalnız trim). Pilotun en görünür güven kırıcısı.

**Fix:** yeni private `escapeJsonLdForHtml()` (`boostEngine.js`: `<`→`<`, `>`→`>`, `&`→`&`) **serileştirme sınırında**. `scriptBlock` TEK noktada (`generateSemanticAssets`) üretildiğinden worker + edge API + `services/boost/inject.js` zincirinin tamamı tek fix'le kapanır; `\uXXXX` JSON-geçerli → parser geri çözer (schema anlamı değişmez), `boostVerifier` JSON.parse uyumlu. `safe()` yanıltıcı 'escape' JSDoc'u düzeltildi.

⚠️ Kullanıcı-önerisi `.replace(/</g,'<')` **literal hâliyle no-op** (JS'te `'<'` = `<`); doğrusu çift ters-bölü `'\\u003c'`. Savunma-derinliği için `>` + `&` de kaçırıldı (Next.js/OWASP seti).

**TDD:** önce kırmızı `test/unit/boost-jsonld-xss.test.js` (companyName + reviewBody breakout) → fix → yeşil. **789→791 test yeşil**, `node --check` OK. `generateLlmTxt` `text/markdown` sunulur → script-vektörü değil (kapsam dışı). Commit + push (CI auto-deploy). brain: [[feat-security]] güncellendi.

### Bulgu #2 (yüksek) — yenileme ödemesi takılınca plan grace olmadan FREE'ye düşüyordu

`paymentService.processIyzicoSubscriptionWebhook` (s.198/233): `success = order.success && status==='ACTIVE'`, `plan: success ? pkg.plan : 'FREE'`. Bir `subscription.order.failure`'da Iyzico'dan çekilen `detail.subscriptionStatus` hâlâ **ACTIVE** (otomatik retry/dunning) olsa bile plan KOŞULSUZ FREE oluyordu. Kod tabanında grace/dunning YOK → ödemesi bir gün takılan PRO/AGENCY müşterisi tek webhook'la injector'ı kaybediyordu (`planAccess.js:68` FREE→403).

**Fix:** export'lu saf `resolveSubscriptionPlan(status, pkgPlan)` — `ACTIVE`→plan koru, terminal `CANCELED/UNPAID/EXPIRED`→FREE, `PENDING`/bilinmeyen→`null` (dokunma). Plan erişimi artık aboneliğin yaşam-döngüsüne bağlı, tek order event'ine değil. Payment yine FAILED (denetim izi); `billingController` sonucu yalnız HTTP yanıtına yansıtır (e-posta/yan-etki yok → grace'te yanlış 'iptal' gitmez). Terminal `UNPAID→FREE` mevcut testi korunur. **TDD** önce-kırmızı (`'FREE'!=='PRO'`) → fix → **791→793 test yeşil**. Commit + push. brain: [[svc-billing-usage]] güncellendi. KALAN (ops, kapsam dışı): müşteriye dunning e-postası.

### Bulgu #3-6 (orta/önleyici) — kod incelemesi turu, tek commit

- **#3 Hesap-bazlı brute-force kilidi yoktu** (`rateLimiters.js` authLimiter yalnız IP + fail-open). `authController.login()` artık parola-öncesi `countRecentAuthFailures` (`audit/auditLog.js` — mevcut `login_failed`/`login_2fa_failed` audit'i kaynak, ekstra tablo yok): aynı e-posta (≥5) veya IP (≥20) için 15dk'da başarısızlık → 429 `TOO_MANY_ATTEMPTS` + `login_locked` audit. Eşikler env-ayarlı (`AUTH_LOCK_*`). Fail-open. Test `auth-lockout` (4).
- **#4 API graceful shutdown bağlantı kapatmıyordu + timeout yoktu** (`server.js`). `server.close(()=>exit)` asılı istekte hiç çıkmaz → SIGKILL. Artık `shutdown()`: `server.close` + `Promise.allSettled([connection.quit(),cacheConnection.quit(),prisma.$disconnect()])` + 10sn hard-timeout. `app.listen` `NODE_ENV!=='test'` gate'li (route-smoke import edebilsin).
- **#5 DLQ sınırsız büyürdü** (`queue/index.js` dlqQueue `removeOnComplete/Fail:false`, tüketici yok). `runRetention`'a enjekte `dlqQueue`+`dlqDays`(30)+`dlqAlert` (eski park-işi `clean` + birikim>100 uyar); `agentHeartbeat` **dinamik import**'la geçer (retention DB-testine Redis sokmaz). Test `retention-dlq` (4).
- **#6 Hiçbir test gerçek route katmanını koşmuyordu** (mockReq/mockRes → guard zinciri yüklenmez). `test/route-smoke.js` gerçek app'i efemeral portta dinletir → matris: token yok→401, kimlikli+var-olmayan→404, **çapraz-workspace→403** (`requireTenantAccess` IDOR; signToken'lı ws-A CLIENT, ws-B tenant fixture), `/api/health`→200; `after()` Redis disconnect (hang yok). fakePrisma'ya `auditLog` eklendi (kilit testi seedi).

**793→803 test yeşil** (TDD #3/#5/#6 önce-kırmızı), node --check OK. brain: [[feat-security]] güncellendi. Tek commit + push.

### Kod incelemesi turu 2 — 7 düzeltme + 1 bayat-teyit (2026-06-21)

- **#1** `GSC_TOKEN_ENC_KEY` `minLength 16→32` + `requiredInProduction` (`env.js`). sha256-KDF KORUNDU (değiştirmek mevcut şifreli sırları bozardı). ⚠️ Canlı anahtar SSH ile ≥32 doğrulandı (len 64+48 — prod `.env`'de İKİ kez tanımlı, hijyen sorunu) → deploy güvenli.
- **#2** `insightsController` `req.user?.id`→`req.user?.sub` — JWT'de id `sub`'ta; `approvedById` eskiden hep null'dı.
- **#3** `normalizeConversionValue` üst-clamp `≤9.999.999,99` (ROI şişmesi + DECIMAL taşması).
- **#4** `adminController.updateWorkspaceBranding` → `admin_brand_change` audit (kardeş tutarlılığı).
- **#5** `gscDisconnect` → Google'da `oauth.revokeToken` (best-effort/idempotent); eskiden DB satırı silinip token Google'da canlı kalıyordu.
- **#6** render `getBrowser` self-heal (reddedilmiş `browserPromise` sıfırlanır); eskiden kalıcı 502. ⚠️ render manuel build.
- **#7** `isTransientError`: `insufficient_quota` non-retryable (OpenAI 429 ama kalıcı; ~1.2s+2 boş istek israfı kesildi).
- **#8 BAYAT:** CSP zaten faz-4'te (06-18) `script-src 'self'` → değişiklik yok.

Test `codereview-batch` (#3/#5/#7 saf). **805→809 test yeşil**, node --check OK. brain: [[feat-security]], [[svc-gsc]], [[svc-infra]].

**Alt-maddeler:** ✅ **9b** `mentionSentiment` tüm mention'ları tarar (eski: ilk indexOf penceresi). ✅ **9c** alert cooldown çok-worker dedup (`acquireAlertSlot` Redis SET NX PX + dinamik import + NODE_ENV-gate → test hang yok; Map fallback). ⏸️ **9a** (insights aksiyon-etki motor-seti norm) — yeri pinpoint edilemedi + kullanıcı-onaylı NON-gate (disclaimer'lı) → ERTELENDİ; gerekirse kullanıcı tam fonksiyonu göstersin. ⏸️ **9d** (comparison/onboarding processor + limiter testleri) — limiter'lar Redis-store'lu → Redis-backed test harness + ağır mock ister → odaklı ayrı iş. **809 test yeşil.**

## 13) 2026-06-21 — v2 panel PROTOTİP turu (görsel brief) + prototip CSP istisnası

Kullanıcı v2.0 görsel yeniden-tasarım brief'i verdi (panel-öncelik; A1 token + A2 sidebar shell + A3 Genel Bakış … A10 Faturalandırma; TAM MONOKROM, yeşil yalnız delta + tek vurgulu bar; profil **sağ-üst köşe**). Prototip-önce iş akışı → `public/prototype-v2-panel-{overview,billing,sites}.html` + `prototype-free-tools.html` (lead-magnet hub). Brief'in 22 referansı hash-isimli → brief spec'inden kuruldu (görseller açılmadı). **CANLI panel (`app.html`/`app.js`) DEĞİŞMEDİ** — ayrı scratch; onay sonrası port edilecek.

**Prototip CSP istisnası (gerçek prod değişikliği):** prototipler inline `<script>`/`onclick` → sıkı `script-src 'self'` canlıda bloklar → `securityHeaders` yola-duyarlı: `/prototype-*.html` gevşek (`'unsafe-inline'`), gerçek app sıkı. 2 test. **Port + JS-harici-alma sonrası istisna SİL.** 809→811 test yeşil. Kullanıcı: "bunlar üzerinde çalışıp güncellemeler yapacağız" → prototipler canlıda iterasyon için.

**Lead-magnet/GTM stratejisi (önceki mesajlar):** 6 ücretsiz araç (Schema Doctor/llms.txt/AI Otorite-DA-PA reframe/ROI/CTR/quiz) prototiplendi. **⚠️ DÜRÜSTLÜK:** sahte sertifika rozeti (Google Partner/Meta certified) REDDEDİLDİ (marka+hukuk); dürüst güven sinyalleri önerildi. Preferred Sources = gerçek özellik (scope verildi). 24s insan-SLA = GTM. Detay konuşmada.

## 14) 2026-06-28 — PANEL SIFIRDAN birebir prototip kopya + TÜM auth re-skin + overview veri-bağı + KİLİT backend-boşluk bulgusu

**Karar/bağlam:** Section 13'teki v2 panel prototip turu GERİ ALINDI (DESIGN RESET). Kullanıcı `public/prototype-panel-topnav.html`'i (yeşil topnav, 2493 satır, BANKOT-ilhamlı) **CANLI panele birebir** almak istedi. Önce incremental/scoped re-skin denendi (`.okami-pf`/`.th-dark`/donut/grafik) → kullanıcı defalarca **"benzemiyor"** dedi → **reddedildi + geri alındı** (`git checkout 01c9543 -- public/app.js public/app.html` → commit `47a5345`; login/register/onboarding `.okami-auth` KORUNDU). **DERS:** prototip→canlı işinde approximation/scoped re-skin YETMİYOR — kullanıcı **BİREBİR kopya** bekliyor.

**Panel reset → placeholder:** `route()` içinde tüm giriş-yapılmış panel yolları (`/dashboard /tenant /profil /admin /billing /queries`) tek satırla `renderPanelPlaceholder()`'a ("Panel yeniden tasarlanıyor" + çıkış). Eski render fn'leri (renderDashboard/renderTenant/renderAdmin/renderBilling/renderQueryManager/renderProfile) kodda DURUYOR, route'ta bypass. (commit `2e9a3cc`) `frontend-invariants` SPA-dispatch testi yeni dispatch'e güncellendi.

**BİREBİR KOPYA YÖNTEMİ (recipe — tekrarlanabilir):**
1. **CSS:** prototip `<style>` (10-724) → Node script'le her selector `.okp` altında scope (`:root`→`.okp`; `html[data-theme=dark]`→`html[data-theme=dark] .okp`; `body/*`→`.okp`) → app.html'e enjekte. **715 satır, keyframe çakışması YOK** (prototip: pop/fade/rise/shimmer/utDrain vs live: dashboard-*/onb*/spin). Auth (`.okami-auth`) + eski panel CSS ile çakışmaz.
2. **HTML:** prototip ekran HTML'i **verbatim** → render fn'e string (backtick/`${` kaçış, div dengesi say). `chrome(false)` + `.okp` wrapper + `view().innerHTML`. `chrome(false)` artık eski `.app-footer`'ı da gizler.
3. **Veri:** ekranın **kendi prototip ID'leriyle** post-render DOM populate. **SAHTE YOK → veri yoksa gizle veya `—`** (kullanıcının dürüstlük ilkesi).

**renderOverview (canlı):** prototip topnav+overview HTML'i (728-1101) verbatim + prototip footer (`sitefoot`, 2107-2128). `route(): / + /dashboard → renderOverview` (varsayılan); diğer panel yolları placeholder. `wireOverview`: profil dropdown (`#profileBtn`/`#pmenu`), logout (`#logoutLink`→gerçek `#logoutBtn`), `data-screen` switching (`ovSwitch`), segment toggle (`[data-seg]`).

**OVERVIEW VERİ-BAĞI** (`wireOverviewData`, chunk 1/2a/2b/3 — GERÇEK veri):
- greeting (ad: `/api/auth/me`), tenant domain/dropdown (`/api/dashboard/portfolio` → tenants)
- **donut:** `#gaugeArc` (stroke-dashoffset=326.7·(1−skor/100)) · `#tnScore` · `#gCur` · `#gPrev` · `#scoreDelta` ← skor/comparableDelta
- **alan grafiği:** `.areawrap svg path` [0]=area [1]=line ← `insights.timeline.weeks[].clientScore`; `#actBig`=son skor; statik marker'lar gizlenir
- **rakip açığı:** `#kpiGap` ← `clientScore − avgCompetitorScore`
- **lift:** `.case .cside .cn` (önce/sonra) ← pilot/proof (yoksa kart gizli)
- **Öncelikli Aksiyonlar:** `.act` listesi ← `coaching.actions` (taskPriorityMeta sıralı, Etki/Efor rozetli)
- **SoV:** `#sovBody` bar listesi + `#sovGap` ← `competitors` + `clientGap`
- **EKSİK → `—` / gizli:** prompt/atıf KPI (`#kpiPrompt`/`#kpiAtif`), atıf tablosu (`#citeBody`), motor performansı kartı (veri yok)

**TÜM EKRANLAR EKLENDİ** (commit `8a02616`, +1014 satır): prototip 1104-2103 (visibility/billing/portfolio/competitors/seo/content/setup/actions/profile/settings/rehber/soon) verbatim `#screens`'e (hepsi `display:none`); `ovSwitch` ile nav geçişi çalışır. **Yeni ekranlar şimdilik STATİK prototip verisi.**

**TÜM AUTH-YARDIMCI EKRANLAR re-skin** (commit `b4ae03b`): `authShell` → `.okami-auth` split-screen (kurt + `.fcard`) [eski "GEOSaaS" cyan/glass kart yerine]. Çevrilenler: forgot-password, reset-password (+success), resend-verification, email-sent, verify-email (4 durum), 2FA prompt → hepsi login/register stili (`.f-head`/`.frow`/`.input`/`.btn-ink`/`.flink`). Form id'leri+handler'lar korundu. (renderAcceptInvite 1574 + billing/admin .glass ayrı, dokunulmadı.)

**★★★ KİLİT BULGU — BACKEND VERİ BOŞLUĞU ★★★**
Yeni ekranların (visibility ~17 bölüm vb.) **~%80'inin verisi `/api/v1/insights/:id` yanıtında YOK.** Yanıt SADECE şunu döndürüyor (insightsController 560-584): `clientScore, weightedScore, trustSignalScore, avgCompetitorScore, clientGap, measurement, competitors[{name,url,score}], headline, recommendation, confidence, coaching, contentDrafts, freshnessAlerts, timeline`. **EKSİK:** per-engine **motor** · prompt×motor **ısı haritası** (`#heatgrid`) · **son atıflar** listesi · **kayıp sorgular** · **sinyaller** · **alıntı kaynakları** · **yanıt kalitesi** (pozisyon/sentiment) · alt-soru/persona **kapsama** · **içerik brief** · satın-alma **huni** · **AI trafiği**/crawler · prompt/atıf **sayısı**. → Ekranlar tasarım birebir ✅ ama veri yok → kullanıcının "çalışmayan şeyler" dediğinin çoğu **frontend bug DEĞİL, backend eksiği.**

**3 SEÇENEK (kullanıcı kararı BEKLİYOR — son mesaj):**
- **A) Dürüst-gizle (frontend):** veri-olan bölümleri bağla (timeline/rakip/koçluk), veri-olmayanı gizle → ekranlar 17→~4 bölüme iner = **seyrek + overview tekrarı**. Hızlı ama az değer; B gelince zaten değişir.
- **B) Backend metrikleri (asıl çözüm):** eksik metrikleri hesapla + insights'a ekle. **HAM VERİ DB'DE VAR** (motorlar çalışıyor: Gemini/OpenAI/Perplexity/Claude/xAI, her sorgu×motor×koşu kayıtlı). 🟢 Kolay-derivable: **per-engine motor · ısı haritası · son atıflar tablosu · kayıp sorgular** (mevcut citation koşularından aggregation). 🟡 Orta/zor: sinyaller · kapsama · içerik brief · huni · AI trafiği (yeni hesap; trustSignal/directoryPresence/contentDrafts/sendBeacon kısmen var). Metrik-metrik git (her metrik birden çok ekran doldurur). **İlk öneri = per-engine motor** (overview gizli kart + visibility).
- **C) "Örnek veri" etiketi:** zengin tasarımı göster + net "demo/örnek" rozeti (satış/demo için dürüst).

**Commit zinciri (bu oturum):** `47a5345` (panel re-skin GERİ AL) → `2e9a3cc` (placeholder) → `919b15f` (overview birebir) → `7263af3` (overview=varsayılan) → `11ffd3e` (footer) → `f4bfcf8` (chunk1 veri) → `cecc33b` (chunk2a grafik/gap/lift) → `1314860` (chunk2b aksiyon) → `f6a8a18` (chunk3 SoV) → `b4ae03b` (auth re-skin) → `8a02616` (tüm ekranlar+switching). **809 test yeşil**, node --check OK, hepsi canlıda.

**Deploy notu:** yavaş çünkü (1) her deploy `docker compose up -d --build api worker` = container sıfırdan build (~1-3dk) + health-check (~90s) + pre-deploy DB dump; (2) sık push → `concurrency: cancel-in-progress:false` → deploy'lar SIRALI kuyruk. → **toplu push** öner (daha az kuyruk). Pipeline: `.github/workflows/ci.yml` (verify→deploy, self-hosted VPS runner) + `scripts/ops/deploy-local.sh`.

**Hafıza:** [[geo-saas-panel-placeholder-reset]] (tarif + prototip ID haritası + roadmap — GÜNCEL). "Panel monokrom" notu SİLİNDİ (panel artık yeşil prototip; eski not yanlıştı — panelin --accent'i zaten yeşildi). [[frontend-design-workflow]] (birebir-kopya dersi eklendi).

**SIRADAKİ:** kullanıcı A/B/C kararı + (B ise) ilk metrik = per-engine motor. Ya da taze/odaklı oturumda B'yi metrik-metrik kur (recipe + ID haritası + bu liste hafızada hazır).

---

## 15) 2026-06-28 (devam) — B SEÇİLDİ → B-1: per-engine motor (insights.engines) CANLI

§14'teki A/B/C kararı: **kullanıcı B'yi seçti** (backend metrikleri — asıl çözüm). İlk metrik **per-engine motor** tamam (commit `82ac63f`, push'lu, CI auto-deploy `28329012607`).

**Değerlendirmede çıkan KRİTİK düzeltme (B sanılandan ucuz):** eksik metriklerin agregatörleri **zaten var + test'li** (`engineScores`/`summarizeAnswerQuality`/`summarizeFactuality`/`offSiteSources`); ayrıca AI trafiği/SERP/entity/dizin-varlığı/rakip-SEO metrikleri **zaten ayrı uçlarda** yayınlanıyor + eski `renderTenant` bunları tüketiyordu — yeni birebir ekranlar yalnız tek uca (`/api/v1/insights/:id`) bağlı. Yani B çoğunlukla "var olan agregatörü çağır + yanıta ekle" + "ekranı var olan uca bağla", sıfırdan hesap DEĞİL. (Doğrulandı: 808/809 test yeşildi; insights yanıtı gerçekten dardı; agregatörler controller'da DİĞER uçlar için import'lu ama getInsights'a girmemişti.)

**B-1 yapılan:**
- `services/citation/engineCoverage.js`: **`engineBreakdown(metric)`** — per-engine dizi `[{id,label,score,runs}]`, `engineScores` dürüst filtresiyle (yalnız koşan motor; hatalı/0-koşu dışlanır), skor azalan, veri yoksa `[]`. Saf → `test/unit/engine-breakdown.test.js` (4 test).
- `controllers/insightsController.js`: `getInsights` yanıtına **`engines: engineBreakdown(latestMetric)`**.
- `public/app.js`: overview "Motor Performansı" statik SVG → **gerçek bar listesi** (`#ovEngBars`, SoV stili reuse); visibility "Motor Performansı" eng-grid → **gerçek eng-card** (`#visEngGrid`); eski "motor kartını gizle" satırı → **`bindEngineMotors`** (veri yoksa kartı dürüstçe gizler). Sahte delta/sparkline/"30 günlük değişim" KALDIRILDI. Rozet rengi/harfi `engineBrand` substring-dayanıklı (id değişse de çalışır).

**809 → 813 test yeşil**, node --check OK.

**B ROADMAP (kalan metrikler — metrik-metrik; her biri birden çok ekran doldurur):**
- 🟢 **son atıflar tablosu** (`#citeBody`) + **kayıp/kaybedilen sorgular** ← `latestMetric.selfMentions.runs[]` (query×engine×cited/visible/sources). Doğrudan aggregation.
- 🟢 **prompt/atıf KPI** (`#kpiPrompt`/`#kpiAtif`, şu an `—`) ← runs say.
- 🟡 **prompt × motor ısı haritası** (`#heatgrid`) ← runs matrisi (query×engine visible).
- 🟡 **yanıt kalitesi** (pozisyon/sentiment) ← `summarizeAnswerQuality(runs)` (HAZIR, uca bağla).
- 🟡 **alıntı kaynakları** ← `offSiteSources`/`buildSourceGapAnalysis` (HAZIR).
- 🟡 **AI trafiği/crawler** ← `getAiTrafficSummary`/`getAiCrawlSummary` (HAZIR, `/insights/:id/ai-traffic` ucu var) → visibility "Trafik" alt-sekmesi.
- 🟡 **sinyaller** (sektör/şehir/Google puanı/sentiment) ← tenant profili + `selfMentions`.
- 🔴 **per-engine trend/sparkline** + 30g delta ← geçmiş metriklerin `byEngine` zaman serisi (B-1 üstüne; eng-card'a delta+spark geri gelir).
- 🔴 **huni** (satın-alma) ← `Tenant.queryFunnelMap` + runs · **içerik brief/persona/kapsama** ← contentDrafts + yeni hesap.

**SIRADAKİ:** B-2 = son atıflar tablosu + kayıp sorgular + prompt/atıf KPI (hepsi `selfMentions.runs`'tan, tek uç genişletme), sonra ısı haritası. Recipe + ID haritası: [[geo-saas-panel-placeholder-reset]].

**⚠️ STRATEJİK (unutma):** §7 — ticari self-pilot verdict'i (boost `cmqb89c90`) ~21 Haz'da gelecekti, **bugün 28 Haz = gecikmiş, veri hazır olmalı.** Panel cilasından bağımsız, read-only ~5dk VPS sorgusu; merkezi hipotezi (GEO ölçülebilir uplift) kanıtlar. Değerlendirmede kullanıcıya hatırlatıldı; kullanıcı B'ye odaklanmayı seçti ama verdict hâlâ asıl darboğaz — fırsat bulunca çalıştır (§10-sıra-1).

---

## 16) 2026-06-28 (devam) — "frontend'i bitir" → B-2: AI Görünürlük ekranı 6/6 TAM

Kullanıcı: **"sadece frontend'i bitirmemiz lazım."** → Yorum: ekranlar zaten birebir tasarım; "bitmemiş" = çoğu STATİK veri. Bitirmek = her ekranı **gerçek veriye bağla** (sahte yok; veri yoksa boş-durum) = B yol haritasını sonuna kadar yürüt.

**★ BÜYÜK DÜZELTME — boşluk sanılandan ÇOK küçük:** `getInsights` yanıtındaki **`coaching` objesi ZATEN** şunları döndürüyor (`services/insights/coaching.js:494` return): `diagnosis.reasons · actions · failingQueries · winningQueries · sourceGap · offSiteStrategy · answerQuality · factuality · fanOut · contentBrief · personaCoverage · funnel · roiPriority`. Yani görünürlük ekranının ~tamamı **zaten fetch'liydi** (`ins.coaching`), yeni birebir ekranlar sadece OKUMUYORDU. §14 KİLİT BULGU abartılıydı — eksik olan çoğunlukla frontend binding, backend değil.

**B-2 (canlı, `cd06465`+`aeeea7a`): AI Görünürlük ekranı 6/6 alt-sekme gerçek veri** (`bindVisibility` → `wireOverviewData`'dan çağrılır):
- motorlar ← `ins.engines` (B-1) · kaybedilen ← `coaching.failingQueries`+`diagnosis.reasons` · görevler ← `coaching.actions` (`actionItemHtml`) · kalite ← `answerQuality`+`factuality`+`fanOut`+`personaCoverage`+`contentBrief` · huni ← `coaching.funnel.stages` · kaynaklar ← `coaching.sourceGap`+`offSiteStrategy` · trafik ← `/ai-traffic`(byEngine)+`/ai-crawlers`(byBot) fetch.
- Container id'leri: `#visLost/#visTasks/#visQuality/#visFunnel/#visSources/#visTraffic`. Helper'lar: `bindVisibility/emptyVis/actionItemHtml/covRow/engineBrand/engCardHtml`. **Sahte veri YOK → veri yoksa `emptyVis`.** 813 test yeşil.

**KALAN EKRANLAR (frontend binding — recipe aynı: container'a id → `ins.X`/mevcut uçtan bind → `emptyVis`):**
- ✅ **actions / competitors / portfolio CANLI (B-3, `b3ac8d7`):** `bindActions` (coaching.actions + actionSummary + completedActions; sahte +6/+14 puan kaldırıldı → gözlem deltası) · `bindCompetitors` (ins.competitors comp-card+SoV + clientGap + failingQueries "seni geçtiği promptlar") · `bindPortfolio` (tenants: KPI+tablo; doğrulanmış-lift portfolio ucunda yok → `—`). Container id: `#actOpen/#actDone/#aprogLbl/#aprogBar/#aprogEarned` · `#compCards/#compSov/#compGap/#compBeat/#compHdr` · `#pfSum/#pfRows`.
- ✅ **seo CANLI (B-4, `2328c80`):** `bindSeo` (async fire-and-forget, 5 uç paralel) — teknik bento ← `/technical-crawl` + SERP ← `/serp-rank` · otorite: `/entity-audit`+`/robots-audit`+`/directory-presence`. id: `#seoBento/#seoSerp/#seoTechMeta/#seoTechScore/#seoOtorite`.
- ✅ **content CANLI (B-5, `c13f1db`):** `bindContent` — fırsatlar ← `coaching.failingQueries` · taslaklar ← `ins.contentDrafts` · boost ← `/api/tenants/:id/boost-runs`. id: `#contentOpps/#contentDrafts/#contentBoost`.
- ✅ **setup CANLI (B-6, `57e3fec`):** `bindSetup`/`loadSetupKeys` — AYNI edge-key uçları (GET/POST/DELETE `/api/v1/edge/tenants/:id/keys`) yeni tasarıma; bağlantı bilgileri (API+Tenant ID) + injector durum gerçek; sahte "Canlı Doğrulama" zaman damgaları → dürüst not. (markup'a dokunmadan JS-enjekte `#setupConnCard/#setupKeys`.)
- ✅ **profile/settings/billing CANLI (B-7 `eae7bc1` + B-8 `f6c16e1`) — "B" işlevsel rebuild:** `bindAccount`/`bind2fa`/`bindBilling`, AYNI uçlar (change-password · `/auth/2fa/*` setup→QR→enable · DELETE `/auth/me` · logout-all · invite · `/billing/checkout` Iyzico). **★ HONEST BULGU: prototip backend'i OLMAYAN formlar tasarlamış** (ad/bio/e-posta düzenleme · bildirim tercihleri · white-label · yıllık plan · sahte kart) → hepsi dürüstçe gizlendi/not düşüldü (kaydetmiyormuş gibi yapmadım). **route() DEĞİŞMEDİ** — dropdown `data-screen` ile açıyor (URL deep-link `/profil` hâlâ placeholder; minör follow-up).
- **rehber** = statik yardım içeriği (zaten OK) · **soon** = placeholder.

**DURUM: ✅ PANEL 11/11 EKRAN TAMAM — hepsi gerçek veri/işlevsel** (overview · görünürlük 6/6 · aksiyonlar · rakipler · portföy · seo · içerik · kurulum · profil · ayarlar · faturalandırma). Sahte veri YOK → veri yoksa boş-durum/`—`/dürüst not. **813 test yeşil**, her batch commit+push+deploy. **Backend bütünlüğü korundu** (Iyzico/2FA/edge-key aynı uçlar). 
**KALAN minör follow-up'lar (frontend tamam, opsiyonel):** ✅ (1) deep-link ÇÖZÜLDÜ (`16f65c8`): `route()` panel URL'lerini `pendingPanelScreen`→`ovSwitch` ile yeni ekranlara açar; placeholder yalnız `/admin`'de. (2) Backend-eksik account formları (ad/e-posta/bildirim/white-label update uçları) — istenirse backend eklenir. (3) admin ekranı yeni tasarımda yok (legacy `renderAdmin` duruyor; `/admin`→placeholder). ✅ (4) overview "Yapısal Sinyal" kartı bağlandı (`7110726`, gerçek injector+boost verdict) → **overview %100 dürüst**. Geriye yalnız rehber (statik yardım içeriği — zaten OK) kaldı.

**İNCELEME TURU (2026-06-29, `3955132`+`3f4032c`) — kullanıcı dropdown ekran görüntüsü + "bazı kısımlar çalışmıyor":** birim-test yeşil olsa da prototipten kalan SABİT-KODLU sahte veri + ölü-link kaldığı bulundu (ders: kabuk testi yetmez, her ekranı tek tek doğrula). Düzeltilenler: (a) tenant dropdown — ham schema.org tipi → TR sektör (`sectorLabelTR`) + **tenant satırı tıklanabilir** (`selectedTenantId`→switch) ; (b) **★ data-screen listener'ları event DELEGATION'a** (bind-sonrası oluşan linkler ölüydü — portföy/seeall/Tümü) ; (c) Görünürlük→Motorlar: timeline/SoV/Sinyaller gerçek veri, ısı haritası gizli ; (d) topbar profil çipi+avatar ← /auth/me ; (e) profil kullanıcı-adı/ekip-üyeleri/white-label/142-kota = backend-yok → dürüst nötr. **DERS: prototip backend'i olmayan birçok form + statik sahte veri içeriyordu; "tamam" demeden GÖRSEL/tıklama doğrulaması şart** (lokalde auth-yok → kullanıcı testi kritik).

**İNCELEME TURU 2 (2026-06-29) — "Tümü →" + ölü aksiyon butonları:** (1) **★ KÖK NEDEN bug** (`20fa2f3`): `#tenantDD` dropdown'u `#tenantBtn` İÇİNDE; tenantBtn'in `stopPropagation`'lı toggle handler'ı dropdown-içi tüm tıklamaları yutuyordu → "Tümü →" (data-screen) delegation'a ulaşmıyordu. FIX: tenantBtn handler dropdown-içi tıklamayı es geçer. + "Yeni tenant ekle"/empty-state/portföy-"Yeni tenant" → `renderAddTenant()` (signup'sız onboarding). (2) **ölü aksiyon butonları bağlandı** (`01f3afc`+`b0668ad`, `wirePanelActions` metin-eşleşmeli): Dışa Aktar→`/export`(CSV indir) · Search Console bağla→`/gsc/:id/connect` · Grounded/Toplu/İçerik üret→`/content-drafts/generate` · SEO Yeniden tara→`/technical-crawl/run` · Rakip ekle→dürüst toast (tekil-ekle ucu yok). ✅ **AI-tarama tetik ÇÖZÜLDÜ** (`4803300`): overview hero'daki mevcut "Yeni Tarama" butonu → `runScan` (`POST /api/tenants/:id/scan` + `/dashboard/portfolio` `lastScanAt` poll → oto-yenile). **⚠️ ENDPOINT DERSİ: `tenantsRouter` `/api/tenants`'a mount'lu (`/api/v1/tenants` DEĞİL)** — insights/billing/gsc/edge = `/api/v1/*`, tenants+auth+dashboard = `/api/*`. boost "Şimdi doğrula"/"Kanıt raporu" = bindContent/bindSetup'ta zaten değişti/nötr.

**İNCELEME TURU 3 (2026-06-29) — alt-sekme geçişi + KPI sayaçları:** (1) **★ `data-sub` sub-nav HANDLER'I HİÇ YOKTU** (`0dfbeb7`): visibility/seo/content/settings alt-sekmeleri (Kaybedilenler/Görevler/Kaynaklar/Kalite/Huni/Trafik · Otorite&Erişim · Taslaklar/Boost · güvenlik/bildirim/ekip) tıklanmıyordu — VERİYİ bağladım ama GEÇİŞ wire edilmemişti (yalnız varsayılan sub görünüyordu). FIX: delegation'a `data-sub` (`.vis-layout`-scoped: `subnav-item.active` + `.vis-sub[hidden]` toggle; CSS `.vis-sub[hidden]{display:none}` mevcut) + `.chan-card` seçimi. (2) **overview KPI** (`d9d5153`): TARANAN PROMPT/AYLIK ATIF "—"di → `coaching.js`'e `queryCount`+`citedQueryCount` (queryStats'tan) → `#kpiPrompt`/`#kpiAtif` bağlandı. **DERS (tekrar): VERİ-bağı ≠ ETKİLEŞİM-bağı — her interaktif öğeyi (sekme/buton/dropdown) ayrıca tıkla-doğrula.** KALAN: setup per-kanal kurulum-kodu (WP/CF/Edge) switch'i + KPI trend rozetleri (^/v statik).

**ASIL DARBOĞAZ hâlâ §7 ticari pilot (verdict gecikti).** [[geo-saas-panel-placeholder-reset]]

---

## 17) 2026-06-29 — PANEL İŞLEVSEL TAM (veri-bağı + TÜM etkileşimler + 2 yeni uç) — KAPSAMLI

> Bu bölüm B-1…B-8 + tüm "incele" turlarının özeti. Panel artık **11/11 ekran gerçek veri + tüm tıklamalar çalışır.** `public/app.js` ~590KB (~8200 satır). Hepsi commit+push+deploy.

### 17.1 PANEL MİMARİSİ (cold-start için kritik)
- **`renderOverview()`** (app.js): `view().innerHTML = '<div class="okp">…topbar…<div id="screens">…11 section.screen…</div>…</div>'`. Prototip `prototype-panel-topnav.html` birebir. Tüm ekranlar tek-sayfa `#screens` içinde (`display:none`, switch'le gösterilir). Sonra `wireOverview()` + `wireOverviewData()`.
- **`wireOverview()`**: TEK-SEFERLİK olay bağları — profil/bell/tenant dropdown toggle'ları + **event DELEGATION** (`#view`'a, `_v.dataset.ovDelegated` guard'lı) + `[data-seg]` toggle. ovSwitch closure burada.
- **`wireOverviewData()`** (async, ana veri-orkestratör): `/dashboard/portfolio` (tenants) + `/auth/me` çeker → `primary` tenant seç (`selectedTenantId` override) → `/api/v1/insights/:tid` (+pilot, +ai-traffic, +ai-crawlers) → sonra TÜM bind* fonksiyonlarını çağırır. Tenant-switch'te yeniden çalışır (`.onclick`/dataset.wired guard'larıyla listener birikmez).
- **bind* fonksiyonları** (her biri bir ekranı gerçek veriyle doldurur; veri yoksa `emptyVis`/`—`/gizle): `bindEngineMotors`(motor kartları) · `bindVisibility`(görünürlük 6 alt-sekme: motorlar/kaybedilen/görevler/kalite/huni/kaynaklar/trafik) · `bindActions` · `bindCompetitors` · `bindPortfolio` · `bindSeo`(async, 5 uç) · `bindContent` · `bindSetup`/`loadSetupKeys`(edge-key) · `bindAccount`/`bind2fa`(profil+ayarlar) · `bindBilling` · `wirePanelActions`(buton wiring) · `loadKpis`(KPI+sparkline+çizelge) · `setVisPeriod`(trafik penceresi) · `loadNotifications`(zil) · `renderAddTenant`(yeni tenant onboarding).
- **Helper'lar:** `sectorLabelTR`(schema.org→TR sektör) · `buildChartPaths`(SVG path) · `engineBrand`(motor rozet renk/harf) · `engCardHtml`/`engBarHtml` · `emptyVis` · `actionItemHtml` · `covRow`. Modül-değişken: `pendingPanelScreen`(deep-link) · `selectedTenantId` · `_lastIns`/`_lastTid`(dönem-toggle).

### 17.2 YENİ BACKEND (bu oturum eklendi)
- **`engineBreakdown(metric)`** `services/citation/engineCoverage.js` → `insights.engines[]` (per-engine; `engineScores` dürüst filtresi). Test: `test/unit/engine-breakdown.test.js`.
- **`coaching.js`:** `queryCount`+`citedQueryCount` return'e eklendi (KPI için, queryStats'tan).
- **★ YENİ UÇ: `GET /api/v1/insights/:id/kpis?days=N`** (`getKpis`, insightsController + routes/insights.js) — tarama GEÇMİŞİNİ pencerede toplar: `{queryCount, citedQueryCount, gap, scans, series[]}`. series = kronolojik per-tarama (sparkline için). Aylık ≈ Haftalık × ay-içi-tarama.
- **★ YENİ UÇ: `GET /api/dashboard/notifications`** (`getNotifications`, dashboardController + routes/dashboard.js) — workspace tenant'larının çözülmemiş `AnomalyLog` uyarıları (kapsam getPortfolio ile aynı: ADMIN tümü/CLIENT workspace). `{notifications[], unread}`. **+ `POST .../read`** (`markNotificationsRead`, 2026-06-29) — aynı kapsamda `anomalyLog.updateMany(resolved:false→true)` = "tümünü okundu"; migration YOK (resolved alanı vardı).
- **CONTEXT.md'ye bu 2 uç + engineBreakdown işlenecek** (henüz değil — TODO).

### 17.3 EKRAN → VERİ-KAYNAK HARİTASI
- overview: engines·coaching·timeline·competitors·clientGap + **KPI'lar `/kpis?days`** (Haftalık7/Aylık30; sparkline+delta=series) + Yapısal Sinyal(`primary.deployNeeded`+boost-runs) + zil(`/dashboard/notifications`).
- görünürlük: `ins.coaching.*` (failingQueries/sourceGap/answerQuality/funnel/contentBrief/persona/factuality/offSiteStrategy) + trafik `/ai-traffic`+`/ai-crawlers`(`?days` ile dönem). **★ coaching ZATEN bunu döndürüyordu — §14 "backend %80 eksik" ABARTILIYDI.**
- aksiyonlar←coaching.actions · rakipler←ins.competitors+failingQueries · portföy←/dashboard/portfolio · seo←/technical-crawl+/serp-rank+/entity-audit+/robots-audit+/directory-presence · içerik←coaching.failingQueries+ins.contentDrafts+/tenants/:id/boost-runs · kurulum←/api/v1/edge/tenants/:id/keys · profil/ayarlar←/auth/me+change-password+/2fa/*+DELETE me+logout-all+invite · faturalandırma←/billing/status+/billing/checkout(Iyzico).

### 17.4 ★★★ BUG PATTERN'LERİ + DERSLER (en değerli — tekrar etme)
1. **VERİ-bağı ≠ ETKİLEŞİM-bağı.** Ekran verisini bağlamak yetmez; sekme-geçişi/buton/dropdown'u AYRICA wire et. Kabuk testi (813 yeşil) bunları YAKALAMAZ → her interaktif öğeyi tıkla-doğrula (lokalde auth yok → **kullanıcı testi kritik**).
2. **★ Dropdown-buton-içinde + stopPropagation = delegation'ı yutar.** `#tenantDD`/`#pmenu` sırasıyla `#tenantBtn`/`#profileBtn` İÇİNDE; butonun `e.stopPropagation()`'lı toggle handler'ı içerideki linkleri yutuyordu → `data-screen` delegation'a ulaşmıyordu. FIX deseni: `if(e.target.closest('#DROPDOWN')) return;` (toggle'ı sadece buton-gövdesi için yap). **Bu, delegation'a geçince oluşan REGRESYON'du** (önce her elemanın kendi listener'ı vardı). bell dropdown'u kardeş eleman → etkilenmedi.
3. **data-screen delegation `.screen` section'larını DIŞLAMALI.** `closest('[data-screen]')` ekran-içi her tıklamada `.screen` container'ını (data-screen'i var) yakalar → her tıklama ovSwitch+preventDefault. FIX: `if(el.classList.contains('screen')) return;`.
4. **`data-sub` sub-nav switch'i HİÇ wire edilmemişti** — delegation'a eklendi (`.vis-layout`-scoped: `subnav-item.active` + `.vis-sub[hidden]` toggle; CSS `.vis-sub[hidden]{display:none}` zaten var).
5. **★ ENDPOINT MOUNT prefiksleri:** `tenantsRouter` `/api/tenants`'a · auth `/api/auth` · dashboard `/api/dashboard` — AMA insights/billing/gsc/edge `/api/v1/*`. Yanlış prefix=sessiz 404 (`/api/v1/tenants/:id/scan` yazdım→404'tü, `/api/tenants/:id/scan`'a düzeltildi). `server.js:139-148` doğru kaynak.
6. **Prototip backend'siz formlar + statik sahte veri içeriyordu:** ad/kullanıcı-adı/e-posta/bio/bildirim/white-label/yıllık-plan/sahte-kart/142-kota + topbar-çipi + motorlar timeline/SoV/Sinyaller/heatgrid + KPI sparkline/delta = hepsi sahte/statikti → gerçek veriye bağlandı VEYA dürüstçe gizlendi/not. Backend-yok olanlar "yakında" notu (kaydediyormuş gibi yapma).
7. **Citation verisi HAFTALIK tarama temelli** → günlük granülarite yok. Dönem-toggle "Günlük" citation için anlamsız → overview toggle'ından kaldırıldı (Haftalık/Aylık). Trafik `?days` destekler → görünürlük toggle'ı Günlük'ü korur. KPI Aylık=ay-içi-tarama toplamı; az tarama→sparkline düz+delta gizli (sahte değil, geçmiş yok).
8. **DEPLOY KUYRUĞU:** `concurrency: cancel-in-progress:false` → deploylar SIRALI, her biri ~4-5dk. Hızlı push'lar birikir → kullanıcı deploy bitmeden test eder ("deploy olmadı"). **DERS: push sonrası `gh run watch <id> --exit-status` ile canlıyı DOĞRULA, sonra kullanıcıya "test et" de.** Canlı teyit: `curl -sI https://api.ogrehub.com/app.js | grep content-length` == `wc -c public/app.js` (byte-birebir). app.js cache=`max-age=0` (revalidate; cache sorun değil, ama ⌘⇧R gerek).

### 17.5 KALAN MİNÖR (panel işlevsel TAM; bunlar opsiyonel)
- ✅ **ÇÖZÜLDÜ (2026-06-29):** setup per-kanal kurulum-kodu switch'i. "Kurulum Kodu" kartı SABİT Cloudflare snippet'i gösteriyordu; chan-card seçimi yalnız görsel `.sel` yapıyordu. Fix: yeni `renderSetupCode(card,channel,tenant)` + `bindSetup` chan-card'lara `data-channel`(wordpress/cloudflare/manual sıra) + `onclick`→`installSnippet(channel,tenant,null)` ile kart günceller (başlık + kod + kopyala). Delegation (7392 `.sel` toggle) dokunulmadı; anahtar güvenli placeholder (gerçek anahtar ayrı "Bağlantı Bilgileri" kartında). 818 test yeşil. ⚠️ canlı tıklama-doğrulaması kullanıcıda (lokalde auth yok).
- ✅ **ÇÖZÜLDÜ (2026-06-29):** zil "Tümünü okundu işaretle". **`POST /api/dashboard/notifications/read`** (`markNotificationsRead`) — getNotifications ile AYNI kapsam (ADMIN tümü / CLIENT workspace) → `anomalyLog.updateMany({resolved:false}→{resolved:true})`. "Okundu"=uyarıyı kapat (AnomalyLog'da `resolved` alanı zaten vardı → migration YOK); sorun sürerse yeni tarama yeni kayıt üretir. Frontend `loadNotifications` `.dd-h span` onclick → POST → yenile (boşsa no-op). Çapraz-workspace izolasyon. Test `notifications-read.test.js` (4).
- 🔄 **admin ekranı port BAŞLADI (2026-06-29, aşamalı):** legacy `renderAdmin` (Tailwind-dark, route'ta bypass) → yeni panel dili (okp/card/vis-layout, settings deseni). **TUR-1+2 CANLI:** iskelet (hero+arama+4 subnav: Genel/Workspace&Kullanıcı/Operasyon/Güvenlik) + **Genel** (stats/veri-sağlığı/teknik-A/B ← `/api/admin/overview`) + **Workspace&Kullanıcı** (workspaces plan/white-label form · users sil · tenant tablosu · cross-WS duplicate uyarısı). `adminScreenHtml`+`adm{Stats,Health,Tech,Ws,Users,Tenants,Dup}Html`+`wireAdminActions`(plan PATCH/brand PATCH/user DELETE)+`bindAdmin`/`loadAdminOverview`. `route() /admin`→`deepMap('admin')` (placeholder kaldırıldı); `wireOverview` ADMIN ise `#screens`'e admin section + profil menüsüne "Yönetim" linki; subnav `data-sub` mevcut delegation. **TUR-3 CANLI:** Operasyon (DLQ replay/sil · job · ödeme · tarama · kullanım) + Güvenlik (audit) → `adm{Jobs,Payments,Scans,Usage,DlqRows,Audit}Html`+`loadAdminDlqNew/loadAdminAuditNew`+`admStatusBadge`. **4/4 SEKME TAMAM — admin port bitti.** ✅ **legacy SİLİNDİ (478 satır):** `renderAdmin`+eski `adminStat..adminDLQRows`/`loadAdminDLQ`/`loadAdminAudit`/`wireDLQButtons`. `dlqOriginLabel`+`DLQ_ORIGIN_LABEL` KORUNDU (yeni `admDlqRowsHtml` kullanıyor). `frontend-invariants` testi `renderAdmin`→`adminScreenHtml`. **★ ADMIN PORT TAM (4/4 sekme + temizlik), 830 test yeşil.** ⚠️ canlı tıklama-doğrulaması kullanıcıda.
- ✅ **TENANT (SİTE) SİLME (2026-06-29, kullanıcı isteği — duplicate kaldırma):** ekran görüntüsünde aynı site 2x (lagantyapi.com %34+%31) → silinebilsin. **★ YENİ UÇ: `DELETE /api/tenants/:id`** (`deleteTenant`, tenantController + routes/tenants.js; `writeLimiter` + `requireTenantAccess` workspace-scoped). Tenant + ilişkili veri (CitationMetric/BoostRun/... `onDelete:Cascade`) silinir; workspace etkilenmez (`SetNull`). `tenant_delete` audit (best-effort). Frontend: portföy "Tümü" listesi (`#pfRows` `bindPortfolio`) + admin cross-WS duplicate (`admDupHtml`/`wireAdminActions`) → her satırda **"Sil"** (confirm + DELETE + `location.reload`/`loadAdminOverview`). Test `tenant-delete.test.js` (3: sil/404/duplicate-izolasyon; **Redis `after`-cleanup** — tenantController→queue→Redis hang tuzağı). **832→833 test yeşil.** ⚠️ minör: `bindAdmin` her wireOverviewData'da `/admin/overview` çeker (ADMIN nadir → kabul; lazy-yükleme TUR-3'te).
- ✅ **KISMEN ÇÖZÜLDÜ (2026-06-29):** profil düzenleme — **`PATCH /api/auth/me {name,username,bio}`** (`updateMe`, authController + routes/auth) işlevsel. Yeni şema: `User.username String? @unique` + `User.bio String?` (migration `20260629150000_add_user_profile`, startup'ta uygulanır). username handle formatı (3-30, `[a-z0-9._-]`, lowercase) + benzersizlik (findFirst + P2002 guard → 409); name normalize (≤120), bio ≤160; boş→null. Frontend `bindAccount` profil formu (Ad/Soyad→name, kullanıcı adı→username, bio→bio + sayaç + İptal reset). `profile_update` audit. Test `auth-profile-update.test.js` (8). **KALAN backend-yok:** e-posta değişimi (re-verify zinciri gerekir), bildirim tercihleri (yeni şema), white-label.
- içerik daily granülarite (haftalık-tarama gereği).

### 17.6 COMMIT ZİNCİRİ (oturum): `82ac63f`(B-1)→visibility(`cd06465`/`aeeea7a`)→`b3ac8d7`(B-3)→`2328c80`(B-4 seo)→`c13f1db`(B-5 content)→`57e3fec`(B-6 setup)→`eae7bc1`(B-7 account)→`f6c16e1`(B-8 billing)→`16f65c8`(deep-link)→`7110726`(sinyal kartı)→incele:`3955132`/`3f4032c`/`20fa2f3`/`01f3afc`/`b0668ad`/`4803300`(scan)/`d9d5153`/`0dfbeb7`/`6690e66`→`9f4f557`(/kpis)→`fa2bc42`(sparkline series)→`c14ada1`(/notifications)→`6aa58af`(profil dropdown). **813 test yeşil sabit.**

### İNCELEME TURU 4 (2026-06-29, `57fcdd7`) — denetim ajanı: sahte veri + ölü buton temizliği
General-purpose ajan (grep-doğrulamalı, app.js 8330 satır) 28 bulgu çıkardı; 14 yüksek-güvenli düzeltildi. **CLASS A:** `.tn-name`×6→aktif domain · uydurma Northwind nudge kaldırıldı · `actDelta`→gerçek delta, `gTarget` %45 gizlendi · Kanıtlanmış-Lift özeti gerçek before/after · portföy "5 site"→gerçek sayı · footer "prototip değildir"→"© 2026 Okami" · **happy-path tuzağı: timeline yoksa sahte statik grafik gizlenir** · boş-workspace sahte bildirimler temizlenir. **CLASS B:** `hambBtn` mobil drawer bağlandı · `kbarOpen` ⌘K + "Tara" hızlı-tarama kartı kaldırıldı · footer Profil/Ayarlar→data-screen · Destek/Geri-bildirim→`mailto:info@ogreweb.com` · ölü `seeall`'lar JS-sweep ile kaldırıldı. **CLASS C:** overview grafik seg + footer data-state seg kaldırıldı. **DEFER (backend-yok, product kararı):** ayarlar bildirim toggle'ları · profil/white-label upload affordance'ları · ~20 footer pazarlama placeholder. 833 test yeşil. **DERS pekişti: kabuk testi sahte-statik + ölü-buton yakalamaz → kod-seviyesi denetim ajanı + ID-yazım çapraz-referansı.**

### DEFER backend'leri KURULDU (2026-06-30, `df7bd2d`) — kullanıcı "Backend'lerini kur" seçti
İnceleme-turu-4'te backend-yok diye ertelenen 3 öğe gerçek backend'le bağlandı (hepsi URL-tabanlı; tek-VPS upload/volume kırılganlığından kaçınıldı): **(1) Bildirim tercihleri** `User.notificationPrefs` JSON + `PATCH /api/auth/me` + **GERÇEK gate** (`sendPilotWeeklyEmail` weeklyReport=false alıcıyı atlar). **(2) Avatar** `User.avatarUrl` http(s) URL (`normalizeImageUrl`) → pavatar+topbar. **(3) White-label self-servis** `PATCH /api/auth/workspace/brand` (AGENCY gate 403). Kapak-foto cbtn gizlendi. Migration `add_user_avatar_notif_prefs`; `test/auth-prefs-brand.test.js` 10 test; **843 yeşil**. CONTEXT.md satır 68+118 güncellendi. Kalan DEFER: e-posta değişimi (re-verify) + footer pazarlama placeholder'ları.

### İNCELEME TURU 5 (2026-07-01, `2d2b5ea`) — 2. frontend denetim ajanı: regresyon + kalan sahte-veri
6 bulgu (0 HIGH/4 MED/2 LOW), hepsi düzeltildi. **En kritik: SoV sahte veri** — insights API fail→`ins=null` olunca overview "Pazar Payı" kartı sahte rakip ("Northwind %44 ▲önde") gösteriyordu → kart gizlenir. **2 kendi regresyonum:** avatar ikon örtüşmesi (`.av-up` gizlenmiyordu) + `liftBadge` statik "VERIFIED" → gerçek yön. **Persistent-view:** veri-fakiri→zengin tenant geçişinde `display:none` kartlar geri gelmiyordu → dolu-dala `display=''`. **LOW:** sigVerdict "VERIFIED"→"Doğrulandı". **DERS: kalıcı-view'de kart gizleme show/hide ÇİFTİ ister; koşullu bind'lerin else/null-dalı sahte-statik sızdırabilir.** 842 test yeşil.

### BACKEND DENETİM TURU (2026-07-02, `45b19fb`) — "yazılımı incele" → 9 bulgu düzeltildi
Denetim ajanı (Priority-1 ağırlıklı; bir kez stall etti → SendMessage ile transcript'ten devam ettirilip rapor alındı): **MED-HIGH:** `notificationPrefs:null` → Prisma Json? kolonuna düz null = DbNull ValidationError 500 → açık varsayılan nesne yazılır. **MED:** getMe PROFILE_SELECT kullanmıyordu (avatar/prefs/marka reload'da kaybolurdu) → aynı şekil; brand "tam yazma" → gerçek kısmi PATCH (boş gövde 400); prefs kısmi gönderim varsayılana eziyordu → SAKLI değere merge. **LOW:** username regex 1-char kabulü → tam 3-30; deleteOwnAccount son-ADMIN sayımı TX içine (eşzamanlı çift self-delete yarışı); acceptWorkspaceInvite e-posta yarışı P2002→409; register signupMeta ölü koşul → yalnız dolu alanlar; dashboard default export'a markNotificationsRead. **+5 regresyon testi → 848 test/0 fail.** **TEMİZ doğrulanan:** routes/auth+tenants+dashboard guard'ları, AGENCY gate, normalizeImageUrl (SSRF yok), pilotEmail gate, migration↔schema tutarlılığı, tenant-delete zinciri. **KAPSANMADI (sonraki tur):** admin/billing/edge/gsc/insights/mcp route süpürmesi · services geneli sessiz-hata grep'i · anomalyAlerts/boostVerified/productUpdates tercihlerinin gönderici tarafında enforce edilip edilmediği (yalnız weeklyReport gate'li — diğerleri şimdilik no-op olabilir) · getOnboardingStatus tracker-scoping.

**SIRADAKİ:** panel + DEFER backend'leri + 3 denetim turu tamam → §7 **ticari pilot verdict** (asıl darboğaz, gecikti). [[geo-saas-panel-placeholder-reset]]

---

## 18) 2026-06-29 — TİCARİ PİLOT VERDICT incelemesi + BOOST PROOF-DÖNGÜSÜ query-drift FİX

**Bağlam:** Kullanıcı **"pilot gerçek"** dedi → §7 ticari self-pilot verdict'i incelendi (read-only VPS sorgusu, hiçbir şey yazılmadan). **Pilot artık GERÇEK:** Lagant Yapı (lagantyapi.com, Rize, boyacı) — devir notlarındaki "self-test/demo, gerçek müşteri yok" GÜNCEL DEĞİL.

### 18.1 PİLOT DURUMU (read-only okuma — tenant `cmqb88huy…`, ws `cmqb87ay2`)
- **2 DEPLOYED boost** (ikisi de Lagant Yapı):
  - **Boost 1 `cmqb89c90`** (deploy 12 Haz): verdict=**pending**, "hedef sorgular sonraki taramada ölçülemedi"; `impact.queries` hepsi `measured:false`.
  - **Boost 2 `cmqn1941j`** (deploy 28 Haz): `impact:null` (7g dolmadı → ~**5 Tem**), baseline=30, dağıtım doğrulandı (JSON-LD Rank Math birleşik + /llms.txt güncel).
- **Ham skor "düşüş" SAHTE — motor-seti tuzağı BİREBİR TEKRAR** (memory `…engine-set-comparability`): 12-14 Haz **4 motor** (gemini/openai/perplexity/ai_overview) skor 32/38 → 17 Haz'dan beri **8 motor** (grok/claude/copilot/ai_mode eklendi) skor 30/31. Ham %38→%31 yanılsama. **Elma-elma (ortak 4 motor): 31.8 → 46.8 (+15 puan, ~%47 göreli)** — `boostVerifier` `engineCoverage` doğru yakalamış (`engineSetChanged:true`, rollback önermiyor). Ekrandaki **%34 / +3.45%** = 8-motor kıyaslanabilir bant (21→28 Haz). → merkezi hipotez (GEO uplift) **ilk kez pozitif sinyal**, ama henüz VERIFIED DEĞİL.

### 18.2 KÖK NEDEN — query-drift proof döngüsünü kırıyor
- CitationMetric'ler `tenant.trackedQueries` ile taranır; `measureBoostImpact`→`perQueryVisibility` boost'un `targetQueries`'ini afterMetric'in `selfMentions.runs[].query`'sinde arar → eşleşme yoksa `measured:false`.
- **queryVersions kanıtı:** 19 Haz 23:19 `queryController.regenerateQueries` (force:true) trackedQueries'i yeniledi → Boost 1'in 5 eski sorgusu `queryVersions`'a arşivlendi → bugünkü taramada **0/5 eşleşiyor** → sonsuza dek pending. Boost 2 (yeni set) **5/5 eşleşiyor** → 5 Tem'de ölçülebilir AMA o tarihe dek regen olmazsa.

### 18.3 FİX (commit + push + CI-deploy)
- `services/citation/queryGenerator.js`: saf **`mergeActiveBoostQueries(generated, activeBoostQueries)`** (normalize-dedup, yeni önce) + `refreshTenantTrackedQueries` yeni üretince ölçüm-penceresi-açık (`status:'DEPLOYED', verifiedAt:null`, en yeni 3) boost `targetQueries`'ini KORUR → before/after ölçülebilir kalır; VERIFIED düşer (şişme yok). `generate` DI (test). **Manuel `saveQueries`/`restoreQueries` dokunulmadı** (kullanıcının bilinçli eylemi).
- **TDD** `test/unit/boost-query-preservation.test.js` (5 test: saf merge + fakePrisma entegrasyon). **813→818 yeşil**, node --check OK.
- **Etki:** Boost 2 artık 5 Tem'e dek regen olsa bile korunur → ilk temiz VERIFIED verdict garanti yolda. Boost 1 kaçtı (kabul — 17g taranmadı; kurtarmak 10-sorgu tarama + karmaşıklık getirir).

### 18.4 KALAN / SIRADAKİ
- **~5 Tem:** Boost 2 `measureBoostImpact` → ilk temiz before/after verdict (baseline 30). Pozitifse → #13 paylaşılabilir rapor → ajans outreach; düz/negatifse merkezi hipotez konuşuyordur (öğrenmek değerli).
- Opsiyonel: `measureBoostImpact`'e "superseded" terminal durumu (targetQueries `queryVersions`'da arşivliyse → `pending` yerine dürüst "sorgu seti değişti, ölçülemez").
- **Memory [[geo-saas-pilot-reality]] güncellenecek** (pilot artık gerçek + verdict ~5 Tem + query-drift fix).

[[geo-saas-pilot-reality]] · [[geo-saas-citation-engine-set-comparability]]

---

## 19) 2026-06-29 — DEPLOY HIZ FİX (~5dk → ~99s, %56) + kalan darboğaz

**Kullanıcı: "deploy neden 5dk?"** → gh run log timestamp'leriyle ÖLÇÜLDÜ (tahmin değil). Toplam ~5dk = verify ~67s + **deploy ~224s**. Deploy ~224s kırılımı: yedek+DB-dump(gzip-9)+rsync **<1s** (suçsuz) · **build ~207s** · health **5s** (ilk denemede geçti, optimal).

**★ KÖK NEDEN:** `scripts/ops/deploy-local.sh` `docker compose up -d --build api worker` — `--build` başlatılacak TÜM servisleri (worker→`depends_on` semantic) derliyordu → her Node deploy'unda **semantic (Python NLP: torch+transformers+spacy, pip install ~76s + ~2GB model) + render GEREKSİZ rebuild** = build'in ~150s'i. Oysa kod değişikliği yalnız api/worker image'ını etkiler (ikisi aynı `geosaas-app:latest`).

**FİX (commit `47662f1`, push'lu, CANLI doğrulandı 224s→99s):**
- `up -d --build api worker` → **`docker compose build api` + `docker compose up -d api worker`** (semantic/render dokunulmaz; onları güncellemek MANUEL — §2/§9).
- `builder prune --keep-storage 2GB → 6GB` (eski 2GB eşiği api npm-ci layer cache'ini siliyordu → her deploy `npm ci` ~13s MISS; 6GB korur → sonraki deploy'da otomatik HIT).
- DB-dump + health-loop ZATEN optimaldi → dokunulmadı. Health-check + otomatik rollback güvenlik ağı korundu.

**KALAN (build ~87s, opsiyonel):** ① image export ~29s (node_modules'lı imaj diske yazımı — zor/marjinal) · ② **`chown -R /app` ~19s** → Dockerfile fix (`COPY --chown` + erken `USER node`) HAZIR ama **Mac'te docker yok → yerel build testi yapılamadı → riskli, AYRI bırakıldı** (deploy'da permission hatası → health fail → rollback ağı var ama önce yerel/staging doğrula) · ③ `npm ci` ~12s → sonraki deploy'da 6GB cache ile otomatik düzelir. ①+②+③ → ~99s'den ~65s'ye iner.

**DERS:** `up --build SERVICE` SERVICE'in `depends_on` bağımlılıklarını da derler → ağır yan-servisleri (semantic/render) ana deploy döngüsünden ÇIKAR (manuel build). Darboğazı tahmin etme — `gh run view --job=<id> --log` timestamp'leriyle ÖLÇ.

---

## 20) 2026-07-02 — FRONTEND İYİLEŞTİRME TURU: Okami rebrand + dürüst yükleme + mobil/a11y + dönüşüm + perf

Kullanıcı: "GEO SaaS olan yerlerin hepsini Okami yap + panel sahte veri göstermesin + P1/P3/P4/P5" (P2 marka-rengi kararı mor/yeşil VERİLMEDİ — panel yeşil, landing/auth mor kaldı). İki denetim ajanı (landing + panel) bulgu temelli. Detay: `brain/05-frontend/frontend-{panel,landing}.md` 2026-07-02 blokları.

**Okami rebrand (kullanıcıya görünen her şey):** app.html (title/topbar/footer) · app.js (~19: rehber/legal/kurulum talimatları/white-label placeholder) · e-posta şablonları (`templates.js`, `authController` konuları) · TOTP issuer (yeni kurulumlar "Okami" görür; mevcut secret'lar ETKİLENMEZ) · sharedReport default · MCP `title` (`name:'geo-saas'` korundu) · `inject.js` + WP eklentisi HTML marker'ları (`<!-- Okami: ... -->`; eklentinin kendi `stripos 'GEO SaaS'` kontrolü de birlikte değişti → sürüm-içi tutarlı) · **WP eklentisi 1.12.0** görünen adlar (slug `geo-saas-injector` + `geo_saas_*` önekleri + zip adı DEĞİŞMEDİ — mevcut kurulum kırılmaz) + zip yeniden paketlendi. Test: totp + shared-report assertion'ları güncellendi.

**P1 — dürüst yükleme (panel):** skeleton-first (`#fullView` gizli → `#skeletonView` → bind'ler bitince reveal; sahte-veri flaşı bitti) · şablondaki sahte bildirimler/tenant satırları/statik lagantyapi.com/`%24→%32 verified` SİLİNDİ (auth hero → gerçek pilot `%32→%47 · ortak-motor ölçümü`) · fetch'ler paralel (stage1 portfolio+me; stage2 insights+pilot+traffic+crawlers) · **portfolio hatası → `#errorView` "Tekrar dene"** (artık 500'de "Site ekle" boş-durumu YOK) · insights hatası → `#insErr` retry banner'ı · `scoreDelta/gPrev` delta yoksa gizli.

**P3 — mobil/a11y:** panel 6 tablo `.tblwrap` overflow-x · `.okp` breakpoint ×1.2 (zoom:1.2 telafisi; zoom korundu — prototip görünümü) · toast `aria-live` · drawer+3 dropdown `aria-expanded` + **Escape** · tenantBtn role=button+klavye · landing `.ai-sim` `touch-action:pan-y` (hero scroll kilidi çözüldü) · nav nowrap · arama `aria-label` · SSS `aria-expanded` · brand href · **`favicon.svg`** (404'tü).

**P4 — dönüşüm/hukuk:** **`public/kvkk.html` + `public/gizlilik.html` YENİ** (⚠️ hukukçu incelemesi önerilir — §10 Tier-4 maddesi kısmen kapandı) · footer ölü linkler gerçek hedeflere · "prototip — canlı sayfa değildir" kalktı · CTA "Ücretsiz tara"→"Ücretsiz başla" (nav/footer; hero scan'la çakışma bitti) · "DIAGNOSE→FIX→…" → "TARA → DEPLOY → KANITLA" (landing footer + 3 auth ekranı).

**P5 — perf/temizlik:** kurt rAF **IO + visibilitychange gate** (eskiden ekran dışında sonsuz) · daktilo `document.hidden` bekler · ölü asciify JS (~50 satır) + ~53 satır ölü CSS silindi (⚠️ `spspin` keyframe CANLI — `.rz.scan .sp` kullanıyor) · referanssız 3 PNG (568KB dahil) → `design-backup-v2/`.

**Doğrulama:** node --check + **848 test / 0 fail** + lokal render (yapı üretimle birebir; fullPage boşlukları scroll-reveal artefaktı, regresyon değil). **KALAN (bilinçli):** P2 marka-rengi kararı (panel yeşil vs mor) kullanıcıda · sosyal kanıt bölümü pilot verdict'i (~5 Tem) sonrası case-study ile · easter-egg SVG'lere klavye erişimi atlandı.

**Takip (aynı gün):** AI Asistan kartının tut-sürükle özelliği kullanıcı isteğiyle TAMAMEN kaldırıldı (landing.js pointer-drag IIFE + `.ai-sim` cursor/dragging CSS'i silindi; kart sabit — yukarıdaki touch-action:pan-y maddesi geçersizleşti). **Takip 2:** kurt kafası (#wolf) 3D-model gibi tut-çevir incelenebilir yapıldı (yatay=yaw, dikey=pitch sınırlı; bırakınca atalet→varsayılan dönüşe yumuşar; `pointer-events:none` kalktı, `touch-action:pan-y`, reduce'ta elle çevirme çalışır/donar). **Takip 3 (dikey ritim A):** #neden tek ekrana kompaktlaştı (kurt 8.5px + negatif marginler + padding 48px + "⟲ tut & çevir" ipucu); 🚀 roket önce kaldırıldı → **kullanıcı geri istedi, CANLI** (ikon-spin/yıldız easter-egg'i gibi). **DERS: easter-egg'ler kullanıcı tercihi, "temizlik" adına kaldırma.** **Takip 6 (2026-07-06) — SPOTLIGHT SAHNESİ TAMAMEN GERİ ALINDI ("herşeyi geri al"):** index.html+landing.js `af358bd` sürümüne döndü (hero: başlık + canlı panel demo + tarama; kurt tut-çevir'le #neden'de; nokta-grid + imleç glow); sahne asset'leri (okami-hero-bg.jpg) silindi. Spotlight sahnenin son hali git'te: `2236495`. **DERS: Lithos tam-ekran yönü denendi, birkaç arka plan iterasyonundan sonra kullanıcı tümünden vazgeçti — demo-hero'lu düzen tercih edilen taban.**

**Takip 7 (2026-07-06) — NAV = CLAY TARZI YÜZEN LEVHA + genişlik ince ayarı (CANLI, `9b3e4ec`):** kullanıcı Clay'in (clay.com) üst çubuğunu referans verdi. Tasarım: nav artık tam-genişlik yapışık şerit değil, **tepeye yapışık ORTALANMIŞ levha** — kart zemin + yan/alt hairline (üst kenar yok), alt köşeler `border-radius:0 0 22px 22px`, gölge (`.scrolled`'da `--shadow-lg`'e derinleşir). Linkler logodan hemen sonra SOLA hizalı (`.nav-links` `margin:0`; eski `margin:0 auto` ortalaması kalktı); sağda `margin-left:auto` ile: tema düğmesi + "Giriş yap" + **yeni açık pill `.btn-soft` "Ücretsiz tara"** (`#scan-form`'a smooth-scroll — Clay "Get a demo" karşılığı, `<640px` gizli) + koyu "Ücretsiz başla". **Clay ORANLARI:** logo 30→24px, marka 17→15.5px, linkler 13.5px/7-11px, nav pill'leri 8px/15px (`.nav-right .btn` scoped override — global `.btn`/`.btn-dark` dokunulmadı), tema 33px, gap'ler sıkı; bar ~52px alçak. Genişlik iterasyonla `max-width:1750px` ortalanmışta kaldı. Hedef anchor: `.hero-search` formuna `id="scan-form"` eklendi. **İKİ YANLIŞ-OKUMA DERSİ:** (1) "navigasyon çubuğu kısa olsun" → yüksekliği inceltip buton/tema küçülttüm; kullanıcı "ince değil de kısaltmak istedim uzun olmasın" dedi — **"kısa/uzun" = YATAY genişlikmiş**, dikey değil. (2) İlk Clay denemem "aynı gözüküyor" → yan-yana ekran görüntüsüyle anladım: sorun barın eni değil **ORANLAR** (Clay tam-genişlikte ama alçak+kompakt; bizimki iri elemanlı yüksekti). **Ders: referans-görsel işinde ekran görüntüsünü elemanı elemanı kıyasla; "kısa/uzun/geniş" kelimelerinde ekseni (yatay mı dikey mi) doğrula.** Detay: brain frontend-landing 2026-07-06 nav bloğu.

**Takip 5 (2026-07-04, GERİ ALINDI — bkz. takip 6) — HERO = TAM-EKRAN SPOTLIGHT SAHNESİ (Lithos uyarlaması) CANLI (`0f51040`):** kullanıcı Lithos'un imleç-spotlight-reveal mekaniğini istedi (soru-cevapla şekillendi: karanlıktaki kurt · tam-ekran · dokunmatikte gezinen spotlight) → prototip turları → canlı. `.scene` 100dvh: Playfair italik başlık ("Karanlıkta kalma, / AI'da görünür ol.") + ASCII kurt çift katman (soluk taban + spotlight altında parlak reveal; tek simülasyon iki pre'ye) + canvas maskesi (R=280) + soluk self-host fotoğraf dokusu (`hero-scene.jpg` — placeholder, kullanıcı kendi görselini üretince değişecek) + demo/tarama `#panel` bölümüne indi. Eski hero (nokta-grid/glow/daktilo) + #neden kurdu + tut-çevir kaldırıldı. Ayrıntı: brain frontend-landing 2026-07-04 bloğu.

**Takip 4 (2026-07-03, ritim B1 denemesi + dürüstlük — SON HALİ):** 01/02/03'e terminal mini-sahneler denendi → **kullanıcı beğenmedi, GERİ ALINDI; orijinal `.di` SVG ikonlar + easter-egg (spin+yıldız) CANLI**. B1'den kalan: `.fr-chips` özellik çipleri + flow-head alt satırı. **Skor kartı "6 motorda doğrulandı" → "örnek rapor · 8 haftalık ölçüm"** (doğrulanmamış iddia kalktı); hero h1 orphan fix (`görünür&nbsp;ol,`). **DERS: kullanıcı 01/02/03'ün minimal ikonlu halini seviyor.** Landing tasarım eleştirisi (hero 9/10, orta 5/10) + sosyal-kanıt planı konuşmada verildi — **verdict (~5 Tem) sonrası gerçek vaka bölümü asıl kaldıraç** (paylaşılabilir rapor linkiyle; verdict-öncesi pilot bandı + istatistik şeridi opsiyonu da konuşuldu, yapılmadı). Detay: brain frontend-landing.
