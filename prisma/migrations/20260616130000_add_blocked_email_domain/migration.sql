-- Otomatik büyüyen e-posta domain kara listesi: junk-hesap temizliği silinen disposable
-- hesabın domainini ekler → o domainden tekrar kayıt engellenir (manuel ekleme de mümkün).
CREATE TABLE "BlockedEmailDomain" (
    "id" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "reason" TEXT,
    "source" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BlockedEmailDomain_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BlockedEmailDomain_domain_key" ON "BlockedEmailDomain"("domain");
