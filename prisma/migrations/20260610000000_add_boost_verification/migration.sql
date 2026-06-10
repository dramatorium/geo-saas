-- Boost doğrulama & etki ölçüm motoru: canlı dağıtım kontrolü (DEPLOYED) +
-- 7 gün sonrası per-sorgu önce/sonra etki (VERIFIED). Hepsi additive/nullable.
ALTER TABLE "BoostRun" ADD COLUMN "baselineQueries" JSONB;
ALTER TABLE "BoostRun" ADD COLUMN "deployment" JSONB;
ALTER TABLE "BoostRun" ADD COLUMN "impact" JSONB;
ALTER TABLE "BoostRun" ADD COLUMN "verifyNote" TEXT;
ALTER TABLE "BoostRun" ADD COLUMN "deployedAt" TIMESTAMP(3);
ALTER TABLE "BoostRun" ADD COLUMN "verifiedAt" TIMESTAMP(3);

-- CreateIndex (DEPLOYED + deployedAt ile 7g+ adayları taramak için)
CREATE INDEX "BoostRun_status_deployedAt_idx" ON "BoostRun"("status", "deployedAt");
