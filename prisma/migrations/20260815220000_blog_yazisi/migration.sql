-- BLOG ARTIK VERİTABANINDAN GELİYOR.
--
-- NEDEN: 08-15 kullanıcı isteği, "blog için ayrı panel sistemi, o panelde blog
-- yazılıp paylaşılabilsin". Önceden yazılar `landing/src/lib/yazilar.ts` içinde
-- sabit bir diziydi; yeni yazı yayınlamak kod değişikliği ve DEPLOY demekti.
--
-- ⚠️⚠️ JSON SÜTUNLARI NOT NULL VE VARSAYILANI '[]'. Bu depoda ölçülmüş bir
--    tuzak var: nullable bir Json sütuna düz `null` yazmak
--    PrismaClientValidationError ile 500 üretiyor (`Prisma.DbNull` gerekiyor).
--    Sütunları zorunlu yapıp boş diziyle başlatmak o tuzağı tamamen kapatıyor.
--
-- ⚠️ `bolumler` biçimi landing tarafındaki `RehberBolum` ile birebir aynı olmak
--    zorunda: [{ baslik, paragraflar?: string[], liste?: string[] }]. Blog ve
--    rehber aynı kabuktan basılıyor.
--
-- ⚠️ VERİ TAŞIMASI BU DOSYADA DEĞİL. Mevcut beş yazı ayrı bir betikle
--    (`scripts/blog-yazilarini-tasi.mjs`) aktarılıyor; taşıma tekrar
--    çalıştırılabilir olsun ve metinler SHA ile doğrulanabilsin diye migration'a
--    gömülmedi.

CREATE TYPE "BlogDurum" AS ENUM ('TASLAK', 'YAYINDA');

CREATE TABLE "BlogYazisi" (
  "id"          TEXT NOT NULL,
  "dilim"       TEXT NOT NULL,
  "baslik"      TEXT NOT NULL,
  "ozet"        TEXT NOT NULL,
  "giris"       JSONB NOT NULL DEFAULT '[]',
  "bolumler"    JSONB NOT NULL DEFAULT '[]',
  "rehberler"   JSONB NOT NULL DEFAULT '[]',
  "yazar"       TEXT,
  "yontemNotu"  TEXT,
  "durum"       "BlogDurum" NOT NULL DEFAULT 'TASLAK',
  "yayinTarihi" TIMESTAMP(3),
  "olusturan"   TEXT,
  "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"   TIMESTAMP(3) NOT NULL,

  CONSTRAINT "BlogYazisi_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BlogYazisi_dilim_key" ON "BlogYazisi"("dilim");

-- Liste sorgusu: yayında olanlar, yeniden eskiye.
CREATE INDEX "BlogYazisi_durum_yayinTarihi_idx" ON "BlogYazisi"("durum", "yayinTarihi");
