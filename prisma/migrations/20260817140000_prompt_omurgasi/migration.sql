-- Prompt omurgası (aşama A): prompt kimliği + sınıflandırma geçmişi + ölçüm projeksiyonu.
--
-- ⚠️⚠️ TAMAMEN EKLEMELİ (additive). Hiçbir kolon düşmüyor, hiçbir tip daralmıyor,
--    `Tenant.trackedQueries` dizisine DOKUNULMUYOR. O dizi kanonik liste olarak
--    kalıyor ve tarama hattındaki 15 okuyucu değişmiyor. Buradaki tablolar
--    yalnız metadata; satır yoksa yeni özellikler sessizce devre dışı kalır.
--
-- ⚠️ GERİ DOLDURMA BU MIGRATION'DA DEĞİL. Mevcut tenantların promptlarını ve
--    geçmiş ölçümlerini doldurmak uzun sürer ve migration deploy'u kilitler.
--    Ayrı bakım işi yapar (`services/maintenance/promptBackfill.js`), parça
--    parça ve idempotent.

CREATE TYPE "PromptProvenance" AS ENUM ('SYNTHETIC', 'OBSERVED', 'MANUAL');
CREATE TYPE "PromptTrackingState" AS ENUM ('CANDIDATE', 'TRACKED', 'PAUSED', 'REJECTED', 'ARCHIVED');
CREATE TYPE "PromptFunnelStage" AS ENUM ('AWARENESS', 'PROBLEM_AWARE', 'SOLUTION_AWARE', 'COMPARISON', 'PURCHASE', 'RETENTION');
CREATE TYPE "PromptIntentClassifier" AS ENUM ('HEURISTIC', 'LLM', 'MANUAL');

CREATE TABLE "PromptCluster" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "method" TEXT NOT NULL DEFAULT 'heuristic',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PromptCluster_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TrackedPrompt" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "clusterId" TEXT,
    "text" TEXT NOT NULL,
    "normalizedText" TEXT NOT NULL,
    "textHash" TEXT NOT NULL,
    "provenance" "PromptProvenance" NOT NULL DEFAULT 'SYNTHETIC',
    "sourceDetail" TEXT,
    "trackingState" "PromptTrackingState" NOT NULL DEFAULT 'TRACKED',
    "funnelStage" "PromptFunnelStage",
    "commercialIntent" INTEGER,
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TrackedPrompt_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PromptIntentClassification" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "promptId" TEXT NOT NULL,
    "funnelStage" "PromptFunnelStage" NOT NULL,
    "commercialIntent" INTEGER NOT NULL,
    "classifier" "PromptIntentClassifier" NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "evidence" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PromptIntentClassification_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PromptMeasurement" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "metricId" TEXT NOT NULL,
    "promptId" TEXT NOT NULL,
    "totalRuns" INTEGER NOT NULL,
    "visibleRuns" INTEGER NOT NULL,
    "mentionedRuns" INTEGER NOT NULL,
    "citedRuns" INTEGER NOT NULL,
    "competitorHits" JSONB NOT NULL DEFAULT '{}',
    "engineIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "scannedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PromptMeasurement_pkey" PRIMARY KEY ("id")
);

-- Benzersizlik: aynı prompt iki satır açmasın, aynı ölçüm iki kez projekte
-- edilince aggregate bozulmasın (değişmez 12).
CREATE UNIQUE INDEX "TrackedPrompt_tenantId_textHash_key" ON "TrackedPrompt"("tenantId", "textHash");
CREATE UNIQUE INDEX "PromptMeasurement_metricId_promptId_key" ON "PromptMeasurement"("metricId", "promptId");

CREATE INDEX "PromptCluster_tenantId_updatedAt_idx" ON "PromptCluster"("tenantId", "updatedAt");
CREATE INDEX "TrackedPrompt_tenantId_trackingState_idx" ON "TrackedPrompt"("tenantId", "trackingState");
CREATE INDEX "TrackedPrompt_tenantId_provenance_idx" ON "TrackedPrompt"("tenantId", "provenance");
CREATE INDEX "TrackedPrompt_clusterId_idx" ON "TrackedPrompt"("clusterId");
CREATE INDEX "PromptIntentClassification_tenantId_promptId_createdAt_idx" ON "PromptIntentClassification"("tenantId", "promptId", "createdAt");
CREATE INDEX "PromptMeasurement_tenantId_promptId_scannedAt_idx" ON "PromptMeasurement"("tenantId", "promptId", "scannedAt");
CREATE INDEX "PromptMeasurement_tenantId_scannedAt_idx" ON "PromptMeasurement"("tenantId", "scannedAt");

-- ⚠️ Cascade kolonları ELLE indeksleniyor: Postgres yabancı anahtarı otomatik
--    indekslemiyor ve tenant silme zinciri buraya iniyor (aynı gerekçe:
--    20260817120000_dagitim_revision_indeksi).
ALTER TABLE "PromptCluster" ADD CONSTRAINT "PromptCluster_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TrackedPrompt" ADD CONSTRAINT "TrackedPrompt_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TrackedPrompt" ADD CONSTRAINT "TrackedPrompt_clusterId_fkey"
    FOREIGN KEY ("clusterId") REFERENCES "PromptCluster"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PromptIntentClassification" ADD CONSTRAINT "PromptIntentClassification_promptId_fkey"
    FOREIGN KEY ("promptId") REFERENCES "TrackedPrompt"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PromptMeasurement" ADD CONSTRAINT "PromptMeasurement_metricId_fkey"
    FOREIGN KEY ("metricId") REFERENCES "CitationMetric"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PromptMeasurement" ADD CONSTRAINT "PromptMeasurement_promptId_fkey"
    FOREIGN KEY ("promptId") REFERENCES "TrackedPrompt"("id") ON DELETE CASCADE ON UPDATE CASCADE;
