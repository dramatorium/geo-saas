-- Vektörel bilgi katmanı.
--
-- `Float[]` (double precision[]) kullanıldı, `pgvector` DEĞİL. Gerekçe şemada
-- ayrıntılı: bu ölçekte (kiracı başına birkaç yüz satır) kaba kuvvet kosinüs
-- zaten milisaniyeler sürüyor ve TAM sonuç veriyor; pgvector ise üretimdeki
-- `postgres:16` imajının değiştirilmesini, yani canlı veritabanı konteynerinin
-- yeniden oluşturulmasını gerektirirdi. Geçiş eşiği şemada yazılı.
CREATE TYPE "BilgiKaynagi" AS ENUM ('SSS', 'ICERIK', 'STRATEJI', 'MARKA_OLGUSU', 'IZLENEN_SORGU');

CREATE TABLE "KnowledgeChunk" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "kaynak" "BilgiKaynagi" NOT NULL,
    "kaynakId" TEXT NOT NULL,
    "baslik" TEXT,
    "metin" TEXT NOT NULL,
    "metinOzeti" TEXT NOT NULL,
    "gomme" DOUBLE PRECISION[],
    "gommeModeli" TEXT NOT NULL,
    "gommeBoyutu" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KnowledgeChunk_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "KnowledgeChunk_tenantId_kaynak_kaynakId_key" ON "KnowledgeChunk"("tenantId", "kaynak", "kaynakId");
CREATE INDEX "KnowledgeChunk_tenantId_gommeModeli_idx" ON "KnowledgeChunk"("tenantId", "gommeModeli");

ALTER TABLE "KnowledgeChunk" ADD CONSTRAINT "KnowledgeChunk_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
