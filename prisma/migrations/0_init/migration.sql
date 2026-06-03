-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "BusinessType" AS ENUM ('Florist', 'Restaurant', 'OnlineStore', 'Store', 'LegalService', 'RealEstateAgent', 'Dentist', 'MedicalBusiness', 'BeautySalon', 'LodgingBusiness', 'EducationalOrganization', 'AutomotiveBusiness', 'ProfessionalService', 'SoftwareApplication', 'Organization');

-- CreateEnum
CREATE TYPE "AssetType" AS ENUM ('JSON_LD', 'LLMS_TXT');

-- CreateEnum
CREATE TYPE "JobType" AS ENUM ('ONBOARDING', 'CITATION_SCAN', 'ASSET_GEN', 'COMPARISON');

-- CreateEnum
CREATE TYPE "JobStatus" AS ENUM ('PENDING', 'ACTIVE', 'COMPLETED', 'FAILED', 'PAUSED');

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'CLIENT');

-- CreateEnum
CREATE TYPE "CompetitorStatus" AS ENUM ('PENDING', 'SCANNED', 'SKIPPED');

-- CreateEnum
CREATE TYPE "Severity" AS ENUM ('INFO', 'WARNING', 'CRITICAL');

-- CreateEnum
CREATE TYPE "Plan" AS ENUM ('FREE', 'PRO', 'AGENCY');

-- CreateEnum
CREATE TYPE "AuthTokenType" AS ENUM ('VERIFY_EMAIL', 'RESET_PASSWORD');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'PAID', 'FAILED');

-- CreateEnum
CREATE TYPE "CreditReservationStatus" AS ENUM ('RESERVED', 'CONSUMED', 'RELEASED');

-- CreateTable
CREATE TABLE "Tenant" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "businessType" "BusinessType" NOT NULL DEFAULT 'Organization',
    "industryKeywords" TEXT[],
    "competitors" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "llmsTxtContent" TEXT,
    "semanticSimilarityScore" DOUBLE PRECISION,
    "sentimentScore" DOUBLE PRECISION,
    "extractedEntities" JSONB,
    "googleRating" DOUBLE PRECISION,
    "googleReviewCount" INTEGER,
    "reviewData" JSONB,
    "reviewsFetchedAt" TIMESTAMP(3),
    "sameAsLinks" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "faqItems" JSONB,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "workspaceId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Tenant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssetCache" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "assetType" "AssetType" NOT NULL,
    "content" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AssetCache_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CitationMetric" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "competitorMentions" JSONB NOT NULL,
    "selfMentions" JSONB NOT NULL,
    "score" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "scannedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CitationMetric_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobQueueTracker" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT,
    "jobType" "JobType" NOT NULL,
    "status" "JobStatus" NOT NULL DEFAULT 'PENDING',
    "errorLog" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "JobQueueTracker_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ComparisonMetric" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "clientScore" DOUBLE PRECISION NOT NULL,
    "competitorAverage" DOUBLE PRECISION NOT NULL,
    "visibilityGap" DOUBLE PRECISION NOT NULL,
    "competitors" JSONB NOT NULL,
    "scannedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ComparisonMetric_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'CLIENT',
    "workspaceId" TEXT,
    "emailVerifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Competitor" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "baselineScore" DOUBLE PRECISION,
    "status" "CompetitorStatus" NOT NULL DEFAULT 'PENDING',
    "lastScannedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Competitor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BenchmarkingResult" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "avgCompetitorScore" DOUBLE PRECISION NOT NULL,
    "clientGap" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BenchmarkingResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WeeklyReport" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "summaryText" TEXT NOT NULL,
    "metricsSnapshot" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WeeklyReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnomalyLog" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "severity" "Severity" NOT NULL DEFAULT 'INFO',
    "resolved" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnomalyLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Workspace" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "credits" INTEGER NOT NULL DEFAULT 0,
    "plan" "Plan" NOT NULL DEFAULT 'FREE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Workspace_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CreditLog" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CreditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EdgeApiKey" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),
    "lastUsedAt" TIMESTAMP(3),

    CONSTRAINT "EdgeApiKey_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuthToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "AuthTokenType" NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuthToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "providerRef" TEXT NOT NULL,
    "packageId" TEXT NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'TRY',
    "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "creditsGranted" INTEGER NOT NULL DEFAULT 0,
    "planGranted" "Plan",
    "rawPayload" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "paidAt" TIMESTAMP(3),

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CreditReservation" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "tenantId" TEXT,
    "jobTrackerId" TEXT,
    "queueJobId" TEXT,
    "operation" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "CreditReservationStatus" NOT NULL DEFAULT 'RESERVED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "releasedAt" TIMESTAMP(3),
    "releaseReason" TEXT,

    CONSTRAINT "CreditReservation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Tenant_isActive_idx" ON "Tenant"("isActive");

