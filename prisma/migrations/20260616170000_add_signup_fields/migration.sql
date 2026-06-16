-- Kayıt formu ek alanları: kişi (ad-soyad, telefon) + workspace iş/pazarlama metası
-- (sektör, web sitesi, rol, nereden duydun → JSON).
ALTER TABLE "User" ADD COLUMN "name" TEXT;
ALTER TABLE "User" ADD COLUMN "phone" TEXT;
ALTER TABLE "Workspace" ADD COLUMN "signupMeta" JSONB;
