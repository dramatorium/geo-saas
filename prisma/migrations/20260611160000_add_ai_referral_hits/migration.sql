-- AI motorlarından gelen ziyaret atfı (GEO gelir kanıtı).
-- Gizlilik: yalnız motor + landing path + yönlendiren host; IP/UA/tam referrer YOK.
CREATE TABLE "AiReferralHit" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "engine" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "referrerHost" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiReferralHit_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AiReferralHit_tenantId_createdAt_idx" ON "AiReferralHit"("tenantId", "createdAt");
CREATE INDEX "AiReferralHit_tenantId_engine_idx" ON "AiReferralHit"("tenantId", "engine");

ALTER TABLE "AiReferralHit" ADD CONSTRAINT "AiReferralHit_tenantId_fkey"
FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
