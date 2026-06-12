-- SERP rank takibi (tam SEO paketi — Faz 3): SerpApi organic_results'tan tracked
-- sorgular için Google sıralaması zaman serisi. Bir satır = bir takip koşusu.
CREATE TABLE "SerpRankCheck" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "results" JSONB NOT NULL,
    "avgPosition" DOUBLE PRECISION,
    "rankedCount" INTEGER NOT NULL DEFAULT 0,
    "totalQueries" INTEGER NOT NULL DEFAULT 0,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SerpRankCheck_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "SerpRankCheck_tenantId_checkedAt_idx" ON "SerpRankCheck"("tenantId", "checkedAt");

ALTER TABLE "SerpRankCheck" ADD CONSTRAINT "SerpRankCheck_tenantId_fkey"
FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
