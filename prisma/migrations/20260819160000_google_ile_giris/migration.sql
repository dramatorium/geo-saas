-- Google ile kaydol/giriş (2026-08-19)
--
-- İKİ DEĞİŞİKLİK:
--   1) "User"."password" NULLABLE oldu. Google'la gelen kullanıcının parolası
--      yok; uydurma bir hash yazmak kullanıcıya bilmediği bir parolayla
--      "girebiliyormuş" görünümü verirdi.
--   2) "User"."googleSub" eklendi (UNIQUE). Google hesabının değişmez kimliği.
--      Eşleştirme önce buradan yapılıyor: kullanıcı Google e-postasını
--      değiştirdiğinde ikinci bir hesap doğmasın.
--
-- ⚠️⚠️ NOT NULL -> NULL YÖNÜ GÜVENLİ VE GERİ ALINABİLİR DEĞİL.
--    Gevşetme mevcut hiçbir satırı bozmaz (hepsinin parolası dolu) ve tablo
--    kilidi yalnız katalog güncellemesi kadar sürer, satır taraması YOK.
--    Ama geri almak (`SET NOT NULL`) o ana kadar açılmış Google-only hesaplar
--    yüzünden PATLAR; geri dönüş isteniyorsa önce o satırlara parola
--    kurulmalı ya da satırlar silinmeli.
--
-- ⚠️ `googleSub` UNIQUE indeksi CONCURRENTLY DEĞİL, bilerek: Prisma
--    migration'ları tek transaction içinde koşuyor ve `CREATE INDEX
--    CONCURRENTLY` orada çalışmıyor. Kolon yeni ve tamamen NULL olduğu için
--    indeks kurulumu anlık; satır sayısından bağımsız.
--    ⚠️ Postgres'te UNIQUE indeks birden çok NULL'a izin verir, yani parolayla
--       kayıtlı binlerce mevcut kullanıcı (`googleSub IS NULL`) çakışmaz.

ALTER TABLE "User" ALTER COLUMN "password" DROP NOT NULL;

ALTER TABLE "User" ADD COLUMN "googleSub" TEXT;

CREATE UNIQUE INDEX "User_googleSub_key" ON "User"("googleSub");
