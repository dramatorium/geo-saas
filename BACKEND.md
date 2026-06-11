# GEO SaaS — Production Backend

Asenkron, ölçeklenebilir Node/Express backend. POC mantığı (citation/gemini, onboarding, boostEngine, edge worker) korunarak **PostgreSQL (Prisma) + BullMQ/Redis** ekosistemine taşındı.

## Mimari

```
┌───────────────┐     ┌──────────────────────┐     ┌──────────────┐
│ Frontend / CF │ ──▶ │  API (Express)        │ ──▶ │ PostgreSQL    │
│ Worker        │     │  controllers + routes │     │ (Prisma)      │
└───────────────┘     └──────────┬───────────┘     └──────────────┘
                                  │ enqueue              ▲
                                  ▼                      │ read/write
                        ┌──────────────────┐            │
                        │ Redis (BullMQ)   │            │
                        └────────┬─────────┘            │
                                 │ consume               │
                        ┌────────▼─────────────────────┐│
                        │ Worker süreci (npm run worker)││
                        │  • onboarding  → Tenant        │
                        │  • asset-gen   → AssetCache    │
                        │  • citation    → CitationMetric│
                        └────────────────────────────────┘
```

İki süreç çalışır: **API** (`npm start`) ve **Worker** (`npm run worker`). Ölçeklemek için worker süreçleri yatay olarak çoğaltılabilir.

## Kurulum

```bash
# 1) Bağımlılıklar
npm install

# 2) .env doldur (`cp .env.example .env`; DATABASE_URL, REDIS_URL, JWT_SECRET, GEMINI_API_KEY)

# 3) Postgres + Redis (yerelde docker önerilir)
docker run -d --name geo-pg  -e POSTGRES_PASSWORD=postgres -p 5432:5432 postgres:16
docker run -d --name geo-redis -p 6379:6379 redis:7

# 4) Şemayı uygula + client üret
npm run prisma:migrate     # ilk kurulum (migration oluşturur)
npm run prisma:generate

# 5) Çalıştır (iki ayrı terminal)
npm start          # API  -> http://localhost:3000
npm run worker     # BullMQ worker süreci
```

## Veri modeli (prisma/schema.prisma)

