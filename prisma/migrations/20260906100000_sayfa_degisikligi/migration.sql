-- Müşterinin sitesindeki kod değişikliğinin kalıcı defteri.
--
-- Bu tabloya kadar sitedeki her yazımımız ETKİSİZ malzemeydi (JSON-LD, meta
-- etiketi, llms.txt): yanlış olsa bile sayfayı bozmuyordu. Kod değişikliği
-- bozar; bu yüzden her satır TEK TEK geri alınabilir olmak zorunda ve geri
-- almanın tek kaynağı `oncesi` kolonu.
--
-- Geriye uyumluluk: yalnız YENİ tablo + YENİ enum. Var olan hiçbir tabloya
-- kolon eklenmiyor, hiçbir kolon tipi değişmiyor, hiçbir şey düşürülmüyor;
-- eski sürüm uygulama bu migration uygulandıktan sonra da aynen çalışır.
--
-- Not: `SayfaDegisikligi_tenantId_fkey` aynı migration'da YARATILAN bir tabloya
-- kuruluyor, yani doğrulanacak satır yok ve kilit tutmuyor (migration-lint'in
-- yeni-tablo muafiyeti tam olarak bu durum için var).
CREATE TYPE "DegisiklikDurumu" AS ENUM ('ONERILDI', 'ONAYLI', 'UYGULANDI', 'DOGRULANDI', 'GERI_ALINDI', 'BASARISIZ', 'REDDEDILDI');

CREATE TABLE "SayfaDegisikligi" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "sayfaUrl" TEXT NOT NULL,
    "tur" TEXT NOT NULL,
    "kademe" INTEGER NOT NULL,
    "hedef" TEXT NOT NULL,
    "secici" TEXT,
    "oncesi" TEXT,
    "sonrasi" TEXT,
    "gerekce" TEXT,
    "durum" "DegisiklikDurumu" NOT NULL DEFAULT 'ONERILDI',
    "uygulananAn" TIMESTAMP(3),
    "dogrulananAn" TIMESTAMP(3),
    "geriAlinanAn" TIMESTAMP(3),
    "onaylayanId" TEXT,
    "kanal" TEXT NOT NULL,
    "hataMesaji" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SayfaDegisikligi_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "SayfaDegisikligi_tenantId_durum_idx" ON "SayfaDegisikligi"("tenantId", "durum");
CREATE INDEX "SayfaDegisikligi_tenantId_sayfaUrl_idx" ON "SayfaDegisikligi"("tenantId", "sayfaUrl");
ALTER TABLE "SayfaDegisikligi" ADD CONSTRAINT "SayfaDegisikligi_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
