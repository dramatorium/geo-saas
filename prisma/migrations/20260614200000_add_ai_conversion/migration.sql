-- AI-kaynaklı dönüşüm (A2): AI motorundan gelen ziyaretin form/arama/satın alma vb.
-- dönüşüme dönüşmesi — "GEO gelir getiriyor mu?" kanıtı.
CREATE TABLE "AiConversion" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "engine" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "value" DECIMAL(12,2),
    "currency" TEXT,
    "path" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AiConversion_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AiConversion_tenantId_createdAt_idx" ON "AiConversion"("tenantId", "createdAt");
CREATE INDEX "AiConversion_tenantId_engine_idx" ON "AiConversion"("tenantId", "engine");

ALTER TABLE "AiConversion" ADD CONSTRAINT "AiConversion_tenantId_fkey"
FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
