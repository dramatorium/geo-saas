-- Sorgu hunisi sınıflaması (#4): tracked sorgulara satın alma hunisi etiketi
-- ("problem" bilgi arayışı / "comparison" sağlayıcı karşılaştırma / "brand" marka-spesifik).
-- LLM sorgu üretiminde etiketler; mevcut sorgular heuristikle backfill edilir.
ALTER TABLE "Tenant" ADD COLUMN "queryFunnelMap" JSONB;
