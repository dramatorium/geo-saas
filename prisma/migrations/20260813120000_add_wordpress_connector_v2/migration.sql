-- Connector v2: signed WordPress installation/deployment receipts plus a
-- persistent nonce ledger. Credentials remain in EdgeApiKey as one-way hashes;
-- none of these tables stores the raw edge key or request signature.

CREATE TABLE "WordPressInstallation" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "instanceId" TEXT NOT NULL,
    "origin" TEXT NOT NULL,
    "pluginVersion" TEXT,
    "wordpressVersion" TEXT,
    "phpVersion" TEXT,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastReceiptAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WordPressInstallation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "WpDeploymentReceipt" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "installationId" TEXT NOT NULL,
    "boostRunId" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "protocolVersion" INTEGER NOT NULL DEFAULT 2,
    "revision" TEXT NOT NULL,
    "origin" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "assets" JSONB NOT NULL,
    "capabilities" JSONB NOT NULL,
    "diagnostics" JSONB NOT NULL,
    "requestHash" TEXT NOT NULL,
    "storedAt" TIMESTAMP(3),
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WpDeploymentReceipt_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "WpConnectorNonce" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "edgeKeyId" TEXT NOT NULL,
    "nonceHash" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WpConnectorNonce_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WordPressInstallation_instanceId_key"
ON "WordPressInstallation"("instanceId");
CREATE INDEX "WordPressInstallation_tenantId_idx"
ON "WordPressInstallation"("tenantId");
CREATE INDEX "WordPressInstallation_tenantId_lastSeenAt_idx"
ON "WordPressInstallation"("tenantId", "lastSeenAt");

CREATE UNIQUE INDEX "WpDeploymentReceipt_boostRunId_key"
ON "WpDeploymentReceipt"("boostRunId");
CREATE UNIQUE INDEX "WpDeploymentReceipt_idempotencyKey_key"
ON "WpDeploymentReceipt"("idempotencyKey");
CREATE INDEX "WpDeploymentReceipt_tenantId_receivedAt_idx"
ON "WpDeploymentReceipt"("tenantId", "receivedAt");
CREATE INDEX "WpDeploymentReceipt_installationId_receivedAt_idx"
ON "WpDeploymentReceipt"("installationId", "receivedAt");
CREATE INDEX "WpDeploymentReceipt_requestHash_idx"
ON "WpDeploymentReceipt"("requestHash");

CREATE UNIQUE INDEX "WpConnectorNonce_nonceHash_key"
ON "WpConnectorNonce"("nonceHash");
CREATE INDEX "WpConnectorNonce_tenantId_createdAt_idx"
ON "WpConnectorNonce"("tenantId", "createdAt");
CREATE INDEX "WpConnectorNonce_edgeKeyId_idx"
ON "WpConnectorNonce"("edgeKeyId");
CREATE INDEX "WpConnectorNonce_expiresAt_idx"
ON "WpConnectorNonce"("expiresAt");

ALTER TABLE "WordPressInstallation"
ADD CONSTRAINT "WordPressInstallation_tenantId_fkey"
FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WpDeploymentReceipt"
ADD CONSTRAINT "WpDeploymentReceipt_tenantId_fkey"
FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WpDeploymentReceipt"
ADD CONSTRAINT "WpDeploymentReceipt_installationId_fkey"
FOREIGN KEY ("installationId") REFERENCES "WordPressInstallation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WpDeploymentReceipt"
ADD CONSTRAINT "WpDeploymentReceipt_boostRunId_fkey"
FOREIGN KEY ("boostRunId") REFERENCES "BoostRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WpConnectorNonce"
ADD CONSTRAINT "WpConnectorNonce_tenantId_fkey"
FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WpConnectorNonce"
ADD CONSTRAINT "WpConnectorNonce_edgeKeyId_fkey"
FOREIGN KEY ("edgeKeyId") REFERENCES "EdgeApiKey"("id") ON DELETE CASCADE ON UPDATE CASCADE;
