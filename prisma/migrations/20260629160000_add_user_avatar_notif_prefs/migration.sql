-- Profil görseli (http(s) URL) + bildirim tercihleri (JSON). Her ikisi de nullable;
-- mevcut kullanıcılar için null = ürün-güncelleme hariç tüm bildirimler açık (varsayılan davranış korunur).
ALTER TABLE "User" ADD COLUMN "avatarUrl" TEXT;
ALTER TABLE "User" ADD COLUMN "notificationPrefs" JSONB;
