-- Teknik SEO taraması için tenant başına "son deneme" damgası.
-- Bekleme kapısı (middleware/crawlCooldown.js) sonucu YAZILMIŞ taramaya bakıyordu;
-- satır tarama BİTİNCE yazıldığı için hata yolunda hiç bekleme kurulmuyor, tarama
-- sürerken gelen istekler de kapıdan geçiyordu (uç 08-14'te CLIENT'e açıldı ve her
-- istek ≤12 sayfa + ≤40 bağlantı isteği atıyor). Damga tarama BAŞLARKEN yazılır.
-- Ayrı kolon, TechnicalCrawl satırı DEĞİL: o tablo panel + pilot raporunun veri
-- kaynağı, başarısız/yarım tarama oraya "0 kırık link" diye yansırdı.
-- Nullable + varsayılansız: mevcut satırlar NULL = hiç denenmemiş → ilk istek
-- geçer, geri uyumlu. Index YOK: erişim her zaman Tenant birincil anahtarından.
ALTER TABLE "Tenant" ADD COLUMN "technicalCrawlAttemptAt" TIMESTAMP(3);
