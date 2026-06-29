-- Profil düzenleme (PATCH /auth/me): kullanıcı handle (benzersiz) + kısa biyografi.
-- username NULLABLE + UNIQUE → Postgres'te birden çok NULL'a izin verir (handle
-- belirlemeyen kullanıcılar çakışmaz); ilk handle set edildiğinde benzersizlik denetlenir.
ALTER TABLE "User" ADD COLUMN "username" TEXT;
ALTER TABLE "User" ADD COLUMN "bio" TEXT;
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");
