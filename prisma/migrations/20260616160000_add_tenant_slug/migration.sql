-- Tenant URL slug'ı: ham CUID yerine insan-okunur tanımlayıcı (/tenant/lagantyapi-com).
-- Mevcut tenant'lar NULL kalır → getTenant'ta ilk görüntülemede lazy-backfill edilir.
ALTER TABLE "Tenant" ADD COLUMN "slug" TEXT;
CREATE UNIQUE INDEX "Tenant_slug_key" ON "Tenant"("slug");
