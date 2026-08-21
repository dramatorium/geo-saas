-- Ölçüm künyesi: skorun hangi koşullarda üretildiğini kaydeder.
-- Gerekçe: services/citation/protokol.js
--
-- `protokolSurumu` varsayılanı 0 = KÜNYESİZ (bu migration öncesi kayıtlar).
-- Yeni kayıtlar 1 yazıyor; eski ve yeni veri böylece birbirine karışmıyor.
--
-- Kilit riski YOK: `protokol` nullable, `protokolSurumu` ise SABİT varsayılanlı.
-- PostgreSQL 11'den beri sabit varsayılanlı NOT NULL kolon eklemek tabloyu
-- yeniden YAZMIYOR (varsayılan katalogda tutuluyor). Tablo bugün 26 satır.

-- AlterTable
ALTER TABLE "CitationMetric" ADD COLUMN     "protokol" JSONB,
ADD COLUMN     "protokolSurumu" INTEGER NOT NULL DEFAULT 0;
