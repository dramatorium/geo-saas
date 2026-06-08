-- Kullanıcı-yönetimli sorgu ağırlıkları + versiyon geçmişi (additive, nullable).
-- queryWeights : { "<sorgu>": <ağırlık> } — skorda görece önem (yoksa 1.0)
-- queryVersions: [{ version, queries, weights, savedAt, note }] — geri yükleme için snapshot geçmişi
ALTER TABLE "Tenant" ADD COLUMN "queryWeights" JSONB;
ALTER TABLE "Tenant" ADD COLUMN "queryVersions" JSONB;