| Model | Amaç |
|---|---|
| `Tenant` | Müşteri sitesi (sites.json'un yerini aldı): name, url, businessType, industryKeywords, isActive |
| `AssetCache` | Üretilen JSON_LD / LLMS_TXT (version'lı) — edge API buradan okur |
| `CitationMetric` | Atıf taraması sonucu (selfMentions, competitorMentions, score) zaman serisi |
| `JobQueueTracker` | BullMQ iş yaşam döngüsü (PENDING→ACTIVE→COMPLETED/FAILED + errorLog) |

## API uçları

| Method | Path | Açıklama |
|---|---|---|
| POST | `/api/tenants` `{url}` | Onboarding işini kuyruğa alır (202). Worker Tenant'ı oluşturur + asset üretir. |
| GET | `/api/tenants` | Tenant listesi |
| GET | `/api/tenants/:id` | Tenant + asset özeti |
| POST | `/api/tenants/:id/scan` `{competitors?}` | Atıf taramasını kuyruğa alır (202) |
| GET | `/api/dashboard/overview` | Toplu metrikler (tenant/asset/iş sayıları + son taramalar) |
| GET | `/api/dashboard/tenants/:id` | Tek tenant: skor trendi, rakipler, varlıklar |
| GET | `/api/edge/assets/:tenantId` | **Cloudflare Worker köprüsü.** Tenant'a özel `x-edge-key` zorunlu. Redis(5dk)→AssetCache. |
| GET | `/api/health` | Sağlık kontrolü |

## İş akışı (uçtan uca)

```
POST /api/tenants {url}
  → onboarding-queue → onboardFromUrl() → Tenant (upsert) → asset-generation-queue
  → boostEngine (Türkçe JSON-LD + llms.txt) → AssetCache
CF Worker → GET /api/edge/assets/:tenantId (tenant-scoped x-edge-key) → Redis/AssetCache → HTMLRewriter enjeksiyon
POST /api/tenants/:id/scan → citation-scanner-queue → gemini+detect → CitationMetric
```

## Dayanıklılık
- **429 / ağ:** gemini.js kendi exponential backoff'u + BullMQ iş-seviyesi backoff (5 deneme).
- **Loglama:** winston; başarısız her iş → hata izi + tenantId + JobQueueTracker.FAILED.
- **Edge cache:** Redis TTL 5dk, yüksek trafikli müşteri sitelerinde DB'yi korur.
- **Güvenlik:** edge ucu yalnız tenant'a özel, döndürülebilir `x-edge-key` kabul eder; doğrulanmayan istek 401.

## Doğrulama durumu
- ✅ Tüm dosyalar `node --check` ile sözdizimsel geçerli
- ✅ `prisma validate` + `prisma generate` başarılı
- ✅ API süreci gerçek bağımlılıklarla boot ediyor; `/api/health` 200; `/api/edge` secret'sız 401
- ⏳ Uçtan uca akış (kuyruk işleme + DB yazımı) için çalışan Postgres + Redis gerekir (yukarıdaki docker adımları).

## Enterprise Hardening (Phase 2)

| Özellik | Konum / Uç |
|---|---|
| **Circuit breaker + DLQ** | tenant başına 3 ardışık ETIMEDOUT/5xx → devre 1 saat açılır, iş `dead-letter-queue`'ya park, `JobQueueTracker=PAUSED`, tekrar yok ([circuitBreaker.js](services/queue/circuitBreaker.js)) |
| **Competitor engine** | `POST /api/tenants/:id/compare {competitors:[…]}` → rakip light-audit + Visibility Gap → `ComparisonMetric` |
| **Rate limiting (Redis)** | edge 5000/dk · dashboard 100/dk (JWT başına) · onboarding 5/dk |
| **RBAC** | `POST /api/auth/login` → JWT · `POST /api/auth/users` (ADMIN) · `/api/dashboard` JWT korumalı, CLIENT yalnız kendi tenant'ı (ADMIN hepsi) |
| **Health** | public liveness `GET /api/v1/health/live` (+ legacy `/api/health`) · **korumalı** `GET /api/v1/health/deep` → database · redis · queueLag · geminiStatus (X-Health-Token veya ADMIN JWT; her kontrol zaman-aşımı korumalı, asla asılmaz) |

**Auth akışı:** `POST /api/auth/login {email,password}` → `{token}` → `Authorization: Bearer <token>` ile `/api/dashboard`. İlk ADMIN kullanıcıyı bir seed script veya `prisma studio` ile oluşturun.

## Competitor Discovery (Phase 2.1)

| Özellik | Konum / Uç |
|---|---|
| **Discovery engine** | [discoveryEngine.js](services/analytics/discoveryEngine.js) — Gemini (grounded) ile keywords+lokasyondan ilk 3 TR rakibi bulur (Türkçe-pazarı duyarlı, şehir tespiti) |
| **Onboarding entegrasyonu** | Yeni tenant → rakip keşfi → `Competitor` tablosu → her rakip için baseline atıf taraması kuyruğa (hata onboarding'i ASLA bozmaz) |
| **Competitor scan** | 403/404/erişilemez → `status=SKIPPED`; aksi halde Gemini anılma oranı → `baselineScore` |
| **Insights** | `GET /api/v1/insights/:tenantId` (ADMIN veya sahibi CLIENT) → müşteri vs rakip skoru + Visibility Gap → `BenchmarkingResult` + Türkçe Gemini önerisi (graceful fallback) |
| **Dayanıklılık** | Cache + rate-limit için ayrı **fail-fast** Redis bağlantısı (`maxRetriesPerRequest:1`, `commandTimeout`, `enableOfflineQueue:false`); Redis düşse de istekler asılmaz, limiter **fail-open** (`passOnStoreError`) |

Yeni modeller: `Competitor` (url, name, baselineScore, status, lastScannedAt) · `BenchmarkingResult` (avgCompetitorScore, clientGap) · `CompetitorStatus` enum.

## Proactive Agent Engine (Phase 3)

Backend artık **otonom**: izler, trend tespit eder ve kullanıcı müdahalesi olmadan aksiyon alır.

| Özellik | Konum / Davranış |
|---|---|
| **Cron heartbeat** | [agentHeartbeat.js](services/scheduler/agentHeartbeat.js) — **Pazar 03:00 (TR)**: tüm aktif tenant + rakip taramalarını kuyruğa alır → **bitmelerini bekler** (`QueueEvents.waitUntilFinished`, sınırlı) → her tenant için trend + rapor. Worker sürecinde başlar. |
| **Trend & anomaly** | [trendEngine.js](services/analytics/trendEngine.js) — görünürlük açığı **>10 puan kötüleşti** → `CRITICAL` AnomalyLog + **varyasyonlu acil re-boost**; skor ani düştü → `WARNING`. |
| **Türkçe rapor** | [reportGenerator.js](services/notifications/reportGenerator.js) — son 7g veri → Gemini **3 cümlelik Türkçe** yönetici özeti → `WeeklyReport` (Gemini hata → şablon). |
| **A/B self-correction** | [boostEngine.js](services/boostEngine.js) `suggestVariantKeywords` — düşüşte Gemini'den **çeşitlenmiş** anahtar kelime; asset-gen işi `variation:true` bayrağıyla farklı JSON-LD üretir. |
| **Dashboard yüzeyi** | `GET /api/dashboard/tenants/:id` artık `latestReport` + `openAnomalies` döndürür. |

Otonom döngü: `cron → tarama → trend tespiti → (gerekirse) varyasyonlu re-boost → Türkçe rapor`.
Yeni modeller: `WeeklyReport`, `AnomalyLog` + `Severity` enum. Yeni env: `AGENT_CRON`, `AGENT_TZ`.
**Not:** cron tek instans varsayar (worker sürecinde); çoklu worker'da dağıtık kilit gerekir.

## Workspace & Subscription Usage Limits

Hiyerarşi: **Workspace** (ajans/hesap; `plan` FREE/PRO/AGENCY) → **Tenant** (GEO hedefi) + **User**. Sahiplik ve kullanım kotası workspace bazlıdır.

| Özellik | Konum / Davranış |
|---|---|
| **Plan kullanım koruması** | [usageGuard.js](middleware/usageGuard.js) — site, manuel tarama ve zamanlanmış tarama haklarını plan limitlerine göre rezerve eder; limit dolunca **402 Payment Required** |
| **Atomik kullanım kaydı** | [usageService.js](services/billing/usageService.js) — enqueue öncesi `UsageReservation`, başarıda `UsageEvent`, son hatada idempotent release |
| **Plan limitleri** | FREE: 1 site / toplam 1 manuel tarama / injector yok. PRO: 3 site / aylık 30 tarama / 5 rakip / injector. AGENCY: 25 site / aylık 300 tarama / 10 rakip / injector. |
| **Workspace RBAC** | [auth.js](middleware/auth.js) — JWT `workspaceId` taşır; `requireTenantAccess` tenant'ın workspace'ini kontrol eder; `Role.ADMIN` global (tüm workspace'ler) |
| **Billing API** | `GET /api/v1/billing/status` (plan, kullanım durumu, rezervasyonlar, ödemeler) · `POST /api/v1/billing/checkout` (yalnız PRO/AGENCY aboneliği) |
| **Injector erişimi** | FREE için ZIP indirme, edge anahtarı yönetimi ve edge çalışma zamanı kapalıdır; PRO/AGENCY plan kontrolünden geçer. |
| **Workspace-scoped erişim** | `/api/tenants` artık authed; CLIENT yalnız kendi workspace tenant'larını listeler/erişir |

Kullanım modelleri: `UsageReservation`, `UsageEvent` + `Plan` enum. **Göç notu:** kredi tablolarını kaldıran migration öncesinde eski kuyruk işleri bitirilmeli veya kuyruklar boşaltılmalıdır.
