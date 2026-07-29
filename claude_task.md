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
optimize eder. **Canlı:** https://www.okamihub.com/app.html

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
- **Admin kullanıcı silme** (`11956de`): `DELETE /api/admin/users/:userId` + panelde "Sil" butonu. Guardrail: kendini silemez, son ADMIN silinemez. → Prod'da ikinci admin (`admin@okamihub.com`) SİLİNDİ; **tek admin `admin@ogreweb.com`** kaldı.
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
- ✅ **CONTEXT.md'ye bu 2 uç + engineBreakdown + tenant-delete İŞLENDİ** (2026-07-11: CAPABILITIES panel bülteni + API SURFACE Insights/Dashboard/Tenants satırları).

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
8. **DEPLOY KUYRUĞU:** `concurrency: cancel-in-progress:false` → deploylar SIRALI, her biri ~4-5dk. Hızlı push'lar birikir → kullanıcı deploy bitmeden test eder ("deploy olmadı"). **DERS: push sonrası `gh run watch <id> --exit-status` ile canlıyı DOĞRULA, sonra kullanıcıya "test et" de.** Canlı teyit: `curl -sI https://www.okamihub.com/app.js | grep content-length` == `wc -c public/app.js` (byte-birebir). app.js cache=`max-age=0` (revalidate; cache sorun değil, ama ⌘⇧R gerek).

