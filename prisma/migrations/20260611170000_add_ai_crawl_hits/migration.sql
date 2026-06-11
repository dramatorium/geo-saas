-- AI tarayıcı (GPTBot/ClaudeBot/PerplexityBot…) ziyaret kaydı — "AI seni tarıyor" öncü göstergesi.
-- DİKKAT: User-Agent taklit edilebilir (beyan, kesin kanıt değil).
CREATE TABLE "AiCrawlHit" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "bot" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiCrawlHit_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AiCrawlHit_tenantId_createdAt_idx" ON "AiCrawlHit"("tenantId", "createdAt");
CREATE INDEX "AiCrawlHit_tenantId_bot_idx" ON "AiCrawlHit"("tenantId", "bot");

ALTER TABLE "AiCrawlHit" ADD CONSTRAINT "AiCrawlHit_tenantId_fkey"
FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
