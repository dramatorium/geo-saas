-- GA4 köprüsü (F3): tenant'ın AI olaylarını kendi GA4 property'sine iletmesi için
-- Measurement ID + (şifreli) api_secret.
ALTER TABLE "Tenant" ADD COLUMN "ga4MeasurementId" TEXT;
ALTER TABLE "Tenant" ADD COLUMN "ga4ApiSecretEnc" TEXT;
