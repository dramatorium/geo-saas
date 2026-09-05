-- AGI veri köprüsü için MÜŞTERİ RIZASI bayrağı.
--
-- Köprü (`GET /api/v1/rag-feed/:tenantId`) kimlik doğrulamasız yayın yapıyor.
-- Varsayılan FALSE bilinçli: veri müşterinin kendi sitesinde zaten kamuya açık
-- olsa bile, onu bizim alan adımızdan makine-okur biçimde yeniden yayınlamak
-- ayrı bir fiil ve müşterinin açık kararını gerektiriyor.
--
-- Geri dönüşlü ve kilitsiz: NOT NULL + sabit DEFAULT, Postgres 11+ tabloyu
-- yeniden yazmadan ekliyor.
ALTER TABLE "BrandProfile" ADD COLUMN "aiFeedEnabled" BOOLEAN NOT NULL DEFAULT false;
