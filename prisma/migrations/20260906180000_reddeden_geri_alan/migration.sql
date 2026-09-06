-- Reddeden ve geri alan kişi.
--
-- Bu üç fiil (onay, ret, geri alma) aynı alanda tutulamaz: kademe 2 kapısı
-- "onaylayanId" alanına bakıyor ve reddeden kişiyi oraya yazmak, reddedilmiş
-- bir satırı "onaylayanı var" gösterirdi. Bugüne kadar ikisi de hiçbir yere
-- yazılmıyordu, yani "bu değişikliği kim geri aldı" sorusunun cevabı yoktu.
--
-- Yalnız ekliyor: iki nullable kolon, var olan hiçbir satıra dokunulmuyor,
-- yani bu migration'dan sonra eski sürüm uygulama da çalışmaya devam eder.
ALTER TABLE "SayfaDegisikligi" ADD COLUMN "reddedenId" TEXT;
ALTER TABLE "SayfaDegisikligi" ADD COLUMN "geriAlanId" TEXT;
