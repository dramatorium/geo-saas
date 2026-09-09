-- Hesap yasağı (admin, geri alınabilir).
--
-- `bannedAt` dolu = hesap yasaklı; `null` = değil. Ayrı bir boolean bayrak
-- BİLEREK yok: iki alan tutulsaydı ikisi ayrı düşebilir ve "yasaklı mı"
-- sorusunun iki cevabı olurdu.
--
-- `bannedById` yabancı anahtar DEĞİL: yasağı koyan admin ileride silinse bile
-- kimin koyduğu izi kalmalı; FK olsaydı ya silmeyi engellerdi ya da izi
-- `NULL`a çekerdi.
--
-- Yalnız ekliyor: üç nullable kolon, var olan satırlara dokunulmuyor. Yani bu
-- migration'dan sonra eski sürüm uygulama da çalışmaya devam eder (yasak
-- alanlarını okumaz, kimse yasaklı olmaz).
ALTER TABLE "User" ADD COLUMN "bannedAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN "banReason" TEXT;
ALTER TABLE "User" ADD COLUMN "bannedById" TEXT;

-- ⚠️ İNDEKS KOYULMADI, BİLEREK. Önce `User_bannedAt_idx` yazılmıştı; deponun
--    migration denetimi (`scripts/migration-lint.mjs`, kural `index-kilidi`)
--    haklı olarak kırdı: var olan bir tabloda `CREATE INDEX` yazmaları index
--    kurulana kadar kilitler ve `CONCURRENTLY` migration içinde (transaction)
--    çalışmıyor.
--    Denetimi `-- lint-izin:` ile susturmak da yanlış olurdu, çünkü indekse
--    ÖLÇÜLMÜŞ bir ihtiyaç yok: `bannedAt` yalnız tek satır okumalarında
--    (kullanıcı kendi kaydı) ve aktif ADMIN sayımında kullanılıyor; ikisi de
--    indeksten faydalanmıyor. Yasaklı hesapları filtreleyen bir liste ekranı
--    gelirse indeks o zaman, migration DIŞINDA `CONCURRENTLY` ile uygulanır.