### 17.5 KALAN MİNÖR (panel işlevsel TAM; bunlar opsiyonel)
- ✅ **ÇÖZÜLDÜ (2026-06-29):** setup per-kanal kurulum-kodu switch'i. "Kurulum Kodu" kartı SABİT Cloudflare snippet'i gösteriyordu; chan-card seçimi yalnız görsel `.sel` yapıyordu. Fix: yeni `renderSetupCode(card,channel,tenant)` + `bindSetup` chan-card'lara `data-channel`(wordpress/cloudflare/manual sıra) + `onclick`→`installSnippet(channel,tenant,null)` ile kart günceller (başlık + kod + kopyala). Delegation (7392 `.sel` toggle) dokunulmadı; anahtar güvenli placeholder (gerçek anahtar ayrı "Bağlantı Bilgileri" kartında). 818 test yeşil. ⚠️ canlı tıklama-doğrulaması kullanıcıda (lokalde auth yok).
- ✅ **ÇÖZÜLDÜ (2026-06-29):** zil "Tümünü okundu işaretle". **`POST /api/dashboard/notifications/read`** (`markNotificationsRead`) — getNotifications ile AYNI kapsam (ADMIN tümü / CLIENT workspace) → `anomalyLog.updateMany({resolved:false}→{resolved:true})`. "Okundu"=uyarıyı kapat (AnomalyLog'da `resolved` alanı zaten vardı → migration YOK); sorun sürerse yeni tarama yeni kayıt üretir. Frontend `loadNotifications` `.dd-h span` onclick → POST → yenile (boşsa no-op). Çapraz-workspace izolasyon. Test `notifications-read.test.js` (4).
- 🔄 **admin ekranı port BAŞLADI (2026-06-29, aşamalı):** legacy `renderAdmin` (Tailwind-dark, route'ta bypass) → yeni panel dili (okp/card/vis-layout, settings deseni). **TUR-1+2 CANLI:** iskelet (hero+arama+4 subnav: Genel/Workspace&Kullanıcı/Operasyon/Güvenlik) + **Genel** (stats/veri-sağlığı/teknik-A/B ← `/api/admin/overview`) + **Workspace&Kullanıcı** (workspaces plan/white-label form · users sil · tenant tablosu · cross-WS duplicate uyarısı). `adminScreenHtml`+`adm{Stats,Health,Tech,Ws,Users,Tenants,Dup}Html`+`wireAdminActions`(plan PATCH/brand PATCH/user DELETE)+`bindAdmin`/`loadAdminOverview`. `route() /admin`→`deepMap('admin')` (placeholder kaldırıldı); `wireOverview` ADMIN ise `#screens`'e admin section + profil menüsüne "Yönetim" linki; subnav `data-sub` mevcut delegation. **TUR-3 CANLI:** Operasyon (DLQ replay/sil · job · ödeme · tarama · kullanım) + Güvenlik (audit) → `adm{Jobs,Payments,Scans,Usage,DlqRows,Audit}Html`+`loadAdminDlqNew/loadAdminAuditNew`+`admStatusBadge`. **4/4 SEKME TAMAM — admin port bitti.** ✅ **legacy SİLİNDİ (478 satır):** `renderAdmin`+eski `adminStat..adminDLQRows`/`loadAdminDLQ`/`loadAdminAudit`/`wireDLQButtons`. `dlqOriginLabel`+`DLQ_ORIGIN_LABEL` KORUNDU (yeni `admDlqRowsHtml` kullanıyor). `frontend-invariants` testi `renderAdmin`→`adminScreenHtml`. **★ ADMIN PORT TAM (4/4 sekme + temizlik), 830 test yeşil.** ⚠️ canlı tıklama-doğrulaması kullanıcıda.
- ✅ **TENANT (SİTE) SİLME (2026-06-29, kullanıcı isteği — duplicate kaldırma):** ekran görüntüsünde aynı site 2x (lagantyapi.com %34+%31) → silinebilsin. **★ YENİ UÇ: `DELETE /api/tenants/:id`** (`deleteTenant`, tenantController + routes/tenants.js; `writeLimiter` + `requireTenantAccess` workspace-scoped). Tenant + ilişkili veri (CitationMetric/BoostRun/... `onDelete:Cascade`) silinir; workspace etkilenmez (`SetNull`). `tenant_delete` audit (best-effort). Frontend: portföy "Tümü" listesi (`#pfRows` `bindPortfolio`) + admin cross-WS duplicate (`admDupHtml`/`wireAdminActions`) → her satırda **"Sil"** (confirm + DELETE + `location.reload`/`loadAdminOverview`). Test `tenant-delete.test.js` (3: sil/404/duplicate-izolasyon; **Redis `after`-cleanup** — tenantController→queue→Redis hang tuzağı). **832→833 test yeşil.** ⚠️ minör: `bindAdmin` her wireOverviewData'da `/admin/overview` çeker (ADMIN nadir → kabul; lazy-yükleme TUR-3'te).
- ✅ **KISMEN ÇÖZÜLDÜ (2026-06-29):** profil düzenleme — **`PATCH /api/auth/me {name,username,bio}`** (`updateMe`, authController + routes/auth) işlevsel. Yeni şema: `User.username String? @unique` + `User.bio String?` (migration `20260629150000_add_user_profile`, startup'ta uygulanır). username handle formatı (3-30, `[a-z0-9._-]`, lowercase) + benzersizlik (findFirst + P2002 guard → 409); name normalize (≤120), bio ≤160; boş→null. Frontend `bindAccount` profil formu (Ad/Soyad→name, kullanıcı adı→username, bio→bio + sayaç + İptal reset). `profile_update` audit. Test `auth-profile-update.test.js` (8). **KALAN backend-yok:** e-posta değişimi (re-verify zinciri gerekir), bildirim tercihleri (yeni şema), white-label.
- içerik daily granülarite (haftalık-tarama gereği).

### 17.6 COMMIT ZİNCİRİ (oturum): `82ac63f`(B-1)→visibility(`cd06465`/`aeeea7a`)→`b3ac8d7`(B-3)→`2328c80`(B-4 seo)→`c13f1db`(B-5 content)→`57e3fec`(B-6 setup)→`eae7bc1`(B-7 account)→`f6c16e1`(B-8 billing)→`16f65c8`(deep-link)→`7110726`(sinyal kartı)→incele:`3955132`/`3f4032c`/`20fa2f3`/`01f3afc`/`b0668ad`/`4803300`(scan)/`d9d5153`/`0dfbeb7`/`6690e66`→`9f4f557`(/kpis)→`fa2bc42`(sparkline series)→`c14ada1`(/notifications)→`6aa58af`(profil dropdown). **813 test yeşil sabit.**

### İNCELEME TURU 4 (2026-06-29, `57fcdd7`) — denetim ajanı: sahte veri + ölü buton temizliği
General-purpose ajan (grep-doğrulamalı, app.js 8330 satır) 28 bulgu çıkardı; 14 yüksek-güvenli düzeltildi. **CLASS A:** `.tn-name`×6→aktif domain · uydurma Northwind nudge kaldırıldı · `actDelta`→gerçek delta, `gTarget` %45 gizlendi · Kanıtlanmış-Lift özeti gerçek before/after · portföy "5 site"→gerçek sayı · footer "prototip değildir"→"© 2026 Okami" · **happy-path tuzağı: timeline yoksa sahte statik grafik gizlenir** · boş-workspace sahte bildirimler temizlenir. **CLASS B:** `hambBtn` mobil drawer bağlandı · `kbarOpen` ⌘K + "Tara" hızlı-tarama kartı kaldırıldı · footer Profil/Ayarlar→data-screen · Destek/Geri-bildirim→`mailto:info@okamihub.com` · ölü `seeall`'lar JS-sweep ile kaldırıldı. **CLASS C:** overview grafik seg + footer data-state seg kaldırıldı. **DEFER (backend-yok, product kararı):** ayarlar bildirim toggle'ları · profil/white-label upload affordance'ları · ~20 footer pazarlama placeholder. 833 test yeşil. **DERS pekişti: kabuk testi sahte-statik + ölü-buton yakalamaz → kod-seviyesi denetim ajanı + ID-yazım çapraz-referansı.**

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

---

## 21) 2026-07-07…11 — CLAY-LIGHT CANLI LANDING: gece hero + kurt animasyonları + uyuyan-kurt "pet" + Clay footer sahnesi + SSS ayrı sayfa + ★ hero-öncesi SCROLL-TUR

> **Bağlam:** Clay-benzeri (clay.com) krem+pastel+rounded claymation yön ([[okami-landing-clay-direction]], 07-06 pivot) + canlı warm hero ([[okami-live-hero-direction]]) tabanında çalışıldı. Tüm görsel/video asset'ler **AI-üretim** (higgsfield `nano_banana` image-to-image + `bytedance` upscale) + **ffmpeg** matte/loop işleme; ticari-lisans güvenli ([[assets-commercial-license]]). **⚠️ BU OTURUMUN TAMAMI COMMIT EDİLMEDİ** (kullanıcı "ekle" demedi; son commit `36b1ff7`=§20 Takip 7). Lokal `localhost:3000`. CSP `script-src 'self'` → tüm JS self-host harici dosya (inline/CDN/lib yok). Detay: brain frontend-landing.

**Dosya durumu:** `public/index.html` (M) · `public/landing.js` (M) · YENİ: `public/sss.html` · `public/sss.js` · `public/tour.js` · `public/tour-gate.js` · `public/img/` (asset'ler, untracked). Sunucu index.html'i boot'ta cache'ler → her düzenleme sonrası `node server.js` restart şart; `.js`/`.css` oto `?v=`.

### 21.1 CANLI HERO asset'leri (gündüz/gece video + poster)
- **Gündüz:** `img/hero-landscape.mp4` + `.webp` poster (2560×1462) — kil tepeler + güneş(sol-üst) + akan nehir + renkli toplar.
- **Gece:** `img/hero-landscape-night.mp4` + `.webp` — **ay** (sol-üstte, gündüz güneşiyle AYNI konum) + yıldızlar + gövdeye gömülü **uluyan kurt**.
- **`placeOrb()` (landing.js) tema-duyarlı:** açık→güneş (u=0.153, v=0.185) · koyu→ay (u=0.50, v=0.205). Video üstüne konumlanan gök cismi.

### 21.2 GECE hero — eksik ay + kurt animasyonu + bozuk loop FİX
- **Ay eksikti** → kaynak `night4-raw.png`'de ay yoktu → `nano_banana` i2i ile güneş→ay yerinde dönüştürüldü.
- **Kurt animasyonu:** CSS-overlay uluyan kurt denendi → kullanıcı "beğenmedim düzgün olmadı" → **eski gece videosuna** (night4k2-türevi, kurt gövdeye baked) dönüldü; `placeWolf` overlay landing.js'ten kaldırıldı.
- **★ Bozuk loop FİX:** overlay `fade=t=in` yanlıştı → frame0≠son (2.55 fark) pop + **Türkçe-locale awk virgül-ondalık bug** (`9,342` ffmpeg'i kırdı) → kanonik **`xfade` seamless loop + `export LC_ALL=C`** → frame0=son (~0.8 codec-tabanı). **DERS: ffmpeg/awk işlerinde HER ZAMAN `LC_ALL=C`** (TR locale ondalığı virgül yapıp sayısal argümanları bozar).
- **DERS: kling "locked camera"yı İKİ KEZ yoksaydı** (nehri dondurdu → sonra kamerayı zoomladı) → statik-taban + yalnız-nehir-maske kompoziti gerekti.

### 21.3 HERO metni beyaz (+ scrim geri-al)
- `.hero h1{color:#fff; text-shadow}` + `.hero-lede p{color:#fff; text-shadow}`. Okunurluk için scrim eklendi → kullanıcı "arkadaki karanlık şey ne onu kaldır" → **scrim kaldırıldı** (gündüz lede soluk kaldı, kullanıcı kabul; WCAG ~1.38:1 ama bilinçli tercih).

### 21.4 /impeccable critique (read-only) + panel-wall kaldırıldı
- **/impeccable critique** — kullanıcı "bir şey değiştirme" → yalnız tasarım eleştirisi, DEĞİŞİKLİK YOK.
- **"Ölçmekle kalmaz, kazandırır 🚀" panel-wall bölümü kaldırıldı** ("kaldır şu kısmı").

### 21.5 GÜNDÜZ uyuyan kurt + "pet" (dokun) etkileşimi
- Gündüz hero'ya **aynı terrakota kil kurt karakteri** UYUR halde eklendi (`img/wolf-sleep.png`, kıvrılmış, matte-eroded). `.hero-wolf-day` (`#heroWolfDay`), gece uluyan kurtla **AYNI konumda** (`placeWolfDay()` landing.js: `left≈0.815·w`, `top≈vtop+0.516·vh` — iterasyonla; "küçük/yukarı/sol/sağ" ince ayarları).
- **Uyuma animasyonu:** `@keyframes sleepBreath` (nefes) + `.zzz`/`@keyframes zfloat` (yüzen z'ler).
- **★ Çapraz yer gölgesi:** `::after` (`left:53%; width:108%; rotate(9deg)`, iterasyonla ortalandı) — "gölge daha görünür, sağ-aşağı çapraz".
- **Oturma + matte-saçak fix:** burun tepeyi aşıyordu + saçak → `alphaextract,erosion,erosion,alphamerge` (×2 erozyon) + yeşile oturt, gölge ortalandı.
- **★ Pet etkileşimi** (`petWolf`, landing.js): **tıklayınca** (hover DEĞİL) kurt kıpırdar (`.pet img{ animation:wolfWiggle }`) + kalpler yüzer (`.heart`/`@keyframes heartFloat`); Zzz gizlenir (`.pet .zzz{opacity:0}`); **1sn cooldown** (1000ms). Yalnız-click listener.

### 21.6 CLAY FOOTER sahnesi (gündüz/gece + 4K + üst sis)
- Kullanıcı Clay.com footer'ını referans verdi. İterasyon: full-width→"istediğim bu değildi"→arka-plan görseli→ball-pit→"renkli şeyler olmasın"→**temiz tepeler** ("güneşe gerek yok tepeler yeterli").
- `footer.ft{ background:url(/img/footer-scene.webp) top center/cover }` (gündüz tepeler, 4K-upscale 2560×1464 ~62KB) · `[data-theme=dark] footer.ft{ url(/img/footer-scene-night.webp) }` (**gerçek gece** tepeler+ay+yıldız, karartma DEĞİL, ~64KB).
- **★ Üst sis fade** (`footer.ft::before`, hero alt-fade'i gibi): `height:clamp(180px,23vw,340px)` linear-gradient (açık→#fff'ten şeffafa; koyu→`var(--bg)`) — "sis olsun, smooth olsun".
- Yüzen içerik: `.ft .wrap{ max-width:1200px; background:#f4f1ea; border-radius:34px 34px 0 0; z-index:2 }` (koyu `#17121f`). Koyu-mod override'ları (`.ft-col a`/`.ft-soc`/`.fbtn-*`/`.ft-bottom`). Mobil `padding-top` azaltıldı.

### 21.7 SSS ayrı sayfa + FAQPage JSON-LD
- Kullanıcı "sss için ayrı sayfa mantıklı mı?" → **evet**. Landing'de **3 soru** + "Tüm soruları gör →" (`.btn-soft` → `/sss.html`).
- **YENİ `public/sss.html`:** landing'in tam `<style>`+nav+footer'ı kopyalandı (nav anchor'ları `/#…`'e, scan-buton→link) + **6 SSS** + **FAQPage JSON-LD schema** (`application/ld+json`, 6 Q&A — CSP'den bağımsız DOM'da crawler-okunur). Servis: `/sss.html`→200, `/sss`→404 (uzantı şart).
- **YENİ `public/sss.js`:** tema-toggle (iris View Transition) + FAQ akordeon + reveal (CSP-güvenli harici).

### 21.8 ★★★ HERO-ÖNCESİ SCROLL-TUR (ana özellik) — plan onaylı, uçtan-uca doğrulandı
Kullanıcı "scrollytelling … kaydırarak özellikler → panel → ai motorlar gösterilir" istedi (plan `melodic-imagining-shell.md` onaylı; ultraplan cloud "git-repo yok/uncommitted" diye başarısız → kullanıcı "burada uygula"). Kütüphanesiz vanilla, CSP-güvenli.

- **DOM/pin geometrisi:** `<section class="tour" id="tour">` **`<body>`'nin İLK çocuğu** (nav'dan ÖNCE). `.tour{ height:340vh; z-index:1 }` + `.tour-stage{ position:sticky; top:0; height:100vh; overflow:hidden }`. scrub = `tourH − innerHeight` (240vh).
- **★ KİLİT İÇGÖRÜ: nav'ı gizleyen CSS/JS GEREKMEZ.** Tur nav'dan önce (340vh) olduğundan nav DOĞAL olarak ekran-dışı; tur bitince sticky nav tepeye oturur (`navTop 3060→0` doğrulandı). Yalnız kapı (göster/gizle) + scroll-sürücü yeter.
- **Dikişsiz hero devri:** `.tour-stage` arka planı hero'yla AYNI (`hero-landscape.webp` / koyu `-night.webp`) + `.tour-stage::after` alt-fade → tur→hero geçişi görünmez.
- **5 act** (`--tour` 0→1, `data-act`): 0 marka ("Okami — AI'da görünür ol") · 1 özellik (4 kil obje `obj-{scan,optimize,deploy,prove}.png` staggered: Ölç/Optimize/Deploy/Kanıtla) · 2 panel (`.tpf` cihaz çerçevesi + `panel-{overview,visibility,competitors}.webp` `data-panel` çapraz-geçer) · 3 motor (6 logo `.te` staggered yanar) · 4 devir (solar→hero). `tour.js` sınırları: `p<.08?0:p<.36?1:p<.64?2:p<.90?3:4`.

**İki-parça JS (CSP self-host):**
- **`tour-gate.js`** (head, BLOCKING, yalnız index.html): boyamadan ÖNCE karar → `<html>.tour-on` ekler. **Tek yetkili merci.** Varsayılan CSS `html:not(.tour-on) .tour{display:none}` → JS-yok/tekrar-ziyaret/reduced/mobil = tur yer kaplamaz (flash yok).
- **`tour.js`** (deferred): scroll→`--tour`+`data-act`+`data-panel`; rAF+passive; `markSeen()` (`p≥.55`, localStorage `okami-tour-seen`); "Geç ↓" skip→hero smooth-scroll.
- **Kapı mantığı:** ilk-ziyaret (`!okami-tour-seen`) + reduce-motion değil + `>820px` → tur. Fallback'ler (tekrar-ziyaret/reduced/mobil/no-JS) → anında düz hero+nav.

- **★ `?tour=1` önizleme parametresi** — kullanıcı "bir şey görmedim" dedi → sebep: macOS **Reduce Motion açık** → kapı turu bilinçli atlıyordu (geliştirici kendi turunu göremiyor). `?tour=1` TÜM kapıları atlar (flag+reduce+mobil), turu her yüklemede gösterir, flag YAZMAZ (tekrar izlenebilir); `?tour=0` zorla gizler. **Gerçek ziyaretçi davranışı değişmez** (param yok + reduce-motion → hâlâ atlanır — CDP'de doğrulandı). **DERS: first-visit + reduce-motion kapılı bir deneyimi GELİŞTİRİCİ de göremez → mutlaka bir `?param` override bırak.**
- **SVG kopya tuzakları (trustband→tur):** (1) Gemini gradient `id="gemg"` çakışması → tur kopyasında **`gemg-t`** (iki aynı-ID gradient render'ı bozardı). (2) Grok/Copilot `fill/stroke=#1d1d1f` (koyu) koyu-modda görünmezdi → **`currentColor`** (→`--ink`, iki modda da görünür).
- **CSS media-guard KALDIRILDI:** `@media reduce/mobil { .tour{display:none !important} }` `?tour=1`'i bloklardı → silindi; **kapı JS'i tek yetkili** (`:not(.tour-on)` no-JS'i zaten kapsar).

**Doğrulama (CDP; headless default reduce-motion → test için `no-preference` emüle):** ilk-ziyaret açık+koyu act 0→4 kareler (nav gizli→sonra tepede) ✓ · koyu gece sahnesi + beyaz caption + currentColor motorlar okunur ✓ · tekrar-ziyaret→düz hero ✓ · reduce-motion→düz hero ✓ · mobil-390→düz hero ✓ · skip→hero+flag ✓ · `?tour=1`+reduce→zorla açık ✓ · `?tour=0`→zorla kapalı ✓ · flash yok ✓.

### 21.9 KALAN / SIRADAKİ
- **⚠️ COMMIT bekliyor** — kullanıcı "ekle" deyince: index.html+landing.js + 4 yeni sayfa (sss.html/sss.js/tour.js/tour-gate.js) + img/ asset'leri → commit+push ([[auto-commit-push-flow]]; main=prod CI-deploy → önce onay). Footer sosyal linkler (`/company/ogreweb`, `/okamigeo`) PLACEHOLDER tahmin.
- ✅ **CONTEXT.md + brain İŞLENDİ (2026-07-11):** CONTEXT'e "LANDING CLAY-LIGHT 2026-07-06…11" bülteni + "GÖRSEL TASARIM — GÜNCEL" bölümü (bayat v2 bölümü kaldırıldı) + eksik uçlar (kpis/notifications/tenant-delete). Brain'e kod-doğrulamalı tam harita: `frontend-landing` (★ güncel IA + JS blok haritası + asset envanteri + dürüstlük boşlukları) · `design-system`/`frontend-map`/`prototypes`/`repo-layout`/`feat-agentic-web`/`ops-working-rules`/`biz-pilot-status` yenilendi · YENİ `doc-claude-task` + `doc-context` (bu dosyanın ve CONTEXT'in kasa-içi bölüm haritaları). ⚠️ Kod-doğrulamada çıkan notlar: JSON-LD/OG/description head'den düşmüş (geri eklenmeli) · frontend-smoke landing assert'leri hâlâ kapalı · fiyat kartları plans.js'ten kopuk · landing.js'te uyuyan bloklar (#wolf OBJ/roket/.di — HTML'de öğeleri yok) + `wolf-model.obj` kullanılmıyor · orb/kurt son konumları: güneş sol-üst u=0.153, ay üst-orta u=0.50; kurt 0.82w/0.552vh ([[keep-context-md-updated]] · [[geo-saas-brain-vault]]).
- Tur bir teaser; alttaki landing bölümleri (motor şeridi/özellik blokları) detay olarak duruyor → istenirse kısaltılır (ayrı iş).
- P2 marka-rengi (panel yeşil vs landing mor) hâlâ açık ([[okami-rebrand]]).

[[okami-landing-clay-direction]] · [[okami-live-hero-direction]] · [[assets-commercial-license]] · [[frontend-design-workflow]]

---

## 22) 2026-07-11 — ★ SCROLLYTELLING YENİDEN KURGUSU (landing = hikâye) — plan-onaylı, uçtan uca doğrulandı

> Kullanıcı: "landingpage'i halledeceğiz, ilk iş scrollytelling" + referans (refero "Structured"/structured.money stili + siyah-asit "FINAL CALL" karesi) — **"kopyalama, sadece esin."** Plan modu + AskUserQuestion ile 2 karar: **(1) landing'in KENDİSİ hikâye** (akt-akt; herkes her ziyarette; eski ilk-ziyaret turu EMEKLİ) · **(2) koyu perdeler = "Okami gecesi"** (gece laciverti + ay/yıldız + mercan #f2794a + mor — siyah+asit kopyalanmadı, anti-ref #2). Onaylı plan: `~/.claude/plans/landingpage-i-halledece-iz-ve-snazzy-goblet.md`. **⚠️ COMMIT edilmedi** (bekleyen §21 yığınına eklendi).

**YENİ IA (gövde sırası):** **AKT0 🌑 AÇILIŞ PERDESİ** `.act-open` (2026-07-11 devam — kullanıcı isteği "heroya gelmeden önce, nav'sız": tam-ekran marka beyanı `<body>`'nin İLK çocuğu, NAV'DAN ÖNCE → ilk ekranda nav YOK, kaydırınca sticky nav hero ile birlikte gelir [emekli turun kanıtlı deseni, JS'siz]; ↓ ok işareti + kicker `OKAMI` + kolosal iki-ton **"AI SENİ / ANIYOR MU?"** [PRODUCT.md ilke-3 sorusu — AKT6 "GÖRÜNÜR OL." ile cevaplar] + alt metin + **CTA "Öğren" `#opCta` = hero'ya smooth-scroll (modal DEĞİL — kullanıcı düzeltmesi)** + altta referanstaki gibi **slash-nav satırı** `.op-links` [ÖZELLİKLER/NASIL ÇALIŞIR/FİYATLANDIRMA/SSS/GİRİŞ]; giriş kademesi data-reveal. **★ YALNIZ İLK ZİYARET:** yeni `public/intro-gate.js` (head blocking, 18 satır — eski tour-gate deseni): ilk açılışta `<html>.intro-on` + `okami-intro-seen` bayrağı ANINDA yazılır → tekrar ziyarette perde hiç yer kaplamaz (CSS `html:not(.intro-on) .act-open{display:none}`, no-JS dahil); **`?intro=1` önizleme** (bayrak yazmaz) / `?intro=0` zorla gizle [geliştirici-göremez dersi]. `id=top` artık `<body>`'de → footer "başa dön" tekrar-ziyarette de çalışır. **★ KİLİTLİ KAPI (kullanıcı isteği "kaydırılmasın, yalnız tıklayarak geçilsin"):** perde açıkken `html.intro-on .act-open{position:fixed;z-index:300}` tam-ekran örtü + **`html.intro-on body{position:fixed;overflow:hidden}` kurşun-geçirmez scroll kilidi** (belge=viewport → tekerlek/klavye/dokunma/programatik kaydırma imkânsız; scrollY=0'da açıldığından pozisyon kaybı yok — ilk deneme `html{overflow:hidden}` YETMEDİ: kökte hidden programatik/sentetik kaydırmayı durdurmuyor). **Geçiş (SMOOTH — kullanıcı düzeltmesi 2):** tıkla → `html.intro-leaving` (gövde kilidi çözülür, perde HÂLÂ örter) → hedefe **perdenin arkasında görünmeden** `behavior:'instant'` kaydırılır [**DERS: global `html{scroll-behavior:smooth}` varken varsayılan scrollIntoView 6.5k px'i 2-3sn uçurur — perde-arkası kaydırmalarda 'instant' zorla**] → çift-rAF → `.intro-out`: normalde curtain-lift (transform .72s yukarı), **reduce-motion'da YUMUŞAK FADE (.45s opacity — anlık kesme YOK; kullanıcının Mac'i reduce-motion'lı, "smooth olsun" isteğinin kökü buydu)** → 780ms'de `.intro-on`+`.intro-leaving` sökülür, altından hedef çıkar. CDP doğrulandı: kilit scrollTo(800)→0 + tekerlek→0 / slash-link→t+0.12s'de arkada 6487'ye kaymış (perde örterken), final #fiyat top=168 / reduce fade ara-kare opacity 0.28 / tekrar→yok / ?intro=1→zorla / konsol temiz) → nav → **AKT1** hero (rötuşlu) → **AKT2 🌑 KARANLIK PERDE** `.act-problem#geo` (problem; `.teach`'i yuttu) → **AKT3** döngü (4 fblock "01·Ölç…04·Kanıtla" + data-reveal) → **AKT4** kanıt (`.demo` + trustband demo'nun arkasına) → **AKT5** fiyat+SSS (dokunulmadı) → **AKT6 🌑 FINAL CALL** `.act-final#basla` ("KARANLIKTA KALMA. / GÖRÜNÜR OL." kolosal iki-ton + TEK CTA "Ücretsiz tara" — pastel `.cta`'nın yerine) → footer (değişmedi).

**Mekanik — YENİ `public/scrolly.js` (86 satır, defer, kütüphanesiz/CSP):** `[data-reveal]` (IO tek atış → `.is-in`) + `[data-scrub]` (tek passive listener + rAF → `--p` kuantalı + `data-stage`; eşikler HTML'de `data-stage-at="0.18,0.42,0.68"`; offsetTop önbellekli + IO aktiflik kapısı; tek tüketici AKT2). Reduce-motion/IO'suz → kısa devre (her şey son hâl). Init'te `okami-tour-seen` localStorage temizliği. **Progressive enhancement kuralı mimaride:** çıplak CSS varsayılanı DAİMA görünür; gizli-başlangıç/pin YALNIZ `html.js` ∧ `no-preference` altında (AKT2 `height:300vh`+sticky yalnız orada; mobil 240vh; JS'siz/reduce'ta doğal yükseklik — CDP ile doğrulandı: actH 2700→756).

**★ AKT2 zemini (07-11 kullanıcı düzeltmesi 5, İKİ AŞAMA):** (a) "bu arkaplanı sevmedim — herodaki arkaplanın devamı olsun" → kil-nehir SVG'si (`.np-river`+`--river-*`) ve `.np-sky` overlay söküldü, zemin hero manzarası yapıldı. (b) "a öyle değil — birleştir, sis kalksın, TEPELER ve DERENİN devamı olsun" → sayfa-tekrarı yerine **GERÇEK devam görselleri üretildi (higgsfield boru hattı):** `hero-landscape(-night).webp` → **outpaint 9:16** (1536×2752; kaynak yeniden çizildiği için piksel-birebir korunmaz — dere hizası eşleşen satırdan dilim: y=1790, merkez ~%48/genişlik ~%15 = hero alt kenarıyla eş) → 1536×962 dilim → **bytedance 4K upscale** → **`img/hero-landscape-cont.webp` (2560×1606, 84KB) + `-cont-night.webp` (82KB)**. Palet ölçüldü: çim `#4d9c58`↔`#569b5e`, dere `#b0ebee`↔`#b1ebec` — pratikte birebir. CSS: **`.hero::after` alt sisi (açık+koyu) KALDIRILDI**; `.np-stage` bg = cont `top center/100% auto` + çim dolgu (gece `#06333c`), `≤900px`→`cover`; AKT2 üst sisi yerine **straddling BLUR şeridi** (`overflow:visible` + `::before top:-16 h:32 blur(5px) mask'li` — iki yanı yumuşatır, renk çalmaz; blur yoksa ham dikiş de temiz). **(g) "karanlık yıldızlı olsun + herodaki kurt orada olsun, kaydıra kaydıra dönsün" → GECE + 3B KURT SAHNESİ (AKTİF SON HÂL):** AKT2 iki temada da sabit "Okami gecesi"ne döndü (`.act-problem` gece var-seti: lacivert gradyan + yıldız field + ay halesi + BEYAZ metin + gece gölgeleri; `.np-sky` markup'a geri geldi) ve **uyuyan 3B kurt motoru DİRİLDİ:** `<canvas id="wolf" class="np-wolf">` (`clamp` ~340×430) np-copy'de kicker'ın üstünde; landing.js kurt bloğu **scroll-sürümlü modele** çevrildi — `--p` (scrolly yazar, `act.style`'dan ucuz okunur) → hedef açı `ANG0 + p·4π` (pin boyunca 2 TAM TUR) + `dragOff` tut-çevir ofseti üstüne biner; hedefe yumuşak yaklaşır (`ang+=(hedef-ang)*.14`), oturunca rAF kendi durur; `scroll→kick()` passive; eski otomatik-spin/atalet kaldırıldı; `F=CW*1.5` (1.7 kırpıyordu — tepe sığdı); stage alt payı 6vh. `wolf-model.obj` (230KB) yeniden AKTİF. CDP: s0↔s2 karelerinde kurt farklı açıda (p=0.55), konsol temiz. **+ ASTRONOT DERSİ (scrollytelling.ai incelemesi, kullanıcı işaret etti):** site = AI no-code scrollytelling kurucusu; kendi landing'i scroll-scrub roket fırlatması → yörünge → **astronotun uzaktan kameraya dev gibi YAKLAŞMASI** (dolly-in; metin/kartlar figürün üstünde yüzer) → sakin fiyat bölgesi. Bizde uygulandı: `.np-wolf` CSS `transform:scale(calc(.52+var(--p)*.95)) translateY(calc(var(--p)*46px))` (origin 50% 82%, will-change; html.js∧no-preference gate) — **kurt uzaktan başlar, kaydırdıkça hem döner hem yaklaşır** (0.52x→1.47x + 46px süzülme); kicker/steps z-1 (metin kurdun üstünde, astronot deseni). CDP: s0 küçük-uzak ↔ s2 büyük-yakın+dönmüş doğrulandı. **(f) — PARK (kullanıcı: "arka planı kaldır, herodaki sisi geri getir, ben bir şeyler düşüneceğim"):** AKT2 zemini NÖTR hâle döndü — manzara-devamı tamamen kaldırıldı (stage zemin = `--pn-bg` tema gradyanı), **hero alt sisi (`.hero::after` açık+koyu) GERİ GELDİ**, AKT2 üst/alt kenarlar yumuşak sise döndü (blur şeridi + overflow:visible kalktı), beyaz-metin override'ı kalktı (çayıra özeldi; açık gökte okunmazdı — metin tema varsayılanında: gündüz espresso/gece beyaz). Sinema-kartı reveal DURUYOR. **+ hero↔AKT2 arasına BÜYÜK boşluk** (kullanıcı isteği): `.act-problem{margin-top:clamp(220px,42vh,480px)}` ("biraz daha fazla" ayarı) — 1440×900'de ~378px sayfa-zemini nefes alanı, iki sis birbirine değmez. Üretilen 3 asset diskte hazır: `hero-landscape-cont{,-night,-dusk}.webp` — kullanıcı yeni fikirle gelince kullanılabilir. **(e) — GERİ ALINDI (kullanıcı "geri al", aynı gün): gün-batımı/karartma denemesi.** Deneme: açık temanın AKT2 zemini `hero-landscape-cont-dusk.webp` (58KB, 2560×1710) oldu — cont-day dilimi nano_banana i2i ile "üst kenar gün ışığı aynen + aşağı indikçe alacakaranlık + dipte yıldızlı siyaha yakın gece, dere soluk parlar" promptuyla karartıldı + 4K-upscale; dikiş tonları ölçüldü (çim `#5aa262`, dere `#afe9ea` — hero ile uyumlu), dolgu `#010101`. **Anlatı görselleşti: hero=gün ışığı/görünürlük → AKT2'de dünya kararır = "AI seni anmıyorsa YOKSUN."** Beyaz metin + koyu hale bu zeminde ideal. **SON DURUM: açık tema DÜZ GÜNDÜZ devamı `cont.webp`'ye geri döndü** (dusk asset'i diskte alternatif olarak duruyor); koyu tema `-cont-night` ile devam. **(d) "yazılar nasıl olsa acaba" → SİNEMA KARTI reveal:** hayalet/iz satırları (resting .13 + iz .42) açık manzarada bulanık duruyordu → kurgu değişti: satırlar `.np-steps`>3×`.np-step` (s1:l1 · s2:l2 · s3:l3+close), enhanced'da `grid-area:1/1` üst üste — **sahnede aynı anda TEK ifade**, aktif adım alttan girer, önceki YUKARI süzülüp tamamen çekilir (stage0→s1·1→s2·2-3→s3; close stage3'te gecikmeli). Fallback: normal akış, hepsi görünür. **(c) "siyah yazıları beyaz yap" → AKT2 metinleri iki temada da BEYAZ:** `.act-problem` scoped var override (beyaz set + mercan `#f2794a` vurgular + KOYU hale `--pn-txtsh` — açık dere/çim üstünde taşır; yalnız AKT2, AKT0 gündüz göğünde beyaz okunmazdı; koyu blok daha özgül → kendi değerleri korunur). CDP: dikiş görünmez, dere hero'dan AKT2'ye kesintisiz akıyor (açık/gece/mobil). **Not: AKT6 kullanıcı oturumunda ayrıca "ürün-kolajı" düzenine evrildi** (`.nf-shell` iki kolon, `background:var(--bg)`) — kullanıcının işi, dokunulmadı.
**Perdeler (★ 07-11 kullanıcı düzeltmesi 3: "gece olan kısımlar gündüz olsun") — TEMA-DUYARLI, saf CSS (yeni asset YOK):** `.act-night` (sınıf adı tarihsel) artık TEK kaynaklı `--pn-*` değişken setiyle iki sahne taşır: **açık tema → "Okami GÜNDÜZÜ"** (açık gök gradyanı + radial-gradient GÜNEŞ halesi + kil BULUT döşemesi; metin espresso `#241a12`, büyük vurgu `#bf4d24` ≥3:1, küçük vurgu `#993a17` ≥4.5:1, sönük satır rgba(36,26,18,.58) = gecedeki .34 beyazla algısal parite) · **koyu tema → "Okami GECESİ"** (orijinal: lacivert + ay + yıldız + mercan `#f2794a`). Bileşen kuralları YALNIZ var() okur (`--pn-bg/line/ink/dim/body/soft/hot/hot-deep/sep/field/halo-a/halo-b`); `[data-theme=dark] .act-night` değişkenleri değiştirir. Güneş/ay `--p` ile parlar, bulut/yıldız alanı parallax. **Kenarlar (kullanıcı düzeltmesi 4: "iki kısım smooth olmalı"): sert kesim + mor ufuk KALDIRILDI → perde üst/alt kenarları YUMUŞAK SİS** (`.act-problem::before/::after` + `.act-final::before` → `var(--bg)`'den erir, hero alt-fade/footer üst-sis kalıbıyla aynı; AKT6 altı "şafak şeridi" zaten vardı) — iki temada da dikişsiz (CDP 4 dikiş karesiyle doğrulandı). Kolosal tipografi: `clamp(46px,10.5vw,132px)` Bricolage w800; **Türkçe güvenlik: metinler HTML'de hazır büyük harf (text-transform YOK), reveal'lar translateY+opacity (clip YOK — Ö/Ü şapkaları kırpılmaz)**.

**Katlanan onarımlar (07-09 critique):** ✅ **P0** gündüz hero beyaz-metin (1.39:1) → tema-bazlı: gündüz espresso `#241a12` (~12:1) + `.g` `#bf4d24` (~3.5:1), gece beyaz `[data-theme=dark]`'ta · ✅ **P1** `.hb-ghost` koyu-modda saydam hap · ✅ **P1** `.cta` koyu-mod adası → kökten (bölüm gece perdesi oldu) · ✅ **P2** trustband Grok/Copilot `#1d1d1f`→`currentColor`.

**SİLİNENLER:** `.tour` bölümü + CSS + `tour.js` + `tour-gate.js` (DOSYALAR) + `?tour` mekanizması · `.teach#geo` (4 kartın fikri AKT2 copy'sine eridi; id=geo AKT2'ye devredildi) · `.cta` + `.warn-word` (CSS+JS) · landing.js warn-word bloğu. `scene-finale.webp` kullanım dışı (diskte). Kalıntı grep temiz.

**DOĞRULAMA:** 848 test / 0 fail + node --check ✓ · **CDP screenshot matrisi 22+2 kare** (bağımlılıksız sürücü: Chrome headless + Node 24 yerleşik WebSocket, `scratchpad/shoot.mjs`): açık/koyu × 1440/390 × tüm aktlar + reduce-motion + no-JS simülasyonu (html.js söküldü) + `?tour=1` kalıntısız · konsol hataları YOK · kontrast hesapları geçer. **İKİ TUZAK DERSİ:** (1) port 3000'de ESKİ sunucu süreci (boot-cache'li) servis ediyordu → ilk matris eski sayfayı çekti; `lsof` + kill + taze `node server.js` şart (curl'ün 200 demesi taze demek DEĞİL — içerik grep'le doğrula). (2) CDP'de teleport-scroll + `loading=lazy` görseller offset kaydırır → dibe-kadar-kaydır + TAZE offset ölç + reveal için ≥1.4s bekle (13-akt6-dark "boş" görünmüştü — betik artefaktıydı, yeniden çekimde doğrulandı).

**Takip (2026-07-11) — HERO NEHRİ → AKT2 DEVAMI:** Kullanıcının ekran görüntüsüyle gösterdiği dikiş düzeltildi. Hero'nun merkezde alt kenardan çıkan kil nehri artık `.act-problem` içinde `.np-river` responsive SVG katmanıyla sürer: aynı S-rotayı paylaşan **koyu kıyı + açık kıyı + su + ince akıntı** stroke'ları, üst sisin içinden girer ve alt sis/maskede çözülür. Renkler `.act-night` tema değişkenlerinden gelir (açık=gündüz yeşil kıyı/açık su; koyu=gece koyu kıyı/mavi su); `--p` yalnız reduced-motion kapalıyken nehri 24px kaydırır ve akıntı dash'ini ilerletir. Metin `z-index:3` ile daima nehrin üstünde, mobilde nehir opaklığı/genişliği düşürülür. Yeni raster asset yok; mevcut hero varlıkları değişmedi.

**Takip (2026-07-11) — AKT6 FINAL CTA REFERANS KOMPOZİSYONU:** Kullanıcının verdiği otonom-workflow CTA referansındaki yapı Okami'ye uyarlandı. `.act-final#basla` artık gök/perde değil, `var(--bg)` üstünde **sola hizalı mesaj + sağda iki kolon gerçek ürün ekranı** düzeni: `panel-overview/content/visibility/competitors/setup.webp` kırpılmış 8px paneller olarak kullanılır; yatay+dikey fade ile kenarlarda zemine çözülür. Başlık sentence-case ve `clamp(48px,5.4vw,82px)`, tek `data-scan` CTA 8px solid marka düğmesi; `#basla`, reveal ve tarama modalı kontratları korundu. Koyu temada panel parlaklığı düşer; ≤960px tek kolon, ≤620px CTA tam genişlik ve üçüncü sağ panel gizli. Yeni asset/dependency yok; `scene-finale.webp` hâlâ kullanım dışı.

**Takip (2026-07-12) — AKT2 = KURT FİLM SAHNESİ (Higgsfield 4K → scroll-scrub; kullanıcı: "higgsfieldden kurt ile ilgili benzer bir şey yap video üret 4k" → "bağla"):** Astronot deseni artık GERÇEK video scrub'ı. **Üretim zinciri:** `hero-landscape-night` medyası → nano_banana i2i keyframe (uluyan terrakota low-poly kil kurt ön tepede + dolunay + yıldızlı lacivert gece; hero manzara diliyle) → `kling3_0_turbo` 5sn `start_image` dolly-in ("slow cinematic dolly-in, kurt poz tutar, yıldız parıltısı, kesme yok") → bytedance `upscale_video` 4K → **`public/img/wolf-night-4k.mp4` 3780×2160 30fps 14.7MB (MASTER — sayfada referanssız)** → ffmpeg türev **`wolf-night-scrub.mp4` 1920×1098 `-g 4` (4 karede bir keyframe = akıcı seek) sessiz +faststart 2.6MB** + ilk-kare poster **`wolf-night-poster.webp`** 48KB. **Bağlama:** `.np-stage`'e `<video id=npFilm muted playsinline preload=metadata poster=…>` + `.np-scrim` okunurluk karartması; `#wolf` canvas HTML'den ÇIKTI → **3B kurt motoru yine guard'lı UYUYOR** (obj + hero uyuyan kurt yerinde). landing.js YENİ film-scrub bloğu: `--p`→`hedef=p·(süre−0.06)`, `cur` lerp .22, **seek kuyruğu** (`seeking` bayrağı; `seeked`→sıradaki), kare-altı eşik (1/45sn), IO `rootMargin:100%`'de `preload=auto`+`load()` (2.6MB pin'den önce tamponlanır). **YARIŞ TUZAĞI (CDP yakaladı):** ani sıçramada scrolly `--p`'yi 1 kare GEÇ yazar (IO kapısı async) → döngü eski değeri okuyup uyudu (p=.98'de film 3.44sn'de kaldı); çözüm **`MutationObserver(style)`** — her `--p` yazımı motoru uyandırır; sonrası birebir izleme (p=.35→1.70 · .70→3.43 · .98→4.84sn). **SİNEMA KOMPOZİSYONU (≥681px):** video kadrajı ay üst-ORTA + kurt SAĞ → ortalı metin aya biniyordu (mercan kicker beyaz ay üstünde okunmuyordu) → `.np-copy` SOLA (`justify-items:start` + `max-width:min(48vw,660px)` + steps `justify-self:start` + scrim ağırlığı `at 34%`); mobil ortalı kaldı + `.np-film{object-position:70%}` (portre kırpımda kurt kadrajda). Reduce/JS'siz: video hiç oynamaz → poster (geniş plan) durur; statik düzen de sol-blok, ay temiz. Doğrulama: `shoot-film.mjs` masa/mobil 4'er scrub karesi + reduce + konsol temiz + 848 test 0 fail. CSS yıldız/ay (np-sky) video yüklenene dek zemin.

**Takip 2 (2026-07-12) — FİLM v2: SADE BOŞLUK + KURT OYNUYOR (kullanıcı: "kurt kalsın ama ay olmasın tepeler falanda olmasın" → "ve kurt animasyonu farklı olsun"):** Sahne soyuldu + kurt artık poz tutmuyor, PERFORME EDİYOR. Yeni zincir: v1 keyframe'den i2i "yalnız kurdu koru, ay/tepe/ağaç/dere/toplar KALKSIN → lacivert yıldızlı BOŞLUK + pençe altı hafif gölge" (job `32e9bc66`) → ikinci i2i poz değişimi "aynı kurt, baş DÜZ, ağız kapalı, tetikte" (job `4bd9a290`) → kling3.0 5sn: **kurt sakin başlar → başını atar → ~1.5sn ağız açılır → ~2.8sn TAM ULUMA → gururlu final** + yavaş dolly-in (job `e6a93ca6`) → bytedance 4K (job `e02fb463`). Scrub eşleşmesi: **uluma zirvesi p≈0.6-0.75 = "YOKSUN." kartıyla aynı an** (CDP p70 karesinde doğrulandı — dramatik tepe metnin tepesiyle çakışıyor). Dosyalar yerinde değişti (HTML/JS DEĞİŞMEDİ): 4K master 14.66MB · **scrub 1.45MB** (sade sahne daha iyi sıkışır) · poster 18KB (ilk kare = tetikte kurt). CSS: `.act-problem .np-sky::after{background:none}` — video-öncesi CSS zeminindeki AY HALESİ de kalktı (iki tema). Yarıda bırakılan ara-üretim (kullanıcı upscale sırasında yön değiştirdi): poz-tutan aysız video `fda842dd` + 4K'sı `8277c0a6` — indirilmedi, kullanılmadı. Doğrulama: CDP masa/mobil/reduce yeniden — scrub birebir (p=.98→4.84sn), konsol temiz, 848 test 0 fail.

**Takip 3 (2026-07-12) — FİLM v3 + REDUCE-MOTION POLİTİKA DEĞİŞİMİ (kullanıcı: "animasyonu yok kurdun ve yakınlaşmıyor; en sonda yakınlaşınca tüm yeri kaplamalı ve kullanıcıya bakmalı"):** İki kök iş. **(1) KÖK NEDEN — kullanıcı filmi HİÇ GÖREMİYORDU:** Mac'inde Reduce Motion AÇIK ([[user-reduce-motion]]); pin+scrub+film `no-preference` kapısındaydı → onda perde statik poster olarak duruyordu ("animasyonu yok" şikâyetinin gerçek sebebi). **KARAR: scroll-orantılı scrub OTONOM animasyon DEĞİLDİR** (kaydırınca işler, durunca durar) → pin + kart koreografisi + film scrub `html.js` altında HERKESE açıldı; reduce yalnız GEÇİŞ animasyonlarını kapatır (`.np-step/.np-close` `transition`'ları no-preference bloğunda kaldı → reduce'ta kart değişimi ANLIK; `[data-reveal]` reduce'ta yine anında-son-hâl). Kod: scrolly.js reduce yolu artık yalnız reveal'ları finalize eder, scrub motoru IO'lu herkeste koşar; landing.js film bloğundaki reduce guard kalktı; index.html pin/koreografi media-kapısından çıktı (transition'lar hariç); JS'siz katman DEĞİŞMEDİ (tam statik içerik). CDP reduce emülasyonu artık scrub'ı DOĞRULUYOR: reduce@p70 → `--p:0.70, stage:3, t:3.43sn` ✓. **(2) FİLM v3 — FİNAL: KURT TÜM KADRAJI KAPLAR + KULLANICIYA BAKAR:** bitiş keyframe'i üretildi (i2i `f6551240`: yüz kadrajı doldurur, gözler lensde) → kling3.0'a `end_image` verildi ama **desteklenmiyor** (adjustments role'ü start_image'a zorladı, ikinci medya düştü) → prompt-only start_image yine de teslim etti (job `467fe9b8`): geniş tetikte açılış → dolly boyunca yaklaşma + kısa uluma → başını indirip KAMERAYA döner → **son kare: yüz tüm kadraj, birebir göz teması** → bytedance 4K (job `3aad83b5`). Dosyalar yerinde değişti: 4K 14.5MB · scrub 1.66MB · poster 17.9KB. **Mobil kadraj takibi:** `object-position:calc(72% - var(--p)*22%)` — başta kurt sağda, finalde yüz ortada (kırpımdan çıkmaz). Doğrulama: CDP masa/mobil/reduce (p98'de yüz ekranı kaplıyor, metin scrim+gölgeyle okunur) + konsol temiz + 848 test 0 fail.

**Takip 4 (2026-07-12) — SAYFADA 4K (kullanıcı: "4k yap bunu"):** film artık ÇİFT KAYNAK. Yeni **`wolf-night-scrub-4k.mp4`** (3780×2160 native, `-g 4` `crf 24` `-an` `+faststart`, **5.45MB** — sade sahne sağ olsun) + poster 2560w'ye yükseldi (27KB). landing.js film bloğu başında seçim: `innerWidth×devicePixelRatio ≥ 2200` → `v.src` 4K türeve döner (retina 1440 masaüstü ≈2880 cihaz-px → 4K; telefon 390×3=1170 ve 1080p ekran 1920×1 → 1080p türevde kalır, boşa ~5.5MB inmez). HTML'deki varsayılan `src` 1080p (JS'siz/no-IO güvenli taban). CDP: dsf=2 → `currentSrc=scrub-4k`, `videoWidth 3780`, scrub izliyor (t=4.77@p.97) · dsf=1 → 1080p kalıyor ✓. 848 test 0 fail.

**Takip 5 (2026-07-12) — SİS DİKİŞLERİ SMOOTHSTEP (kullanıcı ekran görüntüsüyle: "şu kısımlar daha smooth olsun"):** Sorun: 90-150px'lik DÜZ (iki-duraklı) rampalar — beyaz sayfa→lacivert gece geçişinde algısal sert kenar bandı (Mach bandı). Çözüm: üç sis de ~2-2.5x uzadı + **smoothstep-eğrili çok-duraklı gradyan**: `.hero::after` 150px→`clamp(220px,30vh,320px)` (8 durak; koyu tema varyantı aynı eğri) · `.act-problem::before` →`clamp(220px,30vh,420px)` · `::after` →`clamp(190px,26vh,360px)` — ikisi `color-mix(in srgb, var(--bg) X%, transparent)` duraklarıyla (93/79/58/36/18/6), color-mix'siz tarayıcıya bir üst satır düz gradyan fallback. Yan kazanım: perde çıkışında kurdun çenesi beyaza SÜZÜLEREK eriyor (sinematik dissolve). CDP 3 dikiş karesi (hero-altı / giriş / çıkış) doğrulandı; 848 test 0 fail.

**Takip 6 (2026-07-12) — ALACAKARANLIK KÖPRÜSÜ (kullanıcı: "şu ikisi arasındaki geçiş nasıl daha güzel olur" → AskUserQuestion → "sıra sıra deneyelim üçünü de"):** Teşhis: dikiş artık pürüzsüzdü ama boşluk BOŞTU — hikâye anlatmıyordu. Hero↔AKT2 arası `margin-top` GERÇEK elemana dönüştü: **`<div class="dusk-bridge">`** (aynı `clamp(220px,42vh,480px)` yükseklik; `.act-problem{margin-top:0}`; scrolly offsetleri `measure()` load'da tazelendiği için etkilenmez). Üç anlatı katmanı (üçü de bağımsız sökülebilir): **(1) Gün-batımı fısıltısı** — beyazın ortasında şeftali/gül bandı + altında serin lavanta izi (mercan ailesinden rgba .05-.09; koyu temada "kor közü" varyantı `[data-theme=dark]`) → "güneş Google'ın üzerinde batıyor". **(2) Kurt ayak izleri** — `.paw-trail` inline SVG (8 iz: pad elips + 4 parmak; derenin bittiği noktadan çıkıp filmdeki kurdun beklediği sağa S-kıvrımıyla iner; aşağı indikçe opaklık .22→.8 + hafif büyür + rotasyon artar; `fill:currentColor` → açık temada kil-espresso rgba(74,52,40,.34), koyu temada açık iz rgba(238,241,248,.26)) → herodaki uyuyan kurtla filmdeki kurdu BAĞLAR: "kurt geceye yürüdü, onu takip ediyorsun". **(3) Erken yıldızlar** — `.dusk-bridge::after` alt %58'e 3 katman radial-gradient nokta, `mask-image` ile alta doğru yoğunlaşır; açık temada serin arduvaz "gündüz yıldızları" (`--early-star` rgba(96,110,145,.5)), koyu temada beyaz/leylak. CDP: köprü karesi açık+koyu doğrulandı (bir ara betikte template-interpolasyon hatası scroll'u sessizce iptal etti — kareler sayfa tepesinden çıkınca yakalandı; `${}` içine string-literal gömme tuzağı). 848 test 0 fail. **SONUÇ (kullanıcı kararları, üç tur): "kurt ayak izleri kötü, 1'i deneyelim" → izler+yıldızlar söküldü; "diğerini yapalım" → katman 3 (erken yıldızlar) GERİ; "bir şey yokki" → v2 GÜÇLENDİRME: ilk alfalar retina'da görünmüyordu — batım bandı fiziksel sıraya döndü (üstte leylak .11 → gül .15 → gecenin dibinde köz .17 + sönüş kuyruğu) ve yıldızlar büyüdü/yoğunlaştı/erken başladı (2px'e kadar, 4 katman, height %78, mask %45'ten). Doğrulama artık dsf=2 (retina) karelerle. Nihai köprü = güçlü batım bandı + erken yıldızlar; kurt izleri KALICI ELENDİ** (paw-trail grep 0). Açık+koyu retina kare + 848 test 0 fail.

**Takip 7 (2026-07-12) — GECE KÖPRÜSÜ v3, NİHAİ (kullanıcı: "istediğim gibi olmadı — herodan itibaren yavaşça kararsın, yıldız noktaları gözüksün, şu sis olmasın, yeşilden geceye DOĞAL geçiş"):** Beyaz-boşluk + batım-bandı + sis konsepti KÖKTEN GİTTİ. Yeni yapı, tek kesintisiz kararma: **(1) `.hero::after` = akşam çöküşü** — beyaz sis yerine `clamp(360px,50vh,580px)` koyu gradyan manzaranın ÜSTÜNE iner (transparent → .05/.16/.38/.66/.9 → **#0a0f1e**): tepeler önce loşlaşır, hero'nun dibinde tam gece; koyu-tema override'ı silindi (kararma iki temada aynı geceye iner). **(2) `.dusk-bridge` = yıldızlı gece gövdesi** — `#0a0f1e → #0c1322(50%) → #0a0f1e` (İKİ UÇ birebir komşu rengi: üst=hero::after sonu, alt=AKT2 `--pn-bg` başı → sıfır dikiş) + `::after` 4-katman beyaz/leylak yıldız (1-1.6px), mask `rgba(0,0,0,.3)→#000 70%` → yıldızlar karanlıkla birlikte çoğalır; eski şeftali/leylak bantları ve arduvaz "gündüz yıldızları" SİLİNDİ. **(3) `.act-problem::before` (beyaz giriş sisi) KALDIRILDI** — köprü gecesi perdenin gecesine doğrudan oturur; alt sis (::after, geceden aydınlık features'a çıkış) duruyor. Retina (dsf=2) açık+koyu kareler: yeşil→loş→gece→yıldız→perde akışı dikişsiz; 848 test 0 fail. **+ v3.1 RENK-UYUM DÜZELTMESİ (kullanıcı: "renklerde uyuşmadı"):** iki kusur — (a) kararan manzara YEŞİLİMSİ siyaha inerken köprü LACİVERT başlıyordu + manzara görüntü kenarında tam yutulmadan bitiyordu (kalıntı doku çizgisi); (b) film üst kenarının gök tonu köprüyle piksel-birebir değildi. Çözüm: hero::after yeşil-tonlu karanlıkta TAMAMLANIR (**#0b1418**, %90'da solid — kenardan önce tam yutulma), köprü `#0b1418→#0a101d(45%)→#0a0f1e` (hue dönüşü TAM-OPAK alanda, görünmez) ve AKT2'ye **GECE TÜLÜ** `::before` geri geldi (beyaz değil koyu: `#0a0f1e→şeffaf`, clamp(110px,16vh,200px) — film kenarını yutar). Retina açık+koyu yeniden doğrulandı; 848 test 0 fail. **+ v3.2 ARAZİ DEVAMI (kullanıcı: "şu ekranın sonuna kadar tepeler ve vadi devam etsin"):** kararma artık manzarayı YUTMAZ — hero::after `.55`'te devreder (solid'e ulaşmaz), tepeler+dere köprüde **GERÇEK manzara-devamı görselleriyle** sürer: `.dusk-bridge` background = koyu overlay (.55→.72→.92→#0a0f1e %94) + **`hero-landscape-cont.webp`** (koyu temada `-cont-night.webp`) `top center/100% auto` (mobil `cover`) — PARK'taki outpaint asset'leri (dere-hizalı butt-joint) NİHAYET AKTİF. Yıldız mask'i araziye saygılı (%30'dan sonra belirir). Eklem dikişi ÜÇ deneme: (1) STRADDLING BLUR şeridi — bulanık bant çizgi gibi okundu, ELENDİ; (2) yumuşak gölge bandı — iyileştirdi ama kullanıcı yakın çekimde geometri farkını yakaladı ("bu kısım olmadı": dere genişliği/kıyı kıvrımı atlıyor, ton basamağı); (3) **ÇAPRAZ-ERİME (v3.3→v3.4 NİHAİ)** — devam görseli+overlay `::before`'da, `top:-60px` hero üstüne biner, eğrili mask sınırda %100'e ulaşır. Üç incelik ("şu çizgi olmamalı" turlarında ölçümle bulundu — göz kararı yetmedi, **screenshot'tan kolon-piksel dökümü** alındı): **(a)** mask eleman sınırından İÇERİ taşarsa altında düz taban sızar → çizgi; mask sınırda tam #000 bitmeli. **(b)** overlay maskeli katmanın İÇİNDE → kompozit β·devam+(1-β)·hero; iki taraf eş koyulukta (.5-.55) tutulunca karışım düz. **(c) KÖK NEDEN (z-stacking!):** `hero::after` z-index:1, `bridge::before` z0 — root stacking context'te z1 > z0 olduğundan hero'nun akşam gradyanı bindirme bölgesinde köprü katmanının ÜSTÜNE binip İKİNCİ KEZ karartıyordu (ölçüm: sınır üstü 25,46,36 → altı 46,81,55 sıçraması); çözüm `.dusk-bridge{z-index:1}` (DOM-sonra + eş z → köprü kazanır). Sonrası ölçümle DÜZ: 47,81,56→46,80,56 sınırda sürekli. Retina yakın-çekim açık+koyu dikiş SIFIR; 848 test 0 fail.

**Takip 8 (2026-07-12) — PERDE ÇIKIŞI ↔ FEATURES BOŞLUĞU (kullanıcı: "kurt ve ölç falan yazısı arasında büyük bir boşluk olabilir mi?"):** `.features{margin-top:clamp(300px,52vh,640px)}` — kurt beyaza eridikten sonra "TEK DÖNGÜ / Ölç·optimize et·kanıtla" başlığından önce büyük nefes alanı ("o kısmı uzatır mısın daha fazla" ayarıyla 36vh→52vh). Retina kare doğrulandı; 848 test 0 fail. **+ ÇIKIŞ SİSİ İNCELDİ (kullanıcı: "kurt ağzı yarıda kesiliyormuş gibi" → "hala kesiliyor", iki tur):** `.act-problem::after` `26vh→19vh→**10vh**` (clamp 80-150px) — kök teşhis: sis pin sonunda filmin SON KARESİNİN içine taşıyordu (kurt yüzü ekrandayken çene beyaza gömülüyordu). 10vh = yalnız video alt kenarını gizleyen ince şerit; **pin sonunda yüz BÜTÜN** (kare doğrulandı: ağız+çene tam), beyaz erime yalnız kaydırıp geçerken son şeritte. Smoothstep duraklar aynı. Retina pin-sonu + çıkış-ortası kareleri ✓.

**Takip 9 (2026-07-12) — KURT PİSTİ UZADI (kullanıcı: "kurt kısmını uzatır mısın"):** `html.js .act-problem` `300vh→420vh` (mobil `240→330vh`) — film %40 daha yavaş scrub'lanır, kurt sahnede daha uzun; `data-stage-at` eşikleri ve `--p`→currentTime haritası ORANSAL olduğundan kurgu değişmedi (CDP: p35→1.70sn · p70→3.43 · p98→4.84 birebir; masa+mobil+reduce ✓, konsol temiz). 848 test 0 fail.

**KALAN (bu iş sonrası):** landing.js uyuyan blokları + ölü CSS temizliği (ayrı iş; liste §21 brain'de) · head paketi (JSON-LD @graph + meta/OG — hâlâ açık) · yeni frontend-smoke landing kontratı · gece mp4 sıkıştırma · 4K master (14.5MB) sayfada referanssız — deploy boyutu dert olursa repo dışına alınabilir · lokal sunucu bende açık bırakıldı (localhost:3000, taze cache — kullanıcı testi için).

## 23) 2026-07-25…26 — ★★ HERO TAM YENİDEN TASARIMI (referans-esinli → kil → scrollytelling) + KARANLIK TEMA KALDIRILDI

> Kullanıcı 4 referans ekran görüntüsüyle açtı (Vev · Slack · Stripe · Clay) + "higgsfield üzerinden bir video yaratacağım ve hero için kullanacağız ya da sen video yaratırsın". Oturum boyunca ~20 tur görsel iterasyon; her tur kullanıcının ekran görüntüsüyle geldi. **Hiçbir şey commit EDİLMEDİ — tamamı working-tree.**

### 23.1 Referans okuması + kompozisyon kararı
Dört referansın ortak DNA'sı: sinematik tam-genişlik görsel + kolosal display başlık + kısa lede + **TAM 2 CTA** + kıvrım çizgisinde şerit. AskUserQuestion (ASCII önizlemeli) → kullanıcı **"tam-ekran sinema"** + **"İlk ışık"** seçti. **Perde zıtlığı bilinçli kuruldu:** AKT0 ortalı-saf-tipografi · AKT1 asimetrik-sinematik · AKT2 soğuk-gece-yakın-plan (aynı kurt, üç an — hero AKT2'yi tekrar etmiyor).

**İMZA:** eski `.trustband` hero'nun dibine taşındı (`.hero-strip`) — dört referansın da "Trusted by" müşteri-logosu duvarı koyduğu yere **ölçtüğümüz 6 motor** kondu (sahte sosyal kanıt yok). Perplexity logosu `#20808d`→`#3fb9c7` (koyu zeminde okunur).

**Kaldırılan kopya:** uydurma "YENİ" duyuru hapı + eyebrow (metni motor şeridiyle çakışıyordu) · lede'den motor isimleri (şerit zaten sayıyor) · `.hero-trust` satırı CTA'nın ALTINA geri geldi.

### 23.2 Görsel yön: 3 tur pivot (fotogerçekçi → kil → stilize illüstrasyon)
1. **"İLK IŞIK"** (07-25): nano_banana_pro keyframe (2 varyant; koyu gök=nav güvenli, sol-alt near-black=başlık güvenli olan seçildi) → kling3_0 `4k` i2v → ffmpeg **ping-pong** dikişsiz loop. Prompt kurdun kameraya dönmesini AÇIKÇA yasakladı (o an AKT2'nin). Kling'in "IN THE DARK" preset önerisi REDDEDİLDİ (kilitli kadraj gerekiyordu).
2. **"KİL SABAHI"** (kullanıcı: "arkaplan videosu clay olsun mavimsi gökyüzü pastelboya ile boyanmış yerler"): mevcut `hero-landscape-rich.webp` **media_upload ile REFERANS** verildi → stil kilidi.
3. **STİLİZE 3B İLLÜSTRASYON** (kullanıcı Clay.com hero'sunu paylaşıp "görsellik şuna daha yakın olsun"): "daha clay"i makro-plastisin diye okumak YANLIŞ çıktı. Doğru dil: **DOF/bokeh YOK (her şey keskin)** · çimde benekli flok/gren · canlı camgöbeği gök + airbrush bulut · pürüzsüz sade tepeler · seyrek küçük KONİ ağaçlar · düz-eşit ışık. (Rakip görseli i2i referansı olarak VERİLMEDİ; yalnız stil tarifi.)

**Kil üretiminde 4 tuzak (tekrar düşme):** (a) pürüzsüz KENDİ çıktını referans verirsen doku değişmez → dokusu güçlü ORİJİNAL varlığı ver; (b) "masaüstü set" dersen masa+oda kadraja girer; (c) **"üst yarı/alt yarı" DEME** — model kadrajı ikiye bölüp ortada görünür yatay DİKİŞ bırakır ve bu referans zincirine bulaşır → "tek sürekli yamaç, hiçbir yerde dikiş yok"; (d) özne alt banda taşarsa metinle çakışır → "özne yukarıda+küçük, alt bant baştan sona bomboş".

### 23.3 "gif olsun" = KARE ADIMLAMA (format değil)
Kullanıcı "daha clay olsun ve gif olsun" dedi. İki istek TEK teknik karara çıkıyor: gerçek claymation **ikilemeli çekilir** → türev `fps=12`. 24fps akıcılık CG hissi veriyordu. **Literal GIF KULLANILMADI, sayıyla gerekçelendirildi:** aynı klip GIF olarak (yarı çözünürlükte) **12MB** vs 12fps mp4 **2.5MB**; ayrıca 256 renk (pastel gökte bantlanma) ve **oynatma konumu kontrol edilemez → scroll-scrub imkânsız**.

### 23.4 SCROLLYTELLING (kullanıcı: "arka plan kurt animasyonu scrollytelling olsun")
AKT2/AKT3 deseninin aynısı: `.hero` scroll PİSTİ (200vh, mobil 170vh) `data-scrub data-p-final="0"` + `.hero-stage` sticky sahne; scrolly.js `--p` → landing.js AKT1 scrub motoru (`#heroFilm`). Hero tepede olduğu için IO-gecikmeli preload YOK, doğrudan `preload='auto'`.
- **Ping-pong loop scrub'da GERİ SARIYOR gibi görünür** → ileri-yönlü **seek-dostu g=4** türev şart.
- **Reduce-motion gizlemesi KALDIRILDI** (07-12 kararının gereği: scrub scroll-orantılı, otonom değil) → kullanıcı filmi GÖRÜR.
- **Nav eşiği** `scrollY>12` → hero yüksekliğine bağlandı (pistin ortasında beyaz levha olmasın); sonra kullanıcı "navigasyon çubuğu gözüksün" deyince **saydam nav TAMAMEN kaldırıldı**, 12px'e geri dönüldü.
- **scrolly.js `data-p-final`** eklendi: IO'suz tarayıcıda `finalize()` `--p:1` basıp hero metnini görünmez bırakırdı; hero `0`'da donar (varsayılan hâlâ 1). `html:not(.js) .hero{min-height:100vh}`.
- **⚠️ `python -m http.server` HTTP Range DESTEKLEMEZ** → video `seekable.end(0)===0`, scrub HİÇ çalışmaz ve "kod bozuk" sanılır. Lokal doğrulama için Range'li sunucu şart (scratchpad `serve.mjs`); Express destekler.

### 23.5 KARANLIK TEMA KALDIRILDI (kullanıcı isteği)
Landing yüzeyinde (index.html + sss.html + landing.js + sss.js + landing-theme.js) tema sistemi TAMAMEN silindi: `[data-theme="dark"]` kuralları (index 37 / sss 26 selector; süslü-parantez sayan script ile 69+36 satır), `<html data-theme>`, nav `#themeTg`, `toggleTheme` + View-Transition iris, `localStorage geo-theme`. `landing-theme.js` artık YALNIZ `html.js` ekliyor (PE kapıları buna bağlı — SİLME). Aynı temizlikte ölü kod da gitti: `syncHeroVideos`/`placeOrb`/`placeWolfDay`/`petWolf`. **AKT0/AKT2 perdeleri ETKİLENMEDİ** (`.act-problem` gece token setini koşulsuz veriyor). **⚠️ Panel (`app.html` + `theme-init.js`) DOKUNULMADI.**

### 23.6 KURT AYRI KATMAN — denendi, GERİ ALINDI
Kullanıcı: "sadece kurdun animasyonu olsun, aşağıya kaydırınca diğerleri de hareketlensin" → kurt ZAMANA, dünya SCROLL'a bağlı olmalı = iki katman. Kurulan: kurtsuz arka plan (kamera KİLİTLİ — ilk/son kare ufuk çizgisiyle doğrulandı) + `hero-wolf.webm` (VP9 **alfa kanallı**, ping-pong). **Hizalama hilesi (JS yok):** kurt 1920×1080 saydam tuvale sahnedeki koordinatına gömülü → arka planla AYNI `object-fit:cover`+`object-position` alınca kırpma birebir eşleşir (mobil override ÜÇ/DÖRT katmana birden).
**Üretim zinciri:** 4K kareden kurt kırpıldı → i2i ile aynı pozda yüksek çözünürlüklü kurt (magenta chroma-key) → kling idle video → ffmpeg `colorkey` + **`alphaextract,erosion,erosion,alphamerge`** (magenta fringe) + `premultiply/unpremultiply` (küçültürken sızma) + `pad` ile tuvale gömme.
**"Yapıştırılmış duruyor" onarımı (3 neden, ölçüldü):** temas gölgesi yoktu (ayrı saydam PNG katman) · kurt sahneden PARLAKTI (bindirme RGB(218,120,97) vs sahne RGB(192,111,89) → `colorchannelmixer`) · fazla temizdi (`noise`). Kuyruk dibindeki pembe leke → despill `geq: b=min(b,g)`.
**⚠️ ffmpeg VP9 alfayı GERİ OKUYAMAZ** (dosyada `alpha_mode=1`, tarayıcı okur) → alfa webm'i ffmpeg'e tekrar girdi verme; ping-pong'u KAYNAK mp4'te yap, alfa encode son adım.
**SONUÇ: kullanıcı "hâlâ istediğim gibi değil, neyse şu ilk scrollytelling videosunu getir" → TAMAMI GERİ ALINDI.** Tek katmana dönüldü (kurt + yakınlaştırma videonun içinde). **Kalıcı ders: bu kil sahnede bindirme katmanı görsel olarak tutmuyor; kurdun hareketi isteniyorsa videonun içinde olmalı — o zaman da scroll'a bağlıdır, otonom olamaz. Tekrar önerme.**

### 23.7 Metin yerleşimi
İki kolonlu düzen (başlık sol / lede+CTA sağ) → **TEK ORTALI KOLON** (`.hf-grid` grid→flex column + center; `.hero-in{margin:auto}` — sütun flex'te serbest alanı üst/alta dağıtır; mobil media query'sindeki ESKİ sola-dayalı kural kaldırıldı). Sonra "daha da yukarı al" + şerit "yukarıya al" turları: **her ikisi de serbest alanı yeniden dağıttığı için diğerini kaydırıyor** → `.hero-in` padding-bottom ile telafi edilerek ölçüldü (h1 ~147px'te sabit tutuldu).
**Kontrast zinciri (hepsi ölçüldü):** metin dipteki koyu banttan ortaya taşınınca başlık 2.3:1'e düştü → elips perde eklendi (3.7:1) ama sahne matlaştı → perde hafifletilip blok ~30px aşağı → başlık 3.7/3.5:1, lede 6.1:1, not 8.9:1. Sonra kullanıcı "arkasındaki siyahlığı kaldır" dedi → **perde TAMAMEN kaldırıldı**; ölçüm: başlık 2.6/1.8:1, lede 3.0:1 = AA ALTINDA. Telafi: harfe yapışık katmanlı gölge (WCAG'de sayılmaz) — **bilinçli kullanıcı kararı, kayda geçti.** Blok daha da yukarı alınınca (h1 369→148px) metin parlak gök bölgesine geldi: başlık 1.3/1.8:1, lede 1.2:1. Bildirildi, bu hâl istendi.

### 23.8 BEYAZ KART + KENAR ERİMESİ (en uzun tur — 4 yaklaşım denendi)
Kullanıcı 3 ekran görüntüsüyle "yanlarda ve altta beyazlık + boşluk olsun" → hero tam-taşma değil, **beyaz sayfa üstünde inset yuvarlak KART** (`--gut` · `--card-r` · stage yüksekliği `calc(100svh - …)` → dipte beyaz bant). Nav'ın yuvarlak alt köşeleri artık beyaza oturuyor; AKT2 dikiş katmanı silindi.
**Sonra "smoothlaştır" zinciri — ELENEN yaklaşımlar (hepsi ölçümle):**
1. **İki gradyan maskesi KESİŞİMİ** → köşede alfalar çarpılıp sıkışıyor, "keskin" okunuyor.
2. **İçe beyaz hale (inset box-shadow)** → köşe yumuşak ama kenarda %100 beyaza VARMIYOR: dip pikselde **94 birimlik basamak**. Yayılımı büyütmek kapatıyor ama sahneyi yıkıyor.
3. **Yuvarlak şeklin dışını beyazla örtme (outset shadow)** → iç kenar SERT, adım **272**.
4. **Üst üste beyaz gradyanlar** → sınır yok (adım 16) ama köşe KÖŞELİ kaldı, kullanıcı "olmadı".
5. ✅ **ÇALIŞAN: yuvarlak şekli ÇİZ, sonra BULANIKLAŞTIR** — `.hero-stage::after` kartın yarıçapını taşıyan kutu, `box-shadow:0 0 0 Npx #fff` ile DIŞI beyaz, üstüne `filter:blur()`. Geçiş kartın kavisini takip ediyor, köşeye ayrı kural gerekmiyor.
**İki kritik ayar:** (a) **bant genişliği > bulanıklık** olmalı — kutu kenara yapışıksa kenar beyaza varmıyor (342 birimlik basamak), dar bantta %96'da takılıyor (30 birim artık); (b) `inset` üstte **-90px** — üst kenar nav'ın altında, oradan beyaz sis sızmasın.
**Rampa şekli:** doğrusal alfa göze bant/mekanik geliyor → **smoothstep** (f(t)=3t²−2t³, 9 durak). Blur tek başına Gaussian → en dik yeri ortada (son ~30px geçişin yarısını taşıyor, 21 birim/px) → **uzun smoothstep kuyruk** eklendi.
**Uzunluk dersi:** dip ve köşe SAYISAL olarak aynı diklikte olabilir (11 vs 10) ama köşe çaprazı ~200px, dip 116px — **düz yatay kenarı göz daha kolay yakalıyor**, o yüzden aynı diklik dipte daha "keskin" okunur.

### 23.9 KÖŞEDEKİ SAÇ TELİ YAY — kök neden
`overflow:clip` + `border-radius` kırpmasının **kenar-yumuşatma pikseli, altındaki YEŞİL videoyla karışıyor**. **Örtme denemelerinin hepsi 1px açıkta bıraktı** (ölçüldü): stage `box-shadow` (çocukların ALTINDA boyanıyor, video gizliyor) · `::before` halka (aynı kırpmanın içinde) · `outline`+negatif offset (kırpma onu da kesiyor, üstelik yayın 5px dışına düşüyor) · videoya inset halka (kısmen).
✅ **Çözüm: kırpma katmanını hiç oluşturmamak** — `overflow:clip` kaldırıldı, yuvarlaklık `.hero-film`'in KENDİ `border-radius`'una taşındı. **⚠️ İlk deneme başarısızdı çünkü video hâlâ DİKDÖRTGEN'di** (köşesi kavisin dışında göründü) — kritik ikinci adım videoya yarıçap vermek.
**⚠️ İKİNCİ KAYNAK:** `overflow:clip` kalkınca `.hero-veil` (koyu yeşil metin bandı) hâlâ DİKDÖRTGEN kaldı → köşede videonun dışına taşıp düz kenar bıraktı. **Ders: kırpma kalkınca yarıçapı stage'in TÜM tam-kaplayan çocuklarına ayrı ayrı ver** (film + veil).

### 23.10 Sahnenin İÇİNDEKİ dikiş (CSS değil, sanat)
Kullanıcı kadrajın ORTASINDAKİ çizgiyi işaret etti → kaynak karede ölçüldü: y=685'te **75 birimlik tam-genişlik düz çizgi** (kil çayırın sınırı). Cerrahi ffmpeg yaması: yalnız o bant `gblur=sigma=16` + **üçgen alfa rampasıyla** geri harmanlandı (yamanın kendi sınırında adım **0**) → dikiş 75→14. **Ama kullanıcı bandın bulanık görünmesini beğenmedi → yama GERİ ALINDI**, çizgi bilinçli kabul edildi. Yedek: `hero-clay-scrub.bak.mp4`.
**⚠️ Ayrım kuralı:** bir geçişin adımı x boyunca **SABİTSE** düz çizgi = artefakt (düzelt); **DEĞİŞKENSE** tepe sırtı/ağaç = doğal içerik (dokunma). y=512: 31/95/10/10/3/15 → doğal, bırakıldı.

### 23.11 Ölçüm araçları (scratchpad, bağımlılıksız)
`cdp.mjs` (cihaz emülasyonu + reduce-motion + kare) · `scrub.mjs` (5 scroll noktasında `--p`/`currentTime`/opaklık) · `zoomcheck.mjs` (CSS zoom + kurt senkronu) · `wolfcheck.mjs` · `centercheck.mjs` (merkez/konum) · `deep.mjs` (aşağı bölümler) · `seam.mjs` · `prof.py` (hızlı kenar profili) · `serve.mjs` (**Range destekli** statik sunucu).
**⚠️ Ölçüm tuzakları:** (1) headless `Page.captureScreenshot`, oynayan videonun üstünde saydam sticky nav varken kararlı kare bekleyip TAKILIYOR — sayfa hatası DEĞİL (CLI `--screenshot` ya da video pause ile çek). (2) Şerit metnine/ayraç çizgisine denk gelen kolonlar sahte sıçrama verir (311/94) — metinsiz kolon seç. (3) Piksel başına ffmpeg çağırmak çok yavaş; kolonu/satırı TEK seferde çekip parse et.

### 23.12 Varlıklar + doğrulama
`img/hero-clay-scrub.mp4` (1920×1072, 12fps, g=4, ~3MB) · `hero-clay.webp` poster · `hero-clay-4k.mp4` master. **Referanssız kalan:** `hero-firstlight-4k.mp4` (7MB, terk edilen fotogerçekçi yön) — silinebilir.
**Doğrulama:** her turda 848 test 0 fail + `npm run check` · masaüstü (1440/1920) + mobil (390) + reduce-motion kare matrisi · yatay taşma yok (`scrollW==vw`) · AKT2/features/reveal/fiyat/final/footer + sss.html regresyon kareleri.

### 23.13 AÇIK KONULAR
- **Marka karesi site genelinde MOR** (`--ac`) — kil/mercan paletinde yabancı; global renk kararı kullanıcıda.
- **Hero "4K" değil:** kling `mode:4k` çıktısı 3852×2152 ama keyframe `nano_banana_pro` **1k** (1376×768) üretildi → PSNR testi: 4K→1926→4K **50.6 dB**, 4K→1376→4K **48.2 dB** = gerçek detay yok, upscale. Sayfaya giden 1920 türev zaten gerçek detayın üstünde (kayıp yok). Gerçekten keskinleştirmek istenirse: keyframe'i `resolution:4k` ile üret, zinciri tekrar kur.
- **Kontrast:** başlık/lede şu konumda AA eşiğinin altında (§23.7) — kullanıcı bilerek kabul etti.
- Hiçbir şey commit edilmedi; `claude_task.md`/`CONTEXT.md` dışındaki değişiklikler: `public/index.html`, `landing.js`, `scrolly.js`, `landing-theme.js`, `sss.html`, `sss.js` + yeni `img/hero-clay*` varlıkları.

## 24) 2026-07-27 — PANEL DEMO VİDEOSU: temizleme → 16:9 → landing'e iki ayrı yerleşim

**Girdi:** Higgsfield çıktısı `hf_20260727_145338_*.mp4` — 3326×2494 (4:3) · 24fps · HEVC **10-bit** · 15,04sn · sessiz. İçerik: gerçek Okami paneli (etiketler `app.js` dizeleriyle birebir doğrulandı — Portföy/Rakip Açığı/Motor Performansı/Seni Geçtiği Promptlar).

### 24.1 Kaynağın iki ölümcül kusuru (kare-kare ölçüldü)
- **İKİ ADET 90° TAKLA:** 7,40–7,90sn (AI Görünürlük→Portföy) ve 11,85–12,35sn (Portföy→Rakipler). Panel tam profile dönüyor, ~0,3sn hiçbir şey okunmuyor. **Kesildi**, yerine 0,4sn `xfade=fade`.
- **Sayı sürüklenmesi:** `RAKİP AÇIĞI` −11↔−18, Northwind `%44`→`%0,01`→`%23`. Piksele işlenmiş, düzeltilemez. Harekette görünmez ama **bu videolardan donmuş kare alıp statik görsel üretme.**

⚠️ **Ölçüm tuzağı:** `cropdetect`'in `t:` alanı bu dosyada güvenilmez çıktı (7,5sn'lik taklayı 8,08 diye raporladı). Kesim noktaları **doğrudan kare çekip gözle** doğrulandı — `fps=4` kontak baskısı + tek tek `-ss` probu. Sayısal filtre ile kadraj/zaman kararı verirken önce bir kareyle çapraz kontrol et.

### 24.2 "Çözünürlük bozmadan" nasıl yapıldı
- Panel bbox tüm video boyunca ölçüldü (`edgedetect`+`cropdetect` birliği): **x 523–2815 · y 337–2087** (2292×1750), kare merkezine yakın.
- 4:3→16:9 **ölçekleme YOK**: `crop=3324:1870:1:277` → dikeyde simetrik 60px pay. Master `panel-demo-master.mp4` = bu kırpma, 10-bit, CRF 14 — **arşiv; yeni kesit gerekirse ONDAN üret.**
- 10→8-bit dönüşümde `-sws_dither ed` (hata yayılımı). **Doğrulama:** dikey luma profili 222‑224‑226‑228‑231‑**229**‑232… = dither gürültüsü, düz basamak yok → bant yok. Metin keskinliği mp4/webm/2x'te 1:1 kırpmayla ayırt edilemez.

### 24.3 Landing yerleşimi — kullanıcı: "ai botlarının altına koysak"
Önce iki yer kuruldu, **aynı gün ikincisi kullanıcı isteğiyle kaldırıldı** ("2. videoyu kaldır"):
1. ✅ **`.hero-proof`** — motor şeridinin hemen altı, yuvarlak kart, `panel-act1-genel.*` (7,17sn). Şerit "6 AI motorunda ölçüyoruz" der; video Gemini/OpenAI/Perplexity kartları **tek tek dolarak** biter = iddianın kanıtı. **Landing'deki TEK panel videosu.**
2. ❌ **`#demo`/`.act-reveal`** — `panel-derinlik.*` (5,88sn: Portföy + Rakipler) kondu, KALDIRILDI. `#demo` yine boş çapa div'i. Markup index.html'de yorum içinde, varlıklar diskte; CSS parkta ve `panel-derinlik.*`'a göre ayarlı.

**Genişlik hizası (kartın can alıcı detayı):** `.hero-strip` = min(1180, stage) + 24px padding, stage = body − 2·gut → logo satırı = `min(1132px, 100% − 2·clamp(8px,1.2vw,22px) − 48px)`. Kart aynı formülü kullanır → **sol kenar "ChatGPT", sağ kenar "Nasıl çalışır? →" ile birebir hizalı** (4 viewport'ta ölçülerek doğrulandı: 154/394/714/32 px, hepsi şeritle aynı).

### 24.4 ⚠️ İki tuzak (biri denenip geri alındı)
- **Zemin rengi:** `.act-reveal` `#c3c4c3` idi; yeni videonun stüdyo grisi **#e2e2e2–#ecebeb (ort. ~#e5)** ölçüldü → 35 kademe fark, erime maskesinin bittiği yerde bant. Zemin `#e5e5e5`, gradient durakları 195…199 → **229…233**. **Video değişirse yeniden ölç.**
- **`max-height` + `aspect-ratio` = sola yapışma:** eski sahne `height:clamp(440px,88vh,940px)` + `object-fit:cover` idi; yeni videonun üst/alt payı dar (1080p'de ~35px) → sahne oranı **1.90'ı geçince** cover paneli kesiyor (1920'de 2.02, 2560'ta 2.72). `aspect-ratio:16/9` + `max-height` denendi → **kutunun GENİŞLİĞİNİ de kısalttı** (1920px'de sahne 1671px'e düşüp sola yapıştı, sağda ölü bant). Çözüm: `max-height` YOK, tam genişlik 16:9. Tavan gerekirse `margin-inline:auto` şart.

### 24.5 Oynatma politikası (`landing.js` `[data-panel]`)
Markup'ta **`autoplay` yok**. Görüşe ~%25 kala `preload='auto'`+`load()` → oynat; görüşten çıkınca duraklat; **reduce-motion açıksa hiç oynatma** (poster kalır — otonom döngü reduce'un kıstığı şey; scroll-scrub farklı, o kalır, 07-12 kararı). JS'siz: poster durur.
⚠️ **`id="arFilm"` KULLANMA** — landing.js'teki parktaki scrub motoru o id'yi arıyor; açılırsa video scroll'a bağlanır ama bu kesitlerin sonunda kusursuz-döngü dikişi var (scrub'da sonu başa eriyen tuhaf kare).

### 24.6 Doğrulama (Playwright + sistem Chrome, `channel:'chrome'` — tarayıcı indirilmedi)
4 viewport (1440/1920/2560/390): kart hizası ✓ · `.ar-stage` oranı her yerde **1.78** ✓ · kırpma yok ✓ · ilk yüklemede **tek bayt video inmiyor** ✓ · reduce KAPALI→ikisi de oynuyor / AÇIK→ikisi de `paused=true, currentTime=0` ✓ · görüşten çıkınca duraklıyor ✓ · `node --check` + etiket dengesi ✓.
Betikler: `$CLAUDE_JOB_DIR/tmp/{shot,shot2,behave}.mjs` (Range destekli mini statik sunucu + playwright).

### 24.7 Varlıklar (`public/img/`)
`panel-demo{,-2x,-master}.mp4` + `panel-demo.webm` + poster — 12,67sn **tam kurgu, landing'de KULLANILMIYOR** (sunum/sosyal için) · `panel-act1-genel.*` · `panel-act2-portfoy.*` · `panel-act3-rakipler.*` · `panel-derinlik.*` — hepsi mp4+webm+`-poster.webp`.

### 24.8 ⚠️ "Video gözükmüyor" — iki ayrı kök neden (ders)
Kullanıcı videoyu göremedi. **İkisi birden** vardı:
1. **`?anim=1` kapısı JS'te hiç tüketilmiyormuş.** `anim-gate.js` `html.anim-on` ekliyor ama `anim-on` YALNIZ CSS'te kullanılıyor (index.html'de 4 yer); `landing.js`'teki **7 reduce kontrolünün hepsi ham `matchMedia`** → JS'e bağlı animasyonlar `?anim=1` ile açılmıyor. Kullanıcının Mac'inde reduce AÇIK olduğundan panel videoları donuk kalıyordu ve önizleme yolu da işe yaramıyordu. **`[data-panel]` bloğu düzeltildi:** `reduce = anim-off || (prefersReduce && !anim-on)`. Doğrulandı: parametresiz `paused=true`, `?anim=1` → `paused=false`, `?anim=0` → zorla kapalı.
   **↳ AÇIK İŞ: diğer 6 reduce kontrolü hâlâ kapıyı tanımıyor** (hero animasyonları, tarama modalı vb. `?anim=1`'de açılmıyor). Kullanıcıya soruldu, karar bekliyor.
2. **Önizleme sunucusu `.webm`'i tanımıyormuş.** Önceki oturumdan kalan `serve.mjs` (:8897) hâlâ çalışıyor ve `.webm` → `application/octet-stream` veriyor (TYPES tablosunda yok) → tarayıcı oynatmayı reddedebiliyor, üstelik `<source>` sırasında webm önce geliyor. `.webm`/`.mov`/`.jpg` eklenmiş kopya **:8898**'de açıldı. **Prod etkilenmiyor** (`express.static` webm'i doğru tanır) — bu yalnız yerel önizleme kusuru.
   **↳ Ders:** Playwright doğrulamalarını kendi yazdığım basit sunucuyla yaptım; gerçek sunucunun MIME/başlık davranışı test edilmedi. Medya işlerinde **servis edilen Content-Type'ı da ölç**.
