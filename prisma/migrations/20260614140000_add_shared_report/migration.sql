-- Paylaşılabilir GEO+SEO sağlık raporu (#13): tek-tık üretilen, dondurulmuş,
-- public token'lı (login'siz /r/:token) snapshot. Ajans satış kozu.
CREATE TABLE "SharedReport" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3),

    CONSTRAINT "SharedReport_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SharedReport_token_key" ON "SharedReport"("token");
CREATE INDEX "SharedReport_tenantId_createdAt_idx" ON "SharedReport"("tenantId", "createdAt");
CREATE INDEX "SharedReport_expiresAt_idx" ON "SharedReport"("expiresAt");

ALTER TABLE "SharedReport" ADD CONSTRAINT "SharedReport_tenantId_fkey"
FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
