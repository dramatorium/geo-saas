-- AJAN ONAYI. Dış dünyayı etkileyen bir koşumun insan yetkisi.
--
-- Görev tanımının değişmez maddesi: "Gerçek yayın, sosyal gönderi, PR açma,
-- ödeme, veri silme ve deploy açık insan yetkisi gerektirir."
--
-- İki güvenlik özelliği şemaya gömülü:
--   `kullanildiAn`  -> onay TEK KULLANIMLIK. Aksi hâlde bir onay sınırsız
--                      koşum yetkilendirirdi ("bir kez yayınla" dedin, ajan
--                      her hafta yayınlardı).
--   `sonKullanma`   -> onay SÜRESİ DOLAR. Süresiz onay ayakta duran bir izin;
--                      haftalar sonra bağlamı değişmiş bir işi yetkilendirir.
--
-- `ActionProgress` ile karıştırma: o, insana verilen ÖNERİNİN takibi ve iki
-- taramadan sonra listeden düşüyor. Düşen bir satırın yetkiyi de düşürmesi
-- kabul edilemezdi.
--
-- Kilit riski YOK: bu migration'ın kendi yarattığı boş tablo + yeni enum.
-- Geri alma: DROP TABLE "AjanOnayi"; DROP TYPE "OnayDurumu";

-- CreateEnum
CREATE TYPE "OnayDurumu" AS ENUM ('BEKLIYOR', 'ONAYLANDI', 'REDDEDILDI', 'SURESI_DOLDU');

-- CreateTable
CREATE TABLE "AjanOnayi" (
    "id" TEXT NOT NULL,
    "ajanAdi" TEXT NOT NULL,
    "ajanSurumu" INTEGER NOT NULL,
    "tenantId" TEXT,
    "workspaceId" TEXT,
    "durum" "OnayDurumu" NOT NULL DEFAULT 'BEKLIYOR',
    "ozet" TEXT NOT NULL,
    "gerekce" TEXT,
    "onerilenDegisiklik" JSONB,
    "riskNotu" TEXT,
    "tahminiMaliyetMikroUsd" INTEGER,
    "planlananAn" TIMESTAMP(3),
    "karariVerenId" TEXT,
    "kararAni" TIMESTAMP(3),
    "redGerekcesi" TEXT,
    "kullanildiAn" TIMESTAMP(3),
    "kosumId" TEXT,
    "sonKullanma" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AjanOnayi_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AjanOnayi_tenantId_durum_createdAt_idx" ON "AjanOnayi"("tenantId", "durum", "createdAt");
CREATE INDEX "AjanOnayi_workspaceId_durum_createdAt_idx" ON "AjanOnayi"("workspaceId", "durum", "createdAt");
CREATE INDEX "AjanOnayi_ajanAdi_durum_idx" ON "AjanOnayi"("ajanAdi", "durum");
CREATE INDEX "AjanOnayi_durum_sonKullanma_idx" ON "AjanOnayi"("durum", "sonKullanma");
