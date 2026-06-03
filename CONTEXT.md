# CONTEXT — "GEO SAAS"

**ROLE:** Principal Backend & AI Architect on an ongoing project. Local filesystem access. Root: `/Users/dragonlord/Desktop/geo-saas`.

**CRITICAL RULES**
1. **Don't rewrite working logic** — build on top of it (~5,000 lines verified).
2. **Build OUTWARD, not deeper.** Backend/engine ~80% done; what's missing is the *product* (frontend, payment, hosting), not more backend depth.
3. **Be honest** about live-verified vs. skeleton. Never overclaim.
4. **Turkish market** — generated content (llms.txt, reports, schema) must be Turkish.

---

## WHAT THIS IS
Multi-tenant, credit-metered, **autonomous** GEO (Generative Engine Optimization) SaaS backend for the **Turkish market**. Makes a business more citable in AI engines (ChatGPT/Gemini/Perplexity) by generating JSON-LD + `llms.txt`, deploying them server-side, measuring AI citation rate, and autonomously re-optimizing.

## STACK
Node.js/Express (ESM) · Prisma/PostgreSQL · Redis · BullMQ · Cloudflare Worker (HTMLRewriter) · Python/FastAPI microservice · WordPress plugin (PHP).

## CURRENT PRODUCTION STATUS (2026-06-03)
- **Live URL:** `https://api.ogrehub.com/app.html`; health endpoint `https://api.ogrehub.com/api/health` returns `{"error":false,"status":"ok","service":"geo-saas"}`.
- **VPS:** Hostinger KVM 2, Ubuntu 24.04, IP `187.124.176.114`, app path `/opt/geo-saas`. DNS: `api.ogrehub.com -> 187.124.176.114`; `www.ogrehub.com` is intentionally left for a future marketing/landing site.
- **Runtime:** Docker Compose services `caddy`, `api`, `worker`, `semantic`, `postgres`, `redis`. Caddy owns HTTPS/Let's Encrypt. The Caddyfile on the server has a real ACME email and `api.ogrehub.com`; **never overwrite server `.env` or `Caddyfile` during deploy**.
- **Deploy:** use local `./deploy.sh` or `./geo.sh -> 1`. It archives committed `HEAD`, sends it to the VPS, preserves `.env` + `Caddyfile`, takes a pre-deploy Postgres dump, rebuilds `api + worker`, then health-checks and rolls back on failure. Important fix: `dd40fa6` closed `pg_dump` stdin (`</dev/null`) so the SSH heredoc continues to `tar/build`.
- **Ops console:** local `./geo.sh` shows health/logs/containers/restart/NLP rebuild/DB backup. "Otomatik güncelleme kurulu değil" is expected: GitHub remote + CI/CD is **not installed yet**.
- **Production DB:** fresh VPS Postgres; local users/tenants/edge keys are not migrated. Production users must register/login and create new tenants + new Edge keys. Old local/tunnel keys do not work in production.
- **Current public frontend:** no-build `public/app.html`/`public/app.js`, Turkish, dark/light theme toggle live-deployed (`f23df89`), theme saved in `localStorage`.

## ARCHITECTURE — 2 Node processes + sidecars
- **API** (`npm start` → `server.js`, :3000) — HTTP, auth, credit guard, enqueues jobs.
- **Worker** (`npm run worker` → `services/queue/worker.js`) — BullMQ consumers + weekly cron (node-cron).
- **Postgres** (data) · **Redis** (BullMQ + cache/rate-limit) · **Python FastAPI** (:8000, heavy NLP) · **Cloudflare Worker** (edge injection) · **WP plugin** (alt deploy channel).

