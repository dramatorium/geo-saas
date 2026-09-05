-- UGC video isteği + influencer kampanyası (TAKİP MODU).
--
-- ⚠️ Gerçek video sağlayıcısı YOK: `gercekVideo` bugün her satırda false ve
-- `dosyaAdresi` null. Üretilen şey bir üretim tarifi, video değil.
--
-- ⚠️ Influencer tarafı kimseye ulaşmıyor, sözleşme yapmıyor, ödeme yapmıyor.
-- Creator tablosunda takipçi/etkileşim kolonu YOK: o sayılar bir veri
-- sağlayıcısından gelmeli; sağlayıcı yokken tutmak uydurma metrikle satın alma
-- kararı verdirmek olurdu.
CREATE TYPE "UgcDurum" AS ENUM ('TASLAK', 'ONAYLI', 'URETILDI', 'IPTAL');
CREATE TYPE "KampanyaDurumu" AS ENUM ('TASLAK', 'KISA_LISTE', 'ONAYLI', 'YURUTULUYOR', 'TAMAMLANDI', 'IPTAL');

CREATE TABLE "UgcIstegi" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "istek" TEXT NOT NULL,
    "oran" TEXT NOT NULL,
    "sureSn" INTEGER NOT NULL,
    "saglayici" TEXT NOT NULL DEFAULT 'mock',
    "gercekVideo" BOOLEAN NOT NULL DEFAULT false,
    "tarif" JSONB,
    "dosyaAdresi" TEXT,
    "durum" "UgcDurum" NOT NULL DEFAULT 'TASLAK',
    "maliyetMikroUsd" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UgcIstegi_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "UgcIstegi_tenantId_durum_idx" ON "UgcIstegi"("tenantId", "durum");
ALTER TABLE "UgcIstegi" ADD CONSTRAINT "UgcIstegi_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "InfluencerKampanyasi" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "ad" TEXT NOT NULL,
    "hedef" TEXT,
    "platform" TEXT,
    "butceMikroUsd" INTEGER,
    "reklamAciklamasi" TEXT,
    "durum" "KampanyaDurumu" NOT NULL DEFAULT 'TASLAK',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InfluencerKampanyasi_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "InfluencerKampanyasi_tenantId_durum_idx" ON "InfluencerKampanyasi"("tenantId", "durum");
ALTER TABLE "InfluencerKampanyasi" ADD CONSTRAINT "InfluencerKampanyasi_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "InfluencerCreator" (
    "id" TEXT NOT NULL,
    "kampanyaId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "ad" TEXT NOT NULL,
    "profilAdresi" TEXT,
    "notlar" TEXT,
    "kaynak" TEXT NOT NULL DEFAULT 'KULLANICI_GIRDI',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InfluencerCreator_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "InfluencerCreator_kampanyaId_idx" ON "InfluencerCreator"("kampanyaId");
CREATE INDEX "InfluencerCreator_tenantId_idx" ON "InfluencerCreator"("tenantId");
ALTER TABLE "InfluencerCreator" ADD CONSTRAINT "InfluencerCreator_kampanyaId_fkey"
    FOREIGN KEY ("kampanyaId") REFERENCES "InfluencerKampanyasi"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InfluencerCreator" ADD CONSTRAINT "InfluencerCreator_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
