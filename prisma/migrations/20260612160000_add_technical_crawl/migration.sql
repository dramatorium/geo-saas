-- Teknik SEO crawl (tam SEO paketi — Faz 4): kırık link + redirect zinciri +
-- duplicate içerik bulguları. Bir satır = bir tarama koşusu.
CREATE TABLE "TechnicalCrawl" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "results" JSONB NOT NULL,
    "brokenCount" INTEGER NOT NULL DEFAULT 0,
    "redirectCount" INTEGER NOT NULL DEFAULT 0,
    "duplicateCount" INTEGER NOT NULL DEFAULT 0,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TechnicalCrawl_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "TechnicalCrawl_tenantId_checkedAt_idx" ON "TechnicalCrawl"("tenantId", "checkedAt");

ALTER TABLE "TechnicalCrawl" ADD CONSTRAINT "TechnicalCrawl_tenantId_fkey"
FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
