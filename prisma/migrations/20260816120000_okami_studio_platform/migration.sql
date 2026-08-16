-- OKAMI STUDIO — platformdan BAĞIMSIZ içerik/dağıtım katmanı.
--
-- NE EKLİYOR: sayfa seviyesinde içerik defteri (ContentDocument), önerilen
-- durum (ContentRevision), canlı durum (SeoConfiguration), analiz koşusu
-- (AnalysisRun), dağıtım hedefi + dağıtım + doğrulama (DeploymentTarget /
-- ContentDeployment / DeploymentVerification), connector kurulumu ve replay
-- koruması (ConnectorInstallation / ConnectorNonce), marka gerçeği
-- (BrandProfile).
--
-- NEYİ DEĞİŞTİRMİYOR: mevcut Tenant/AssetCache/BoostRun/ContentDraft akışına
-- DOKUNULMUYOR. Onlar site-geneli GEO varlık akışını yürütüyor ve canlıda
-- çalışıyor; bu blok SAYFA seviyesinde çalışan ayrı bir katman. Yalnız Tenant'a
-- ilişki (FK) ekleniyor, var olan hiçbir kolon değişmiyor veya düşmüyor.
--
-- GERİ UYUMLULUK: tüm tablolar YENİ, tüm ilişkiler yeni tabloda. Eski sürüm kod
-- bu tabloları hiç görmez, yani migration deploy edildikten sonra eski sürüm
-- kod da sorunsuz koşar (rollback güvenli).
--
-- ⚠️ SIR SAKLAMA: ConnectorInstallation.secretEnc AES-256-GCM ile ŞİFRELİ
--    (services/crypto/secretBox.js). Hash YETMEZ çünkü HMAC imzasını yeniden
--    hesaplamak ham sırrı gerektiriyor; gerekçe schema.prisma'da yazılı.
--
-- ⚠️ PG 12+ gerekli (prod postgres:16): `ALTER TYPE ... ADD VALUE` transaction
--    içinde çalışır, YENİ DEĞER aynı transaction'da KULLANILAMAZ. Bu dosya
--    JobType'a yalnız değer ekliyor, hiçbir satıra yazmıyor. Aynı desen daha
--    önce 20260814210000_jobtype_seo_crawl ile prod'da koştu.

-- CreateEnum
CREATE TYPE "ContentSourceType" AS ENUM ('CONNECTOR', 'URL', 'MANUAL');

