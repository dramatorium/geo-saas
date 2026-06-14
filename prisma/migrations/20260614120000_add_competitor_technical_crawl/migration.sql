-- Rakip teknik crawl (#12-B): TechnicalCrawl bir rakibe ait olabilir.
-- competitorId null = tenant'ın kendi sitesi; set = rakip crawl.
ALTER TABLE "TechnicalCrawl" ADD COLUMN "competitorId" TEXT;

CREATE INDEX "TechnicalCrawl_competitorId_idx" ON "TechnicalCrawl"("competitorId");

ALTER TABLE "TechnicalCrawl" ADD CONSTRAINT "TechnicalCrawl_competitorId_fkey"
FOREIGN KEY ("competitorId") REFERENCES "Competitor"("id") ON DELETE CASCADE ON UPDATE CASCADE;
