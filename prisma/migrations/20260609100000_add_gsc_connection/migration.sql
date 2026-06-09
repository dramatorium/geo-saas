-- Google Search Console bağlantısı (crawl/index sinyali #7).
-- Tenant başına bir property; refresh token AES-256-GCM ile ŞİFRELİ saklanır.
CREATE TABLE "GscConnection" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "propertyUrl" TEXT NOT NULL,
    "refreshTokenEnc" TEXT NOT NULL,
    "scope" TEXT,
    "status" TEXT NOT NULL DEFAULT 'CONNECTED',
    "lastSyncedAt" TIMESTAMP(3),
    "lastResult" JSONB,
    "lastError" TEXT,
    "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GscConnection_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GscConnection_tenantId_key" ON "GscConnection"("tenantId");

-- AddForeignKey
ALTER TABLE "GscConnection" ADD CONSTRAINT "GscConnection_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
