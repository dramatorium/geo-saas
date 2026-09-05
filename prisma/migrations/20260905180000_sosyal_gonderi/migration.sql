-- Sosyal gönderi TASLAKLARI.
--
-- ⚠️ Bu tablo yayın yapmıyor ve bugün yayın yapan hiçbir kod yok. Reddit ve
-- Hacker News'e kalıcı olarak gönderim yapılmayacak (topluluk kuralları;
-- kullanıcı kendi hesabından paylaşır). X ve LinkedIn teknik olarak mümkün ama
-- OAuth uygulaması yok.
--
-- Durum sözlüğünde `YAYINLANDI` YOK, `ELLE_YAYINLANDI` var: bu bir ölçüm değil,
-- kullanıcının beyanı. Gönderiyi biz görmüyoruz.
CREATE TYPE "SosyalDurum" AS ENUM ('TASLAK', 'INCELEME_BEKLIYOR', 'ONAYLI', 'ELLE_YAYINLANDI', 'REDDEDILDI');

CREATE TABLE "SosyalGonderi" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "durum" "SosyalDurum" NOT NULL DEFAULT 'TASLAK',
    "hedef" TEXT,
    "baslik" TEXT,
    "metin" TEXT NOT NULL,
    "aciklama" TEXT,
    "kuralRaporu" JSONB,
    "kuralSurumu" INTEGER,
    "yayinAdresi" TEXT,
    "elleYayinAni" TIMESTAMP(3),
    "beyanEdenId" TEXT,
    "onaylayanId" TEXT,
    "onaylandiAn" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SosyalGonderi_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "SosyalGonderi_tenantId_durum_idx" ON "SosyalGonderi"("tenantId", "durum");
CREATE INDEX "SosyalGonderi_tenantId_platform_idx" ON "SosyalGonderi"("tenantId", "platform");

ALTER TABLE "SosyalGonderi" ADD CONSTRAINT "SosyalGonderi_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
