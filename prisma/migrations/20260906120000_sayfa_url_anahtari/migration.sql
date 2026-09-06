-- Sayfa adresinin NORMALLEŞTİRİLMİŞ anahtarı.
--
-- Arama bu kolondan yapılıyor: eklenti sayfayı "https://www.x.com/urun/" diye
-- bildirirken defterde "https://x.com/urun" yazıyor olabiliyor ve ham metin
-- eşleştirmek bu farkların her birinde SESSİZ sıfır sonuç veriyordu.
--
-- Yalnız ekliyor: kolon nullable ve var olan hiçbir satıra dokunulmuyor, yani
-- bu migration'dan sonra eski sürüm uygulama da çalışmaya devam eder.
-- Geri doldurma SQL'de YAPILAMIYOR (normalleştirme JS tarafında: yüzde
-- kodlama, NFC/NFD, www ve sondaki eğik çizgi). Tablo bu turda açıldığı için
-- geri doldurulacak satır da yok.
ALTER TABLE "SayfaDegisikligi" ADD COLUMN "sayfaUrlKey" TEXT;

-- lint-izin: index-kilidi Tablo bir önceki migration'da (20260906100000) açıldı
-- ve henüz hiçbir yerden yazılmıyor; index kilidi boş tabloda anlıktır.
-- CONCURRENTLY gerekmiyor ve migration içinde zaten çalışmaz.
CREATE INDEX "SayfaDegisikligi_tenantId_sayfaUrlKey_idx"
  ON "SayfaDegisikligi"("tenantId", "sayfaUrlKey");
