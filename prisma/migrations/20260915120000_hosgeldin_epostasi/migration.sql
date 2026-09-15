-- Hoş geldin mektubu izi (kayıttan bir saat sonra giden kurucu mektubu).
--
-- İki kolon, bilerek ayrı (09-16 denetimi):
--   "hosgeldinSahiplenildiAt": gönderim KİRASI. Nöbet ya da toplu betik satırı
--     gönderimden önce koşullu güncellemeyle sahipleniyor. Süreç gönderim
--     ortasında ölürse kira 15 dakika sonra düşüyor ve satır yeniden aday oluyor.
--   "hosgeldinGonderildiAt": yalnız SMTP iletiyi KABUL ETTİKTEN sonra yazılıyor.
--   "hosgeldinDenemeSayisi": yalnız alıcıya özgü kalıcı redde (SMTP RCPT TO 5xx)
--     artıyor; 5'e ulaşan satır bir daha denenmiyor. Sağlayıcı arızası ve deploy
--     kesintisi saymıyor. Sabit DEFAULT'lu NOT NULL: PostgreSQL 11+ tabloyu
--     yeniden yazmıyor (migration-lint bu biçimi bilerek muaf tutuyor).
--   Tek kolon hem kilit hem "gönderildi" işareti olsaydı, gönderim sırasında
--   gelen bir deploy mektubu sessizce ve kalıcı olarak kaybettirirdi.
--
-- ⚠️ İki zaman kolonu NULLABLE ve varsayılansız; deneme sayacı sabit DEFAULT 0
--    ile NOT NULL. Kolonlar eklendikten sonraki İLK nöbet turunda,
--    kaydı son 3 gün içinde olan hesaplara mektup OTOMATİK gider. Daha eski
--    hesaplara yalnız operatörün elle çalıştırdığı toplu betikle
--    (`scripts/ops/hosgeldin-toplu.js`).
--
-- Yalnız kolon ekleniyor: var olan satıra yazmıyor, tabloyu yeniden yazmıyor.
ALTER TABLE "User" ADD COLUMN "hosgeldinSahiplenildiAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN "hosgeldinGonderildiAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN "hosgeldinDenemeSayisi" INTEGER NOT NULL DEFAULT 0;
