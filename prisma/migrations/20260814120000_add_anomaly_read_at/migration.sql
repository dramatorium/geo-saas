-- "Okundu" (readAt) ile "çözüldü" (resolved) ayrıldı.
-- Zilin "tümünü okundu işaretle" ucu eskiden resolved=true yazıyordu; aynı koşul
-- portföy uyarı rozetini ve anomali tekrar-üretim dedupe penceresini de besliyor,
-- yani bildirim temizleyen kullanıcı farkında olmadan uyarı DURUMUNU siliyordu.
-- Nullable + varsayılansız: mevcut satırlar NULL = okunmamış → zil bugünkü gibi
-- doluyor, geri uyumlu. Ayrı index YOK: sorgu zaten tenantId + resolved üzerinden
-- daralıyor (AnomalyLog_tenantId_resolved_idx) ve tablo tenant başına küçük.
ALTER TABLE "AnomalyLog" ADD COLUMN "readAt" TIMESTAMP(3);
