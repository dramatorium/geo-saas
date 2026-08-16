-- "Site değişti ama Boost işlenmedi" kaydı (plan/kota kapalı).
-- İçerik monitörü bu kararı yalnız logger.info'ya yazıyordu: panelin Boost/Kurulum
-- kartında "son değişiklik planın kapsamadığı için işlenmedi" satırını basacak veri
-- HİÇBİR uçtan gelmiyordu. JobQueueTracker.errorLog bilerek kullanılmadı; o alan
-- panelde kırmızı hata olarak basılıyor ve plan kararı bir arıza değil.
--
-- Tek bir JSONB kolonu YERİNE dört nullable skaler: kayıt her işlenmede
-- (baseline/unchanged/boost-enqueued/asset worker) TEMİZLENİYOR, yani NULL yazımı
-- sıcak yolda. Prisma'da `Json?` alana düz JS null yazmak DbNull/JsonNull sentineli
-- ister, aksi hâlde PrismaClientValidationError (500) verir; bu depoda daha önce
-- ölçüldü (controllers/authController.js → notificationPrefs). Skaler kolonlarda
-- böyle bir tuzak yok ve sahte Prisma ile gerçek Prisma aynı davranıyor.
--
-- Hepsi nullable + varsayılansız: mevcut satırlar NULL = bekleyen değişiklik yok,
-- geri uyumlu. Index YOK: erişim her zaman Tenant birincil anahtarından.
ALTER TABLE "Tenant" ADD COLUMN "siteContentBlockReason" TEXT;
ALTER TABLE "Tenant" ADD COLUMN "siteContentBlockDetail" TEXT;
ALTER TABLE "Tenant" ADD COLUMN "siteContentBlockAt" TIMESTAMP(3);
ALTER TABLE "Tenant" ADD COLUMN "siteContentBlockHash" TEXT;
