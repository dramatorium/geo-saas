-- Grounded gerçek website içerik taslakları + onaylı WordPress yayın akışı.
CREATE TYPE "ContentDraftStatus" AS ENUM ('DRAFT', 'APPROVED', 'PUBLISHED', 'ARCHIVED', 'FAILED');

CREATE TABLE "ContentDraft" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "status" "ContentDraftStatus" NOT NULL DEFAULT 'DRAFT',
    "targetQuery" TEXT NOT NULL,
    "targetPage" TEXT,
    "title" TEXT NOT NULL,
    "h2" TEXT NOT NULL,
    "shortAnswer" TEXT NOT NULL,
    "serviceScope" TEXT,
    "faqItems" JSONB NOT NULL,
    "contentHtml" TEXT NOT NULL,
    "evidence" JSONB,
    "approvedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "publishedAt" TIMESTAMP(3),
    "wpPostId" INTEGER,
    "wpUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContentDraft_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ContentDraft_tenantId_status_idx" ON "ContentDraft"("tenantId", "status");
CREATE INDEX "ContentDraft_tenantId_createdAt_idx" ON "ContentDraft"("tenantId", "createdAt");

ALTER TABLE "ContentDraft" ADD CONSTRAINT "ContentDraft_tenantId_fkey"
FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