-- CreateEnum
CREATE TYPE "RevisionState" AS ENUM ('DRAFT', 'REVIEW_REQUIRED', 'APPROVED', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "RevisionOrigin" AS ENUM ('HUMAN', 'GENERATED_DRAFT', 'IMPORTED');

-- CreateEnum
CREATE TYPE "ValidationState" AS ENUM ('PENDING', 'PASSED', 'FAILED');

-- CreateEnum
CREATE TYPE "DeploymentState" AS ENUM ('PENDING', 'DELIVERED', 'LIVE', 'VERIFIED', 'FAILED', 'ROLLED_BACK', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ConnectorType" AS ENUM ('WORDPRESS', 'EDGE', 'MANUAL');

-- CreateEnum
CREATE TYPE "ImpactState" AS ENUM ('UNMEASURED', 'PENDING', 'MEASURED');

-- CreateEnum
CREATE TYPE "AnalysisState" AS ENUM ('PENDING', 'RUNNING', 'COMPLETED', 'FAILED', 'DEGRADED');

-- AlterEnum
-- IF NOT EXISTS: migration'ın kısmi uygulanmış bir ortamda yeniden koşması
-- (elle müdahale, yarıda kalan deploy) enum çakışmasıyla düşmesin. Aynı yazım
-- 20260814210000_jobtype_seo_crawl'da kullanıldı.
ALTER TYPE "JobType" ADD VALUE IF NOT EXISTS 'STUDIO_AI_WRITE';

-- CreateTable
CREATE TABLE "BrandProfile" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "legalName" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "address" TEXT,
    "serviceAreas" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "offerings" JSONB,
    "warrantyTerms" TEXT,
    "deliveryTerms" TEXT,
    "foundingYear" INTEGER,
    "certifications" JSONB,
    "bannedPhrases" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "disallowedClaims" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "toneOfVoice" TEXT,
    "lockedFields" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BrandProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContentDocument" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "canonicalUrl" TEXT NOT NULL,
    "canonicalUrlKey" TEXT NOT NULL,
    "title" TEXT,
    "sourceType" "ContentSourceType" NOT NULL DEFAULT 'URL',
    "externalDocumentId" TEXT,
    "externalSiteId" TEXT,
    "connectorType" "ConnectorType",
    "connectorMetadata" JSONB,
    "currentRevisionId" TEXT,
    "contentFingerprint" TEXT,
    "analysisVersion" INTEGER NOT NULL DEFAULT 0,
    "discoveredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContentDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContentRevision" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "state" "RevisionState" NOT NULL DEFAULT 'DRAFT',
    "origin" "RevisionOrigin" NOT NULL DEFAULT 'HUMAN',
    "revisionNumber" INTEGER NOT NULL,
    "seo" JSONB NOT NULL,
    "bodyHtml" TEXT,
    "rationale" TEXT,
    "claims" JSONB,
    "contentHash" TEXT NOT NULL,
    "validationState" "ValidationState" NOT NULL DEFAULT 'PENDING',
    "validationReport" JSONB,
    "validatedAt" TIMESTAMP(3),
    "validationAttempts" INTEGER NOT NULL DEFAULT 0,
    "autoFixRounds" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "supersededAt" TIMESTAMP(3),
    "supersededById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContentRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SeoConfiguration" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "title" TEXT,
    "metaDescription" TEXT,
    "canonicalUrl" TEXT,
    "robotsIndex" BOOLEAN NOT NULL DEFAULT true,
    "robotsFollow" BOOLEAN NOT NULL DEFAULT true,
    "ogTitle" TEXT,
    "ogDescription" TEXT,
    "ogImageUrl" TEXT,
    "twitterCard" TEXT,
    "schemaJson" JSONB,
    "llmsTxt" TEXT,
    "sourceRevisionId" TEXT,
    "contentHash" TEXT,
    "liveAt" TIMESTAMP(3),
    "lastKnownGood" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SeoConfiguration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnalysisRun" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "documentId" TEXT,
    "scope" TEXT NOT NULL,
    "state" "AnalysisState" NOT NULL DEFAULT 'PENDING',
    "analysisVersion" INTEGER NOT NULL DEFAULT 1,
    "engine" TEXT NOT NULL,
    "engineVersion" TEXT,
    "degraded" BOOLEAN NOT NULL DEFAULT false,
    "degradedReason" TEXT,
    "findings" JSONB,
    "metrics" JSONB,
    "score" DOUBLE PRECISION,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "AnalysisRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeploymentTarget" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "connectorType" "ConnectorType" NOT NULL,
    "label" TEXT NOT NULL,
    "config" JSONB,
    "capabilities" JSONB NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DeploymentTarget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContentDeployment" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "revisionId" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "connectorType" "ConnectorType" NOT NULL,
    "state" "DeploymentState" NOT NULL DEFAULT 'PENDING',
    "manifest" JSONB NOT NULL,
    "manifestHash" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "receipt" JSONB,
    "deliveredAt" TIMESTAMP(3),
    "liveAt" TIMESTAMP(3),
    "verifiedAt" TIMESTAMP(3),
    "failedAt" TIMESTAMP(3),
    "failureReason" TEXT,
    "rollbackOfId" TEXT,
    "impactState" "ImpactState" NOT NULL DEFAULT 'UNMEASURED',
    "impactBaseline" JSONB,
    "impact" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContentDeployment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeploymentVerification" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "deploymentId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "passed" BOOLEAN NOT NULL,
    "observed" JSONB,
    "expectedHash" TEXT,
    "observedHash" TEXT,
    "note" TEXT,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeploymentVerification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConnectorInstallation" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "connectorType" "ConnectorType" NOT NULL,
    "externalSiteId" TEXT,
    "secretHash" TEXT NOT NULL,
    "secretEnc" TEXT NOT NULL,
    "secretHint" TEXT,
    "version" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "capabilities" JSONB,
    "lastHealth" JSONB,
    "lastSeenAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConnectorInstallation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConnectorNonce" (
    "id" TEXT NOT NULL,
    "installationId" TEXT NOT NULL,
    "nonce" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConnectorNonce_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BrandProfile_tenantId_key" ON "BrandProfile"("tenantId");

-- CreateIndex
CREATE INDEX "ContentDocument_tenantId_isActive_idx" ON "ContentDocument"("tenantId", "isActive");

-- CreateIndex
CREATE INDEX "ContentDocument_tenantId_connectorType_idx" ON "ContentDocument"("tenantId", "connectorType");

-- CreateIndex
CREATE UNIQUE INDEX "ContentDocument_tenantId_canonicalUrlKey_key" ON "ContentDocument"("tenantId", "canonicalUrlKey");

-- CreateIndex
CREATE INDEX "ContentRevision_tenantId_state_idx" ON "ContentRevision"("tenantId", "state");

-- CreateIndex
CREATE INDEX "ContentRevision_documentId_createdAt_idx" ON "ContentRevision"("documentId", "createdAt");

-- CreateIndex
CREATE INDEX "ContentRevision_tenantId_validationState_idx" ON "ContentRevision"("tenantId", "validationState");

-- CreateIndex
CREATE UNIQUE INDEX "ContentRevision_documentId_revisionNumber_key" ON "ContentRevision"("documentId", "revisionNumber");

-- CreateIndex
CREATE UNIQUE INDEX "SeoConfiguration_documentId_key" ON "SeoConfiguration"("documentId");

-- CreateIndex
CREATE INDEX "SeoConfiguration_tenantId_idx" ON "SeoConfiguration"("tenantId");

-- CreateIndex
CREATE INDEX "AnalysisRun_tenantId_startedAt_idx" ON "AnalysisRun"("tenantId", "startedAt");

-- CreateIndex
CREATE INDEX "AnalysisRun_documentId_startedAt_idx" ON "AnalysisRun"("documentId", "startedAt");

-- CreateIndex
CREATE INDEX "AnalysisRun_tenantId_scope_state_idx" ON "AnalysisRun"("tenantId", "scope", "state");

-- CreateIndex
CREATE INDEX "DeploymentTarget_tenantId_isActive_idx" ON "DeploymentTarget"("tenantId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "DeploymentTarget_tenantId_connectorType_label_key" ON "DeploymentTarget"("tenantId", "connectorType", "label");

-- CreateIndex
CREATE UNIQUE INDEX "ContentDeployment_idempotencyKey_key" ON "ContentDeployment"("idempotencyKey");

-- CreateIndex
CREATE INDEX "ContentDeployment_tenantId_state_idx" ON "ContentDeployment"("tenantId", "state");

-- CreateIndex
CREATE INDEX "ContentDeployment_documentId_createdAt_idx" ON "ContentDeployment"("documentId", "createdAt");

-- CreateIndex
CREATE INDEX "ContentDeployment_targetId_state_idx" ON "ContentDeployment"("targetId", "state");

-- CreateIndex
CREATE INDEX "ContentDeployment_rollbackOfId_idx" ON "ContentDeployment"("rollbackOfId");

-- CreateIndex
CREATE INDEX "DeploymentVerification_deploymentId_checkedAt_idx" ON "DeploymentVerification"("deploymentId", "checkedAt");

-- CreateIndex
CREATE INDEX "DeploymentVerification_tenantId_kind_checkedAt_idx" ON "DeploymentVerification"("tenantId", "kind", "checkedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ConnectorInstallation_secretHash_key" ON "ConnectorInstallation"("secretHash");

-- CreateIndex
CREATE INDEX "ConnectorInstallation_tenantId_connectorType_idx" ON "ConnectorInstallation"("tenantId", "connectorType");

-- CreateIndex
CREATE INDEX "ConnectorInstallation_tenantId_status_idx" ON "ConnectorInstallation"("tenantId", "status");

-- CreateIndex
CREATE INDEX "ConnectorNonce_expiresAt_idx" ON "ConnectorNonce"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "ConnectorNonce_installationId_nonce_key" ON "ConnectorNonce"("installationId", "nonce");

-- AddForeignKey
ALTER TABLE "BrandProfile" ADD CONSTRAINT "BrandProfile_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentDocument" ADD CONSTRAINT "ContentDocument_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentRevision" ADD CONSTRAINT "ContentRevision_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "ContentDocument"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeoConfiguration" ADD CONSTRAINT "SeoConfiguration_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "ContentDocument"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnalysisRun" ADD CONSTRAINT "AnalysisRun_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnalysisRun" ADD CONSTRAINT "AnalysisRun_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "ContentDocument"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeploymentTarget" ADD CONSTRAINT "DeploymentTarget_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentDeployment" ADD CONSTRAINT "ContentDeployment_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "ContentDocument"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentDeployment" ADD CONSTRAINT "ContentDeployment_revisionId_fkey" FOREIGN KEY ("revisionId") REFERENCES "ContentRevision"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentDeployment" ADD CONSTRAINT "ContentDeployment_targetId_fkey" FOREIGN KEY ("targetId") REFERENCES "DeploymentTarget"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeploymentVerification" ADD CONSTRAINT "DeploymentVerification_deploymentId_fkey" FOREIGN KEY ("deploymentId") REFERENCES "ContentDeployment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConnectorInstallation" ADD CONSTRAINT "ConnectorInstallation_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConnectorNonce" ADD CONSTRAINT "ConnectorNonce_installationId_fkey" FOREIGN KEY ("installationId") REFERENCES "ConnectorInstallation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
