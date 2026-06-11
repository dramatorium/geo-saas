# CLAUDE_TASK — GEO SaaS Devir Notu (2026-06-11)

> Bu dosya, context sıfırlanınca soğuk-başlangıç için yazıldı. Kodda/CONTEXT.md'de
> olmayan, oturum boyunca biriken **operasyonel + stratejik** bilgiyi taşır.
> Kod yapısı için `CONTEXT.md`, deploy için `DEPLOY.md`, migration için `MIGRATIONS.md`.
> **Sırlar burada YOK** — VPS `/opt/geo-saas/.env`'de (tek doğru kaynak).

---

## 1) Proje nedir
**geo-saas** — Türkiye pazarı için B2B **GEO (Generative Engine Optimization)** SaaS.
İşletmeyi AI motorlarında (ChatGPT/Gemini/Perplexity/**Google AI Overviews**) daha
"alıntılanabilir" yapar: JSON-LD + llms.txt üretir → sunucu tarafında basar (WP
eklentisi / Cloudflare Worker / edge API) → AI atıf oranını ölçer → otonom yeniden
optimize eder. **Canlı:** https://api.ogrehub.com/app.html

**Kullanıcı:** 2 kişilik ekip (kullanıcı + arkadaşı). E-posta kadirhanaydin15@gmail.com.
**Tez:** Türkiye first-mover; Türkçe kaması + ajans kanalı. Yanıtlar **Türkçe**.

---

## 2) Altyapı & erişim
- **VPS:** `ssh root@187.124.176.114` (anahtar dev Mac'te kurulu, şifresiz girer). Dizin `/opt/geo-saas`. **8GB RAM.**
- **Stack (tek VPS, Docker Compose, Caddy HTTPS):** api (Express 5) · worker (BullMQ) · semantic (Python FastAPI :8000, ~2GB NLP) · **render (Playwright/Chromium :3000, yeni)** · postgres · redis. Cloudflare Worker + WP eklentisi yan kanallar.
- **Deploy akışı:** `main`'e push → GitHub Actions CI (`verify`: prisma validate + `node --check` + `npm test`; geçerse `deploy`: VPS'te `deploy.sh`, health-gate + otomatik rollback). Kullanıcı doğrudan main'e commit'liyor.
- **⚠️ render servisi deploy.sh ile OTOMATİK build edilmez** — manuel: `docker compose up -d --build render`.
- **CI takılması tuzağı:** redis bağlantısı açan testler `after()`'da `connection.disconnect()`+`cacheConnection.disconnect()` yapmalı; yoksa `node --test` per-dosya alt-süreçte asılı kalır (yaşandı, düzeltildi).
- **VPS komut çalıştırma (ben):** Bash tool'dan `ssh root@187.124.176.114 'bash -s' <<'REMOTE' ... REMOTE`. `docker compose exec` heredoc stdin'i yutar → exec komutlarına `</dev/null` ekle.

---

## 3) Bu oturumda yapılanlar (hepsi canlı, CI-yeşil)
Güvenlik/sağlamlaştırma turu:
- **#16** Çoklu-worker cron tekilleştirme — `services/queue/distributedLock.js` (Redis SET NX + Lua).
- **#17** DLQ admin (görüntü/replay/discard) — `services/queue/dlq.js`.
- **#18** SSRF sertleştirme (redirect + DNS rebinding) — `services/ssrfGuard.js` `safeGet()` (guarded-lookup agent).
- **#19** Public `/live` ↔ korumalı `/deep` (X-Health-Token veya ADMIN JWT) — `middleware/healthAuth.js`.
- **#20** Non-root container'lar + off-site backup (rclone/rsync env-gated) + migrate-deploy docs.
- Güvenlik turu: **helmet** başlıkları + **trust proxy** + npm audit 0 açık — `middleware/securityHeaders.js` (CSP KAPALI — Tailwind Play CDN unsafe-eval ister; frontend build/nonce refactor gerekir).

Moat (rakip analizi → 3 özellik, hepsi **canlı + AKTİF**):
- **GSC** (Faz 1-3) — `services/gsc/`, refresh token AES-256-GCM şifreli (`services/crypto/secretBox.js`).
- **Google AI Overviews** citation motoru (SerpApi) — `services/citation/engines/aiOverview.js`.
- **Headless render** — `geo-render-service/` (Playwright + **safeProxy.js** ağ-katmanı SSRF) + `services/render/` (statik-önce/JS-shell fallback).

Boost ekosistemi (kanıt katmanı — KRİTİK farklılaştırıcı):
- **Boost Doğrulama & Etki Motoru** — `services/boost/boostVerifier.js`: `GENERATED→DEPLOYED→VERIFIED`. Canlı site render'la çekilir, JSON-LD + /llms.txt gerçekten basılmış mı kontrol (DEPLOYED); 7g sonra hedef sorgu per-sorgu önce/sonra görünürlük (VERIFIED/worse). Haftalık ajana bağlı + manuel "Şimdi doğrula" endpoint + panel UI.
- **Boost Cooldown & Stop-Loss (#5)** — `services/boost/boostPolicy.js` + `trendEngine.strategicReboost` gate: etkisiz(flat)→cooldown+kaçınma-kelimeleri, kötüleşen(worse)→engelle+rollback öner, değerlendirilmemiş→bekle, başarılı(improved)→benzer sorgulara genişlet. (Codex `fb78521`/`7f46490` ile geliştirdi: cooldown deployedAt'ten başlar, GSC route entegrasyonu, rollback-dedup.)

Codex'in (paralel) işi — incelendi + deploy edildi: content-monitor (site değişince oto-boost), sitemap-tabanlı çok-sayfa çıkarma, **içerik üretimi** (`services/content/contentDrafts.js`), kaynak-boşluk analizi (`services/citation/sourceGap.js`), GSC Search Analytics.

**Test: 171 → 412, hepsi yeşil.** (Son: AI-kaynaklı trafik atfı +33, içerik rakip-boşluk hedefleme +2, WP sunucu-taraflı yayıncı +7 [Codex], AI tarayıcı izleme +10, sorgu hunisi +11.)

---

## 4) Aktive edilen gated özellikler — VPS .env durumu
Hepsi **SET edildi ve doğrulandı** (değerler VPS `.env`'de):
- `RENDER_SERVICE_URL=http://render:3000` — render container build+çalışıyor (react.dev SPA 272KB render kanıtlandı). RAM'i `docker stats` ile izle (mem_limit 1.5GB).
- `SERPAPI_KEY` — AI Overviews aktif ("diyabet nedir" → 2571 char + 9 kaynak kanıtlandı). **Free plan 100 arama/ay** → çabuk biter; kullanımı SerpApi panelinden izle; ölçeklenince Starter (~$75/ay).
- `GOOGLE_OAUTH_CLIENT_ID/SECRET/REDIRECT_URI` + `GSC_TOKEN_ENC_KEY` — GSC configured. Redirect: `https://api.ogrehub.com/api/v1/gsc/oauth/callback`. **⚠️ Google OAuth app "Testing" modunda → refresh token ~7 günde geçersiz → bağlantı haftalık kopar.** Kalıcı için app'i publish + Google doğrulamasından geçir (`webmasters.readonly` sensitive scope). Bağlanma tenant-bazlı panelde ("Search Console bağla"); tenant'ın sitesi GSC'de doğrulanmış olmalı.

---

## 5) Rakip analizi & SIRADAKI yol haritası
Rakip: **Visby AI** (ölçüyor ama deploy ETMİYOR) · AutoSEO (içerik+backlink fabrikası, ölçüm yok) · Roible/RoiGeo (TR). Detay: memory `visby-ai-teardown`, `autoseo-teardown`, `roible-roigeo`.
**Bizim kamamız:** *Diagnose → Fix → Deploy → **PROVE*** (doğrulama motoru). Pazarlama mesajı: **"kanıtlı GEO."**

Eklenecekler (öncelik sırası):
1. **✅ AI-kaynaklı trafik atfı — CANLI** (commit `15e696a`, CI yeşil, `/api/v1/edge/visit` 401 doğrulandı; migration startup'ta uygulandı). `services/attribution/{aiReferrers,aiTraffic}.js` + `POST /api/v1/edge/visit/:tenantId` (x-edge-key) + `GET /api/v1/insights/:id/ai-traffic` + `AiReferralHit` modeli/migration (`20260611160000_add_ai_referral_hits`) + tenant detayında tembel `aiTrafficPanel` + WP eklentisi **v1.6.0** (`template_redirect` non-blocking beacon; 3 zip `public/downloads/` dahil yeniden derlendi). Motoru SUNUCU Referer host'undan belirler (istemci etiketine güvenmez); GİZLİLİK: IP/UA/tam referrer yok, yalnız motor+path+host. AI Overviews (google.com)/Bing Copilot (bing.com) host-ayrıştırılamaz → yanlış-pozitif olmasın diye bilinçli SAYILMAZ.
2. **✅ İçerik üretimi (boşluk → DOLDUR) — CANLI** (commit `e0aff64`) — konu seçimi rakip-boşluğa göre (tier 2>1>0, fail-rate fallback), `evidence.gap` + "🎯 Rakip boşluğu" rozeti. Ayrıca Codex'in WP sunucu-taraflı yayıncısı (`WpConnection` + `wordpressPublisher.js` + haftalık autopilot) aynı commit'te canlıya çıktı.
3. **✅ AI crawler izleme — KODLANDI** (backend Codex `e0aff64` + WP eklentisi v1.7.0 & panel & 10 test bu oturumda): `services/attribution/aiCrawlers.js` UA sınıflandırıcı (genel Googlebot SAYILMAZ), `AiCrawlHit`, `POST /api/v1/edge/crawl/:tenantId`, `GET /insights/:tenantId/ai-crawlers`, tenant detayında `aiCrawlersPanel` (anlık çekim = en güçlü öncü sinyal). Eklenti beacon'ı `template_redirect` öncelik 0 → /llms.txt + robots.txt çekimleri de yakalanır. UA beyandır (taklit edilebilir) — panelde böyle etiketli. Müşteri sitesinde **v1.7.0 zip güncellemesi gerekir**.
4. **✅ Sorgu hunisi sınıflaması** (problem→karşılaştırma→marka) — `services/citation/queryFunnel.js`, `Tenant.queryFunnelMap`, coaching `funnel` bloğu + panel.
(Shopify/Merchant Center/Ahrefs/ChatGPT Ads/e-ticaret: ileride değerlendirilecek — TR KOBİ B2B odağı önce.)

---

## 6) ⚠️ Codex EŞZAMANLILIK uyarısı (önemli)
Kullanıcı **Codex'i aynı repo'da paralel** çalıştırıyor. Yaşananlar: "file modified since read" hataları, bir CI takılması, aynı dosyalara çift dokunma. **KURAL: bir seferde tek araç.** Yeni geliştirmeden önce `git status` kontrol et; commit'siz Codex değişikliği varsa **üstüne yazma** — kullanıcıya sor (Codex bitirsin + commit etsin, ya da "commit'leyip deploy etmediyse sen et" dediyse: testleri çalıştır → 309/347 gibi geçiyorsa "Codex (...)" diye commit + push + deploy et).

---

## 7) Dürüst değerlendirme (kanıt boşlukları)
- **Teknik:** çalışıyor, kanıtlı (canlı /api/audit gerçek site skorluyor; render react.dev; AI Overviews diyabet sorgusu).
- **Ticari KANIT YOK:** Iyzico **sandbox** (gerçek tahsilat yok), ödeyen müşteri yok.
- **Merkezi hipotez KANITLANMADI:** "GEO optimizasyonu AI atıflarını ÖLÇÜLEBİLİR artırır" — ürün ölçüyor ama gerçek bir tenant'ta önce/sonra uplift izlenip kanıtlanmadı. **Asıl kanıt anı:** gerçek bir Türk sitesi ekle → boost üret → injector kur → "Şimdi doğrula" → DEPLOYED → 1 hafta sonra VERIFIED.

---

## 8) Çalışma kuralları / kullanıcı tercihleri
- **CONTEXT.md'yi her özellik ekleme/kaldırmada güncelle** (kullanıcının açık kuralı).
- Yanıtlar **Türkçe**, kısa + stratejik (parite yarışı değil, odak).
- Commit sadece istenince; main'e push = otomatik deploy. Commit mesajı sonu `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`.
- Öneri/iş bölümünü **2 kişilik kapasiteye** kalibre et.
- Park: geo-saas bitince Claude'la C++ 3B oyun motoru.

---

## 9) Hızlı komut referansı
```bash
# yerel test + doğrulama
npm test           # node --test, fake-prisma, ağsız
npm run check      # node --check tüm js
npx prisma validate

# VPS
ssh root@187.124.176.114
cd /opt/geo-saas
docker compose ps
docker compose logs -f api worker
docker stats                       # render RAM izle
docker compose up -d api worker    # .env değişince yeniden yükle
docker compose up -d --build render # render servisini güncelle (otomatik DEĞİL)

# deploy (yerelden)
git push origin main               # CI + auto-deploy (health-gate + rollback)

# CI izle
gh run list --branch main --limit 3
gh run watch <RID> --exit-status

# admin parola sıfırlama (VPS, bcrypt one-way)
docker compose exec -T api node --input-type=module -e '
import bcrypt from "bcryptjs"; import prisma from "./services/db/prisma.js";
const h = await bcrypt.hash("YENI_PAROLA", 10);
await prisma.user.update({ where:{ email:"admin@..." }, data:{ password:h, sessionVersion:{ increment:1 } } });
console.log("ok"); await prisma.$disconnect();'
```

---

## 10) Hemen sıradaki iş
**#1 + #2 + WP yayıncı + crawler backend CANLI** (commit'ler `15e696a`, `e0aff64`). **#3 (AI crawler izleme — eklenti v1.7.0 + panel + testler) bu oturumda tamamlandı.** **Hatırlatma:** AI-trafik beacon'ı v1.6.0+, crawler beacon'ı **v1.7.0+** eklenti ister (paneldeki indirme = `public/downloads/geo-saas-injector.zip` — derli). Sayfa cache'i (LiteSpeed vb.) PHP'yi atlarsa beacon o istekte çalışmaz — sayım alt-sınırdır, üst değil (dürüst sunum).

**Sonra (feature backlog):** #4 sorgu hunisi sınıflaması — **✅ TAMAM** (`queryFunnel.js` saf heuristik + üretimde LLM etiketi `Tenant.queryFunnelMap`'e kalıcı + eski tenant'a ücretsiz heuristik backfill + coaching `funnel` bloğu + panelde huni bölümü/aşama çipleri; brand aşaması marka-nötr invaryant gereği tracked'da boş — panelde dürüst not). Shopify / Merchant Center / Ahrefs / ChatGPT Ads / e-ticaret: **ileride değerlendirilecek** (kullanıcı 2026-06-11: "bunlar içinde bir şeyler yaparız") — şimdilik TR KOBİ B2B odağı bozulmasın. **Ama asıl darboğaz TİCARİ (bkz. §7):** gerçek bir TR pilotunu uçtan uca kanıtla — site ekle → boost → injector kur → "Şimdi doğrula" → DEPLOYED → 1 hafta sonra VERIFIED; AI-trafik + AI-tarayıcı panelleri de gerçek veri gösterebilir (kanıt zinciri: tarama → atıf → ziyaret).
