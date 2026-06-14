-- Zengin schema için kullanıcı-sağlamalı gerçek veri (Tier 3, uydurma yok):
-- author/E-E-A-T + hizmetler + kuruluş yılı. Boost bunları JSON-LD'ye gerçek veriyle basar.
ALTER TABLE "Tenant" ADD COLUMN "authorName" TEXT;
ALTER TABLE "Tenant" ADD COLUMN "authorTitle" TEXT;
ALTER TABLE "Tenant" ADD COLUMN "authorUrl" TEXT;
ALTER TABLE "Tenant" ADD COLUMN "services" JSONB;
ALTER TABLE "Tenant" ADD COLUMN "foundingYear" INTEGER;
