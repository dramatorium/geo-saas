-- Persist only compact website content fingerprints for change-triggered Boost runs.
ALTER TABLE "Tenant"
ADD COLUMN "siteContentHash" TEXT,
ADD COLUMN "siteContentState" JSONB,
ADD COLUMN "siteContentScannedAt" TIMESTAMP(3),
ADD COLUMN "siteContentChangedAt" TIMESTAMP(3);
