-- AJAN KOŞUMU iş türü. Ajanlar artık kuyruktan çalışıyor, istek içinde değil:
-- bir ajan LLM çağırıyor ve site çekiyor; bunu HTTP isteğinin içinde yapmak
-- kullanıcıyı saniyelerce bekletir ve aynı isteği iki kez gönderende işi iki
-- kez koşturur.
--
-- Kendi kovası (ASSET_GEN ile paylaşmıyor): ikisi aynı eşzamanlılık bütçesini
-- paylaşsaydı sağlayıcı hız limitini birbirine yedirirlerdi.
--
-- Kilit riski YOK: enum'a değer EKLEMEK tabloyu yeniden yazmıyor.
-- ⚠️ Postgres'te enum değeri KALDIRILAMAZ; bu yüzden değer eklemek tek yönlü
--    bir karar ve geri alma yolu "kullanmayı bırakmak", "silmek" değil.

-- AlterEnum
ALTER TYPE "JobType" ADD VALUE IF NOT EXISTS 'AGENT_RUN';
