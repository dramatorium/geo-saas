-- White-label paylaşılabilir rapor (#13): workspace başına marka adı + logo URL.
-- Ajans, #13 sağlık raporunu kendi markasıyla paylaşır (NULL = varsayılan 'GEO SaaS').
ALTER TABLE "Workspace" ADD COLUMN "brandName" TEXT;
ALTER TABLE "Workspace" ADD COLUMN "brandLogoUrl" TEXT;
