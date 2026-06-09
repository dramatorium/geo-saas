-- Immutable boost/re-boost history with before/after asset snapshots and rollback lineage.
CREATE TYPE "BoostRunStatus" AS ENUM ('GENERATED', 'DEPLOYED', 'VERIFIED', 'FAILED', 'ROLLED_BACK');

CREATE TABLE "BoostRun" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "status" "BoostRunStatus" NOT NULL DEFAULT 'GENERATED',
    "source" TEXT NOT NULL DEFAULT 'ASSET_GENERATION',
    "reason" TEXT,
    "targetQueries" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "focusTopics" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "context" JSONB,
    "beforeAssets" JSONB NOT NULL,
    "afterAssets" JSONB NOT NULL,
    "baselineScore" DOUBLE PRECISION,
    "rolledBackFromId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BoostRun_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "BoostRun_tenantId_createdAt_idx" ON "BoostRun"("tenantId", "createdAt");
CREATE INDEX "BoostRun_tenantId_status_idx" ON "BoostRun"("tenantId", "status");
CREATE INDEX "BoostRun_rolledBackFromId_idx" ON "BoostRun"("rolledBackFromId");

ALTER TABLE "BoostRun"
ADD CONSTRAINT "BoostRun_tenantId_fkey"
FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
