-- Abonelikte 7 günlük deneme süresi (2026-09-19 kullanıcı kararı:
-- "kart alınır, 7. günde çekilir").
--
-- İKİ DEĞİŞİKLİK, İKİSİ DE AYNI SORUNU ÇÖZÜYOR: deneme başladığında PARA
-- ALINMIYOR, ama abonelik ACTIVE oluyor ve plan erişimi açılıyor.
--
--   PaymentStatus."TRIAL": deneme başlangıcında açılan ödeme satırı. Önceden
--     böyle bir satır KOŞULSUZ "PAID" yazılıyordu; hiç çekilmemiş bir tutar
--     için ödeme kaydı açmak, üstüne fatura kaydı açıp "ödemeniz alındı"
--     e-postası göndermek demekti. Satır duruyor çünkü aboneliğin nereden
--     başladığını gösteren tek iz o; ama PAID DEĞİL.
--     ⚠️ "amount" bu satırda GELECEKTE çekilecek tutar, çekilmiş tutar değil.
--        Ciro raporlarında PAID dışındaki satırları toplama.
--
--   BillingSubscription."trialEndsAt": ilk çekimin yapılacağı an. iyzico
--     abonelik detayındaki deneme bitişinden yazılıyor; deneme yoksa NULL.
--     Panel "deneme, X gün kaldı" cümlesini buradan kuruyor ve müşteri ilk
--     çekimin ne zaman olacağını görebiliyor.
--
-- ⚠️ ENUM'A DEĞER EKLEMEK GERİ ALINAMAZ (PostgreSQL). Değeri kaldırmak
--    gerekirse enum yeniden oluşturulup kolon dönüştürülmeli; bu yüzden ad
--    baştan doğru seçildi.
-- ⚠️ Kolon NULL'a açık ve varsayılansız: deneme olmayan abonelikler (bugün
--    yayında olan her abonelik) olduğu gibi kalıyor, tablo yeniden yazılmıyor.

ALTER TYPE "PaymentStatus" ADD VALUE IF NOT EXISTS 'TRIAL';

ALTER TABLE "BillingSubscription" ADD COLUMN "trialEndsAt" TIMESTAMP(3);
