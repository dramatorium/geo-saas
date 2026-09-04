-- STRATEJİ HAFIZASI. Markanın kararları: ICP, konumlandırma, içerik sütunu,
-- kanal, plan. `BrandProfile` markanın GERÇEKLERİ, burası KARARLARI.
--
-- Faz 0 boşluğu: `BrandProfile` hiçbir alanının nereden geldiğini bilmiyordu
-- (şemada sourceUrl / capturedAt / confidence / verificationState için sıfır
-- eşleşme). Kaynaksız bir strateji, modelin uydurduğu ile kullanıcının
-- söylediğini ayırt edemez. Köken alanları bu modelin varoluş sebebi.
--
-- `BILINMIYOR` gerçek bir değer, eksik veri değil: "baktık, bulamadık" ile
-- "henüz bakmadık" ayrı durumlar ve ikisini birleştirmek eksik veriyi olumsuz
-- bulguya çevirirdi.
--
-- Kenarlarda LLM kendi başına bağ KURAMAZ: önerisi ONERILEN olarak durur,
-- insan ONAYLI yapar. Aksi hâlde model kendi uydurduğu ilişkiyi bir sonraki
-- turda "kayıtlı gerçek" diye okurdu.
--
-- Kilit riski YOK: bu migration'ın kendi yarattığı boş tablolar + yeni enumlar.
-- Geri alma:
--   DROP TABLE "StrategyRevision"; DROP TABLE "StrategyLink"; DROP TABLE "StrategyDocument";
--   DROP TYPE "StratejiBagDurumu"; DROP TYPE "StratejiDogrulama";
--   DROP TYPE "StratejiGuven"; DROP TYPE "StratejiTuru";

-- CreateEnum
CREATE TYPE "StratejiTuru" AS ENUM ('SIRKET', 'ICP', 'KONUMLANDIRMA', 'RAKIP', 'MARKA_SESI', 'ICERIK_SUTUNU', 'KANAL', 'PLAN', 'YOLCULUK');
CREATE TYPE "StratejiGuven" AS ENUM ('YUKSEK', 'ORTA', 'DUSUK', 'BILINMIYOR');
CREATE TYPE "StratejiDogrulama" AS ENUM ('KULLANICI_GIRDI', 'KAYNAKLI', 'CIKARIM', 'DOGRULANMADI', 'BILINMIYOR');
CREATE TYPE "StratejiBagDurumu" AS ENUM ('ONERILEN', 'ONAYLI', 'REDDEDILEN');

-- CreateTable
CREATE TABLE "StrategyDocument" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "tur" "StratejiTuru" NOT NULL,
    "baslik" TEXT NOT NULL,
    "govde" TEXT,
    "kaynakUrl" TEXT,
    "kaynakAlindi" TIMESTAMP(3),
    "guven" "StratejiGuven" NOT NULL DEFAULT 'BILINMIYOR',
    "dogrulama" "StratejiDogrulama" NOT NULL DEFAULT 'DOGRULANMADI',
    "kilitli" BOOLEAN NOT NULL DEFAULT false,
    "surum" INTEGER NOT NULL DEFAULT 1,
    "onaylayanId" TEXT,
    "onaylandiAn" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StrategyDocument_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StrategyLink" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "kaynakId" TEXT NOT NULL,
    "hedefId" TEXT NOT NULL,
    "tur" TEXT NOT NULL,
    "durum" "StratejiBagDurumu" NOT NULL DEFAULT 'ONERILEN',
    "kaynakKosumId" TEXT,
    "onaylayanId" TEXT,
    "onaylandiAn" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StrategyLink_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StrategyRevision" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "belgeId" TEXT NOT NULL,
    "surum" INTEGER NOT NULL,
    "baslik" TEXT NOT NULL,
    "govde" TEXT,
    "degistirenId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StrategyRevision_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StrategyDocument_tenantId_tur_idx" ON "StrategyDocument"("tenantId", "tur");
CREATE INDEX "StrategyDocument_tenantId_updatedAt_idx" ON "StrategyDocument"("tenantId", "updatedAt");
CREATE UNIQUE INDEX "StrategyLink_kaynakId_hedefId_tur_key" ON "StrategyLink"("kaynakId", "hedefId", "tur");
CREATE INDEX "StrategyLink_tenantId_durum_idx" ON "StrategyLink"("tenantId", "durum");
CREATE UNIQUE INDEX "StrategyRevision_belgeId_surum_key" ON "StrategyRevision"("belgeId", "surum");
CREATE INDEX "StrategyRevision_tenantId_createdAt_idx" ON "StrategyRevision"("tenantId", "createdAt");

-- AddForeignKey
ALTER TABLE "StrategyDocument" ADD CONSTRAINT "StrategyDocument_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StrategyLink" ADD CONSTRAINT "StrategyLink_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StrategyRevision" ADD CONSTRAINT "StrategyRevision_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StrategyLink" ADD CONSTRAINT "StrategyLink_kaynakId_fkey" FOREIGN KEY ("kaynakId") REFERENCES "StrategyDocument"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StrategyLink" ADD CONSTRAINT "StrategyLink_hedefId_fkey" FOREIGN KEY ("hedefId") REFERENCES "StrategyDocument"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StrategyRevision" ADD CONSTRAINT "StrategyRevision_belgeId_fkey" FOREIGN KEY ("belgeId") REFERENCES "StrategyDocument"("id") ON DELETE CASCADE ON UPDATE CASCADE;
