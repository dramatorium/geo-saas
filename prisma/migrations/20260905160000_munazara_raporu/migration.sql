-- Kırmızı takım münazarasının raporu.
--
-- ⚠️ `validationReport` ile BİRLEŞTİRİLMEDİ, bilerek. O rapor deterministik
-- doğrulayıcının çıktısı ve bağlayıcı; bu ise bir LLM'in şüphe listesi. İkisini
-- aynı kolona koymak, "makine ölçtü" ile "model sezdi"yi tek kaba atmak olurdu.
--
-- Nullable ve varsayılansız: münazara hiç çalışmamış revizyonlar (yani bugüne
-- kadarki hepsi) olduğu gibi çalışmaya devam ediyor, onay kapısı yalnız rapor
-- VARSA devreye giriyor.
ALTER TABLE "ContentRevision" ADD COLUMN "munazaraRaporu" JSONB;
