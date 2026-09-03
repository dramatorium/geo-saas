-- LLM ÇAĞRI MALİYETİ. Bir satır = bir sağlayıcı çağrısı.
--
-- Faz 0 ölçümü (2026-09-03): `services/llm/generate.js` ve `text.js` içinde
-- jeton ya da maliyet geçen SIFIR satır vardı. Jeton verisi sağlayıcıdan zaten
-- geliyordu (`raw.usageMetadata` / `raw.usage`) ama hiç okunmuyordu.
--
-- Kilit riski YOK: bu migration'ın kendi yarattığı boş tablo, kilitlenecek
-- satır yok (docs/MIGRATIONS.md, "Aynı migration'da yaratılan tabloda hiçbiri
-- geçerli değil").
--
-- Geri alma: DROP TABLE "LlmCall";  (tablo yalnız ölçüm taşıyor, hiçbir
-- ürün akışı ona OKUMA için bağlı değil, yani düşürmek davranış bozmaz.)
--
-- `workspaceId`/`tenantId` bilerek FOREIGN KEY DEĞİL: bağlam her zaman dolu
-- olmayabilir ve cascade silme geçmiş harcama kaydını da silerdi.

-- CreateTable
CREATE TABLE "LlmCall" (
    "id" TEXT NOT NULL,
    "izlemId" TEXT,
    "workspaceId" TEXT,
    "tenantId" TEXT,
    "amac" TEXT NOT NULL,
    "saglayici" TEXT NOT NULL,
    "model" TEXT,
    "grounding" BOOLEAN NOT NULL DEFAULT false,
    "girdiJeton" INTEGER,
    "ciktiJeton" INTEGER,
    "toplamJeton" INTEGER,
    "jetonKaynagi" TEXT NOT NULL DEFAULT 'yok',
    "maliyetMikroUsd" INTEGER,
    "fiyatDurumu" TEXT NOT NULL DEFAULT 'JETON_YOK',
    "basarili" BOOLEAN NOT NULL DEFAULT true,
    "hataKodu" TEXT,
    "sureMs" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LlmCall_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LlmCall_workspaceId_createdAt_idx" ON "LlmCall"("workspaceId", "createdAt");

-- CreateIndex
CREATE INDEX "LlmCall_tenantId_createdAt_idx" ON "LlmCall"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "LlmCall_izlemId_idx" ON "LlmCall"("izlemId");

-- CreateIndex
CREATE INDEX "LlmCall_createdAt_idx" ON "LlmCall"("createdAt");