## DATA MODEL (`prisma/schema.prisma` — 16 models, 11 enums)
`Workspace`(credits, plan FREE/PRO/AGENCY) → `Tenant`(workspace-scoped GEO target: `@@unique([workspaceId,url])`, businessType, industryKeywords, llmsTxtContent, semanticSimilarityScore, sentimentScore, extractedEntities, googleRating/googleReviewCount/reviewData, sameAsLinks, faqItems) + `User`(RBAC ADMIN/CLIENT, workspace-scoped, emailVerifiedAt). Plus `AssetCache`, `CitationMetric`, `Competitor`, `BenchmarkingResult`, `ComparisonMetric`, `WeeklyReport`, `AnomalyLog`, `JobQueueTracker`, `CreditLog`, `EdgeApiKey` (tenant-scoped hashed edge credentials), `AuthToken` (hashed, expiring, single-use email verify/reset tokens), `Payment` (Iyzico provider ref, package, amount, PENDING/PAID/FAILED, idempotent provisioning audit).
`CreditReservation` tracks queued paid jobs: credits are reserved at enqueue time, consumed on worker success, and released/refunded on final failure or DLQ parking.

## CAPABILITIES (built)
- **Onboarding** — `services/onboarding.js` + `services/boost/semanticExtractor.js` (cheerio + Gemini → Turkish `llms.txt`).
- **Boost gen** — `services/boostEngine.js` (Turkish JSON-LD via `SCHEMA_TYPE_RULES`; `generateLlmTxt`; Gemini A/B keywords) + `services/boost/inject.js`. Review-aware: if `businessData.reviews` present, injects Schema.org `aggregateRating` + `review` into JSON-LD and a "Müşteri Değerlendirmeleri" section into llms.txt (backward-compatible: no reviews → unchanged). **sameAs entity linking**: `services/boost/sameAs.js` extracts the business's social/entity profile URLs (Instagram/FB/LinkedIn/X/YouTube/Wikipedia/Wikidata) from its own site HTML (excludes share/intent links), stores on `Tenant.sameAsLinks`, and boostEngine fills the previously-empty JSON-LD `sameAs`. Wired into onboarding before asset-gen. ✅ verified live (extracted real IG profile from a real site). **FAQ schema**: `services/boost/faqGenerator.js` generates grounded Turkish Q&A via Gemini (answers must stick to scraped site content — no invented prices/hours; invalid/empty → no FAQ, "empty > wrong"), stored on `Tenant.faqItems`, boostEngine emits Schema.org `FAQPage` JSON-LD. Wired into onboarding before asset-gen. ✅ live-verified grounded generation (6 real Q&A, no hallucination).
- **Google reviews signal** — `services/reviews/googlePlaces.js` (new Places API v1 `places:searchText`): `refreshTenantReviews()` finds the business by name+location, stores rating + reviewCount + up to 5 reviews on `Tenant` (`googleRating`/`googleReviewCount`/`reviewData`). Wired into onboarding **before** asset-gen so JSON-LD carries `aggregateRating`. Graceful: no `GOOGLE_PLACES_API_KEY` → silently skipped (no fake data). ✅ provider parse + boostEngine injection verified; real API activates when key is set.
- **AI citation tracking (moat) — MULTI-ENGINE** — `services/citation/{gemini.js,detect.js}` + `services/citation/engines/` (pluggable adapters: Gemini reused + OpenAI/Perplexity). `engines/index.js` `runBrandScan()` queries every enabled engine (those with an API key; filtered by `CITATION_ENGINES`), returns a per-engine breakdown + pooled score; an engine that errors is skipped (graceful). Stored in `CitationMetric.selfMentions.byEngine`; weekly report shows per-engine visibility. Engines without a key are **silently skipped (no fake scores)**. ✅ orchestration + Gemini + OpenAI live-verified; Perplexity activates when key is set. `detect.js` **v1**: word-boundary + TR-suffix matching (no "Acmexyz"→"acme" false positives) + host-based `cited` (no "notacme.com"→"acme.com" false positives) — 15/15 unit tests. **Fair benchmark**: tenant AND competitors are scored on the SAME brand-neutral, location-aware category queries (`buildCategoryQueries`, e.g. "en iyi Rize çiçekçi öner") — fixes the old artifact where competitors were queried by name (auto-100%) vs tenant generic, which made `clientGap` meaningless.
- **Generative LLM fallback** — `services/llm/generate.js` `generate(prompt, opts)`: tries Gemini first, on 429/quota/5xx falls back to OpenAI (`OPENAI_GEN_MODEL`=gpt-4o-mini for grounding:false, the search engine adapter for grounding:true). Used by all GENERATIVE callers (FAQ, llms.txt, report, variant keywords, competitor discovery) — NOT the citation measurement engines (those stay provider-pure). Gemini gets `maxRetries:0` when OpenAI is available → ~2s fail-fast fallback (vs 35s backoff). ✅ live-verified: with Gemini quota exhausted, FAQ + competitor discovery succeeded via OpenAI on a real site.
- **Competitor discovery + benchmark** — `services/analytics/{discoveryEngine.js,competitorEngine.js,trendEngine.js}`.
- **Autonomous agent** — `services/scheduler/agentHeartbeat.js` (weekly cron Sun 03:00 TR: scan tenants+competitors → refresh content-gap → trend detect → AI-driven auto re-boost → Turkish weekly report). ✅ full weekly run exercised end-to-end (live, ~219s, produced real CitationMetric + BenchmarkingResult + Turkish WeeklyReport; graceful under Gemini 429s). Latest improvement: `services/analytics/aiStrategist.js` feeds real tenant signals (failed queries, leading competitors, content gap, missing assets) into the LLM fallback layer to produce a grounded diagnosis + targeted keywords/focus topics; `trendEngine.strategicReboost()` logs the diagnosis to `AnomalyLog` and falls back to old rule-based variation if the LLM is unavailable. ✅ live-verified on a real tenant with Rize florist keywords.
- **Semantic NLP (Python)** — `geo-semantic-service/` (`nlp.py`): **REAL** scores — multilingual cosine (`paraphrase-multilingual-MiniLM-L12-v2`) + Türkçe sentiment (`savasy/bert-base-turkish-sentiment-cased`) + spaCy NER (`xx_ent_wiki_sm`). Lazy-loaded, per-feature graceful degrade. NER is the weak link (tiny model mislabels TR entities). Bridge: `services/analytics/pythonBridge.js` (`refreshTenantSemantics()` scrapes rivals' real page text for a meaningful cosine; Python-down → null fallback, no crash). Wired into onboarding + weekly report + agent re-boost (content-gap trigger, threshold `CONTENT_GAP_THRESHOLD`=0.45).
- **Workspace + credit metering** — `services/billing/creditService.js` (atomic) + cost-aware `middleware/creditGuard.js` (402 if workspace lacks the operation cost: onboarding 5, scan 1, comparison 2). ✅ Production hardening: public tenant jobs now reserve credits before BullMQ enqueue, consume the reservation on successful worker completion, and release/refund idempotently on enqueue failure, final job failure, or circuit-breaker DLQ parking. Legacy/internal jobs without a reservation keep the old atomic deduct fallback.
- **Real billing path** — `config/plans.js` server-side credit/plan catalog + `POST /api/v1/billing/checkout` Iyzico Checkout Form init + `POST /api/v1/billing/iyzico/callback` retrieve-based confirmation + signed `POST /api/v1/billing/webhook` (`X-IYZ-SIGNATURE-V3`). Callback calls Iyzico CF retrieve (`/payment/iyzipos/checkoutform/auth/ecom/detail`) and webhook/callback share the same guarded `Payment.status` transition; duplicate SUCCESS notifications do not double-credit. Sandbox default is `https://sandbox-api.iyzipay.com`; real keys required only in production.
- **RBAC** — `middleware/auth.js` (JWT carries workspaceId; `requireTenantAccess`; ADMIN global).
- **Self-serve auth API + real email delivery** — `POST /api/auth/register` creates a FREE workspace + first ADMIN user with starter credits, and hashed single-use expiring tokens power email verification/password reset. `services/mailer.js` sends Turkish HTML/plain-text emails through SMTP (`nodemailer`) when `MAIL_*` env is configured; dev without SMTP keeps a clear log fallback and never breaks signup/reset.
- **Rate limiting** — `middleware/rateLimiters.js` (express-rate-limit + redis, fail-open).
- **Circuit breaker + DLQ** — `services/queue/circuitBreaker.js` (3× ETIMEDOUT/5xx per tenant → open 1h → DLQ). Not tripped live.
- **Deep health** — `GET /api/v1/health/deep` (db/redis/queueLag/gemini).
- **Production deploy/ops baseline** — single-VPS Docker Compose deploy is live and verified on `api.ogrehub.com` with Caddy HTTPS, `./deploy.sh` safe archive deploy (preserves `.env` + `Caddyfile`, pre-deploy Postgres dump, health-gated rollback for api+worker), `./geo.sh` operator menu, and `scripts/ops/{backup-db,healthcheck,install-cron}.sh` for daily DB backups + basic health monitoring. This is still a VPS/manual-ops baseline, not full CI/CD/observability/off-server backups.
- **Edge delivery** — `workers/geo-inject-worker.js` (Cloudflare: HTMLRewriter JSON-LD inject [Path B, DO NOT BREAK] + Path A serves `/llms.txt`). CF runtime not runnable locally.
- **Edge API** — `controllers/edgeController.js`: `GET /api/(v1/)edge/{assets,llms-txt}/:tenantId` (`x-edge-key` tenant-scoped auth + legacy `x-edge-secret` fallback + Redis cache). Edge key management: `POST/GET /api/v1/edge/tenants/:tenantId/keys`, `DELETE /api/v1/edge/tenants/:tenantId/keys/:keyId`.
- **WP plugin** — `wp-plugin/geo-saas-injector/` (PHP; settings, wp_head JSON-LD, /llms.txt, transient cache). Uses per-tenant `x-edge-key` (v1.1.0+; consistent with the Cloudflare worker). `php -l` clean + edge API contract live-verified (x-edge-key → 200 + scriptBlock; bad key → 401). Real WP tests succeeded on Lagant Yapı and Karanfil Çiçekçilik: `/llms.txt` opens, source contains `GEO SaaS` JSON-LD, edge key `lastUsedAt` updates. For production, plugin API URL must be `https://api.ogrehub.com`, not the old `trycloudflare` tunnel.

## API SURFACE
- Auth: `POST /api/auth/register`, `POST /api/auth/verify-email`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`, `POST /api/auth/login`, `POST /api/auth/users` (ADMIN)
- Tenants (authed + workspace-scoped + creditGuard): `POST /api/tenants` (onboard), `GET /`, `GET /:id`, `POST /:id/scan`, `POST /:id/compare`
- Dashboard: `GET /api/dashboard/overview` (ADMIN), `GET /api/dashboard/tenants/:id`
- Insights: `GET /api/v1/insights/:tenantId` · Billing: `GET /api/v1/billing/status`, `POST /api/v1/billing/checkout`, `POST /api/v1/billing/iyzico/callback`, `POST /api/v1/billing/webhook`, `POST /api/v1/billing/add-test-credits`
- Edge: `GET /api/v1/edge/assets/:tenantId`, `GET /api/v1/edge/llms-txt/:tenantId`, `POST/GET /api/v1/edge/tenants/:tenantId/keys`, `DELETE /api/v1/edge/tenants/:tenantId/keys/:keyId`
- Health: `GET /api/health`, `GET /api/v1/health/deep`
- Legacy (first demo): `POST /api/audit`, `POST /api/boost`, `GET /api/deployments`

## LOCAL DEV (set up via brew)
- **node** (not on PATH): `/Users/dragonlord/.nvm/versions/node/v24.16.0/bin/{node,npm}`
- **Postgres 16**: start with `LC_ALL=en_US.UTF-8 pg_ctl -D /opt/homebrew/var/postgresql@16 -l /tmp/geo-pg.log -w start`. Role `postgres`, DB `geosaas`.
- **Redis**: `/opt/homebrew/opt/redis/bin/redis-server --daemonize yes`
- **Python 3.14** venv at `geo-semantic-service/.venv` (REAL NLP installed: sentence-transformers/transformers/torch/spacy + `xx_ent_wiki_sm`, all cp314 wheels). Run: `cd geo-semantic-service && .venv/bin/uvicorn main:app --port 8000`. **WARM UP FIRST**: `POST /warm-up` — cold first request lazy-loads ~900MB into RAM and blows the bridge's 5s timeout (→ false null scores). Models cached on disk.
- **.env**: copy `.env.example`. `config/env.js` validates runtime config and masks secrets in boot logs. Production requires DB/Redis/JWT/EDGE/Gemini. Iyzico and SMTP are env-driven but gracefully optional at boot: checkout returns a Turkish "ödeme yapılandırılmamış" error if Iyzico keys are absent; email falls back to clear logger links if SMTP is absent.
- **Schema changes**: `npx prisma db push` (no migration history yet).
- **Smoke test**: `node scripts/smoke.js` (seeds workspace+CLIENT, logs in, onboards a URL, polls DB). Tenant URLs are workspace-scoped; the same URL can exist in multiple workspaces without leaking visibility across accounts.

## HONEST GAPS / BACKLOG (priority)
**🔴 Make it a real product:**
- **Frontend / dashboard — MVP** (`public/app.html` + `public/app.js`, no-build Tailwind CDN, Turkish, served at `/app.html`): login/register, dark/light theme toggle, dashboard (credit + tenant list + recent credit reservations + onboard URL), tenant detail (AI-visibility score + competitors + content-gap + signals + assets, trigger scan + injector setup with Edge key creation and WordPress/Cloudflare/manual install values). Talks to the JSON API with JWT in localStorage. Still minimal: no billing UI, no guided onboarding wizard, no forgot/reset/verify screens, no admin console, limited polish.
- **Self-serve auth frontend** (backend register/verify/reset API + SMTP email delivery exists; needs UI screens and production SMTP credentials).
- **Payment frontend + live Iyzico merchant setup** (backend Iyzico checkout + retrieve callback + webhook path exists and is sandbox-capable; needs real merchant keys, webhook signature feature enabled, HTTPS callback/webhook/result URLs, and buyer/company billing profile collection).
- ~~**Multi-engine citation**~~ ✅ DONE (pluggable engines: Gemini live + OpenAI/Perplexity adapters, key-gated, per-engine breakdown in metric + report). Follow-up: AI Overviews/Bing engines; real API keys for OpenAI/Perplexity to activate them.
**🟠 Production-readiness:** tests + CI (zero) · GitHub remote + CI/CD not installed · `prisma migrate` (vs db push) · SSRF protection · gemini.js 503 retry (only 429 now) · DLQ re-drive · observability (Sentry/metrics) · off-server backups + uptime alerting · production SMTP/Iyzico credentials · KVKK/ToS.
**🟡 NLP follow-ups (from real-NLP work):** add a weekly **cooldown** so the content-gap re-boost doesn't fire every week if overlap never improves · stronger TR NER model (`xx_ent_wiki_sm` mislabels entities).

## BUSINESS REALITY (be honest)
Live production infrastructure exists and the WordPress injector has been manually verified on real sites, but there are **no paying customers and no paid validation yet**. Boost mechanism is **plausible but still commercially/universally UNPROVEN** — before/after AI citation lift has not been measured over time with a controlled customer deployment. Schema/llms.txt are modest levers; AI citation depends heavily on off-site authority (Wikipedia, reviews, backlinks) this tool doesn't fully address. **Real bottleneck: get ONE real pilot/customer through signup → site add → injector → repeated scans → measurable lift, not more backend depth.** Competitors funded (Visby AI, Maxeo, Listaim 500+ users).

## DOCS
`PRD.md` (strategy/market), `BACKEND.md` (architecture + run guide), this file.

> Note: Git repo now exists on `main`; initial commit `cb4b2e8` captured the current backend. Two agents (Claude + Codex) edit this folder — use `git status` before work, keep changes scoped, and commit safe checkpoints to avoid clobbering. This file is the shared brief; keep it current. Latest known important commits: `dd62ec2` AI strategist, `dd40fa6` deploy stdin fix, `f23df89` light theme, `77c13b4` production ops baseline, `617b45a` Redis rate-limit startup race fix.
