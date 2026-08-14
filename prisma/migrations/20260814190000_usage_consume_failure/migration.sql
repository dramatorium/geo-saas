-- KOTA TÜKETİM KAYBI: "ürün çıktı, tüketim yazılamadı" borcu artık kayıt altında.
--
-- ÖLÇÜLEN ARIZA (test/kota-tuketim-kaybi.test.js): tüketim üretimden SONRA ve
-- `serializable()` içinde koşuyor; yalnız P2034 (write conflict) için 3 kez
-- deniyor, üçüncüde fırlatıyor. Çağıranlar hatayı BİLEREK yutuyor
-- (`boostKotasiniTuket`, `middleware/usageSettle.js`), çünkü fırlatmak BullMQ'nun
-- `attempts:5` tekrarıyla aynı LLM'i baştan yaktırırdı. Sonuç: rezervasyon
-- RESERVED kalıyor, 6 saatlik süpürme RELEASED yazıyor, o üretim aylık kotadan
-- HİÇ düşmüyordu. Üst sınır yoktu: 5 ardışık olay = 5 bedava üretim (olay başına
-- 1 BoostRun = 1-2 LLM çağrısı + ~9 sayfa çekimi).
-- Asset kuyruğu concurrency 5 ile tüketiliyor; aynı workspace'in tenant'ları aynı
-- anda tüketirse Serializable izolasyonda P2034 beklenen bir sonuçtur.
--
-- ÇÖZÜM: tüketim patladığında rezervasyona damga (`consumeFailedAt` +
-- `consumeFailReason`), süpürme damgalı satırı RELEASED yerine CONSUMED'a çekiyor
-- (`settlePendingConsumptions`). Damgalı satır toplu bırakma sorgusundan da
-- çıkarıldı. Yön: üretim tamamlandıysa müşteri ürününü aldı, kaybedilmemesi
-- gereken şey MUHASEBE.
--
-- GERİ UYUMLULUK: iki kolon nullable + varsayılansız. Mevcut satırlarda NULL =
-- "borç yok" -> bugünkü davranış (stale-sweep bırakır) aynen sürüyor.
ALTER TABLE "UsageReservation" ADD COLUMN "consumeFailedAt" TIMESTAMP(3);
ALTER TABLE "UsageReservation" ADD COLUMN "consumeFailReason" TEXT;

-- Bekleyen borç taraması HER `reserveUsage` çağrısında koşuyor (tembel
-- iyileşme), yani sıcak yol: (status, consumeFailedAt) bileşik index. Kısmi index
-- (WHERE consumeFailedAt IS NOT NULL) daha dar olurdu ama Prisma şemasında
-- yazılamıyor; şema ile SQL'i ayrıştırmamak için bileşik index seçildi.
CREATE INDEX "UsageReservation_status_consumeFailedAt_idx" ON "UsageReservation"("status", "consumeFailedAt");
