-- WordPress REST yayın bağlantısı — onaylı içerik taslaklarını tenant'ın sitesine
-- DRAFT olarak basan aktüatör. Application Password secretBox (AES-256-GCM) ile
-- ŞİFRELİ saklanır (appPasswordEnc). siteUrl host'u tenant.url host'uyla aynı olur.
CREATE TABLE "WpConnection" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "siteUrl" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "appPasswordEnc" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'CONNECTED',
    "lastPublishedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WpConnection_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WpConnection_tenantId_key" ON "WpConnection"("tenantId");

ALTER TABLE "WpConnection" ADD CONSTRAINT "WpConnection_tenantId_fkey"
FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