-- CreateIndex
CREATE INDEX "Tenant_workspaceId_idx" ON "Tenant"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "Tenant_workspaceId_url_key" ON "Tenant"("workspaceId", "url");

-- CreateIndex
CREATE INDEX "AssetCache_tenantId_idx" ON "AssetCache"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "AssetCache_tenantId_assetType_key" ON "AssetCache"("tenantId", "assetType");

-- CreateIndex
CREATE INDEX "CitationMetric_tenantId_scannedAt_idx" ON "CitationMetric"("tenantId", "scannedAt");

-- CreateIndex
CREATE INDEX "JobQueueTracker_tenantId_idx" ON "JobQueueTracker"("tenantId");

-- CreateIndex
CREATE INDEX "JobQueueTracker_status_idx" ON "JobQueueTracker"("status");

-- CreateIndex
CREATE INDEX "ComparisonMetric_tenantId_scannedAt_idx" ON "ComparisonMetric"("tenantId", "scannedAt");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_workspaceId_idx" ON "User"("workspaceId");

-- CreateIndex
CREATE INDEX "Competitor_tenantId_idx" ON "Competitor"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "Competitor_tenantId_url_key" ON "Competitor"("tenantId", "url");

-- CreateIndex
CREATE INDEX "BenchmarkingResult_tenantId_createdAt_idx" ON "BenchmarkingResult"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "WeeklyReport_tenantId_createdAt_idx" ON "WeeklyReport"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "AnomalyLog_tenantId_createdAt_idx" ON "AnomalyLog"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "AnomalyLog_severity_resolved_idx" ON "AnomalyLog"("severity", "resolved");

-- CreateIndex
CREATE INDEX "CreditLog_workspaceId_createdAt_idx" ON "CreditLog"("workspaceId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "EdgeApiKey_keyHash_key" ON "EdgeApiKey"("keyHash");

-- CreateIndex
CREATE INDEX "EdgeApiKey_tenantId_idx" ON "EdgeApiKey"("tenantId");

-- CreateIndex
CREATE INDEX "EdgeApiKey_revokedAt_idx" ON "EdgeApiKey"("revokedAt");

-- CreateIndex
CREATE UNIQUE INDEX "AuthToken_tokenHash_key" ON "AuthToken"("tokenHash");

-- CreateIndex
CREATE INDEX "AuthToken_userId_type_idx" ON "AuthToken"("userId", "type");

-- CreateIndex
CREATE INDEX "AuthToken_expiresAt_idx" ON "AuthToken"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_providerRef_key" ON "Payment"("providerRef");

-- CreateIndex
CREATE INDEX "Payment_workspaceId_createdAt_idx" ON "Payment"("workspaceId", "createdAt");

-- CreateIndex
CREATE INDEX "Payment_status_idx" ON "Payment"("status");

-- CreateIndex
CREATE UNIQUE INDEX "CreditReservation_jobTrackerId_key" ON "CreditReservation"("jobTrackerId");

-- CreateIndex
CREATE INDEX "CreditReservation_workspaceId_createdAt_idx" ON "CreditReservation"("workspaceId", "createdAt");

-- CreateIndex
CREATE INDEX "CreditReservation_status_createdAt_idx" ON "CreditReservation"("status", "createdAt");

-- CreateIndex
CREATE INDEX "CreditReservation_tenantId_idx" ON "CreditReservation"("tenantId");

-- CreateIndex
CREATE INDEX "CreditReservation_queueJobId_idx" ON "CreditReservation"("queueJobId");

-- AddForeignKey
ALTER TABLE "Tenant" ADD CONSTRAINT "Tenant_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetCache" ADD CONSTRAINT "AssetCache_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CitationMetric" ADD CONSTRAINT "CitationMetric_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobQueueTracker" ADD CONSTRAINT "JobQueueTracker_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ComparisonMetric" ADD CONSTRAINT "ComparisonMetric_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Competitor" ADD CONSTRAINT "Competitor_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BenchmarkingResult" ADD CONSTRAINT "BenchmarkingResult_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WeeklyReport" ADD CONSTRAINT "WeeklyReport_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnomalyLog" ADD CONSTRAINT "AnomalyLog_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditLog" ADD CONSTRAINT "CreditLog_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EdgeApiKey" ADD CONSTRAINT "EdgeApiKey_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuthToken" ADD CONSTRAINT "AuthToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditReservation" ADD CONSTRAINT "CreditReservation_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

