-- AJAN KOŞUMU. Bir satır = bir ajan çalıştırması.
--
-- Manifest (araç izni, bütçe tavanı, onay politikası) BİLEREK veritabanında
-- DEĞİL, kodda (`services/agents/manifest.js`): bunlar güvenlik sınırı ve
-- kod incelemesinden geçmeden değiştirilebilir olmamalı. Aynı karar bu depoda
-- `config/plans.js` ve `services/connectors/registry.js` için de verilmişti.
--
-- Harcama burada İKİNCİ KEZ saklanmıyor: `maliyetMikroUsd`, koşumun izlemId'si
-- ile `LlmCall`dan toplanan bir ÖZET. Kaynak gerçek `LlmCall`.
--
-- Kilit riski YOK: bu migration'ın kendi yarattığı boş tablo.
-- Geri alma: DROP TABLE "AgentRun";

-- CreateTable
CREATE TABLE "AgentRun" (
    "id" TEXT NOT NULL,
    "ajanAdi" TEXT NOT NULL,
    "ajanSurumu" INTEGER NOT NULL,
    "izlemId" TEXT NOT NULL,
    "tenantId" TEXT,
    "workspaceId" TEXT,
    "durum" "AnalysisState" NOT NULL DEFAULT 'PENDING',
    "girdi" JSONB,
    "maliyetMikroUsd" INTEGER,
    "cagriSayisi" INTEGER NOT NULL DEFAULT 0,
    "butceOlculemedi" BOOLEAN NOT NULL DEFAULT false,
    "butceAsildi" BOOLEAN NOT NULL DEFAULT false,
    "hataKodu" TEXT,
    "hataMesaji" TEXT,
    "baslangic" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "bitis" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AgentRun_ajanAdi_createdAt_idx" ON "AgentRun"("ajanAdi", "createdAt");
CREATE INDEX "AgentRun_tenantId_createdAt_idx" ON "AgentRun"("tenantId", "createdAt");
CREATE INDEX "AgentRun_workspaceId_createdAt_idx" ON "AgentRun"("workspaceId", "createdAt");
CREATE INDEX "AgentRun_izlemId_idx" ON "AgentRun"("izlemId");
CREATE INDEX "AgentRun_durum_createdAt_idx" ON "AgentRun"("durum", "createdAt");
