-- Persist user progress on recommended GEO actions and measure the next scan delta.
CREATE TABLE "ActionProgress" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "actionKey" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "priority" TEXT NOT NULL DEFAULT 'medium',
    "effort" TEXT NOT NULL DEFAULT 'medium',
    "expectedImpact" TEXT,
    "why" TEXT,
    "how" TEXT,
    "targetQueries" JSONB,
    "suggestedSections" JSONB,
    "createdScore" DOUBLE PRECISION,
    "completedAt" TIMESTAMP(3),
    "completedScore" DOUBLE PRECISION,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ActionProgress_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ActionProgress_tenantId_actionKey_key" ON "ActionProgress"("tenantId", "actionKey");
CREATE INDEX "ActionProgress_tenantId_completedAt_idx" ON "ActionProgress"("tenantId", "completedAt");
CREATE INDEX "ActionProgress_tenantId_updatedAt_idx" ON "ActionProgress"("tenantId", "updatedAt");

ALTER TABLE "ActionProgress"
ADD CONSTRAINT "ActionProgress_tenantId_fkey"
FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
