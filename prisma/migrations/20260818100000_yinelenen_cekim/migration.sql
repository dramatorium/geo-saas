-- Kendi yürüttüğümüz yinelenen çekim: kart saklama + yetki + dönem kaydı.
--
-- ⚠️⚠️ NEDEN GEREKLİ. iyzico'nun hazır abonelik ürünü banka kartını reddediyor
--    ("Bu işlemde banka kartı ile ödeme yapılamaz"), çünkü sonraki çekimleri
--    3DS'siz yapıyor ve Türkiye'de banka kartı her işlemde 3DS istiyor. Kart
--    şemalarının tanıdığı çıkış: ilk ödeme müşteri ekranın başındayken 3DS ile
--    geçer, kart saklanır, sonraki çekimler "yinelenen, tüccar başlattı"
--    işaretiyle muafiyet alır. Bu üç tablo o yolu kuruyor.
--
-- ⚠️ TAMAMEN EKLEMELİ. Üç yeni tablo, iki yeni enum. Mevcut hiçbir tabloda
--    kolon düşmüyor, tip daralmıyor, veri taşınmıyor. `Payment` tarafındaki
--    ilişki yalnız Prisma seviyesinde geriye bakış; yabancı anahtar
--    `RecurringCharge` üzerinde duruyor, `Payment` tablosu DEĞİŞMİYOR.
--
-- ⚠️ Bu migration yayına çıktığı gün hiçbir davranış değişmiyor: tablolar boş,
--    çekim işçisi ayrı bir bayrağın arkasında ve varsayılanı kapalı.

CREATE TYPE "MandateStatus" AS ENUM ('ACTIVE', 'PAST_DUE', 'CANCELED', 'EXPIRED');
CREATE TYPE "ChargeStatus" AS ENUM ('CLAIMED', 'SUCCEEDED', 'FAILED', 'ABANDONED');

-- Saklanan kart. ⚠️ KART NUMARASI BU TABLOYA HİÇ GELMİYOR: sağlayıcı jeton
-- veriyor, biz jetonu ve gösterim için son dört haneyi tutuyoruz.
CREATE TABLE "StoredCard" (
  "id"          TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "provider"    TEXT NOT NULL DEFAULT 'iyzico',
  "cardUserKey" TEXT NOT NULL,
  "cardToken"   TEXT NOT NULL,
  "lastFour"    TEXT,
  "association" TEXT,
  -- CREDIT_CARD / DEBIT_CARD. Bu motorun var olma sebebi bu alan.
  "cardType"    TEXT,
  "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  -- Silme iz bırakıyor: hangi kartla çekim yapıldığı geçmiş kayıtlardan
  -- okunabilir kalmalı.
  "deletedAt"   TIMESTAMP(3),
  CONSTRAINT "StoredCard_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "StoredCard_workspaceId_cardToken_key"
  ON "StoredCard"("workspaceId", "cardToken");
CREATE INDEX "StoredCard_workspaceId_deletedAt_idx"
  ON "StoredCard"("workspaceId", "deletedAt");

-- Müşterinin "her ay bu paketi bu karttan çek" yetkisi.
CREATE TABLE "RecurringMandate" (
  "id"              TEXT NOT NULL,
  -- Workspace başına TEK yetki (`BillingSubscription` ile aynı kural).
  "workspaceId"     TEXT NOT NULL,
  "storedCardId"    TEXT NOT NULL,
  "packageId"       TEXT NOT NULL,
  "plan"            "Plan" NOT NULL,
  -- ⚠️⚠️ ONAY ANINDAKİ TUTAR, DONDURULMUŞ. Çekim anında katalogdan okusaydık
  -- bir zam, müşterinin onaylamadığı tutarı sessizce çekerdi.
  "amountTRY"       DECIMAL(10,2) NOT NULL,
  "status"          "MandateStatus" NOT NULL DEFAULT 'ACTIVE',
  "consentAt"       TIMESTAMP(3) NOT NULL,
  "consentIp"       TEXT,
  "nextChargeAt"    TIMESTAMP(3) NOT NULL,
  "lastChargedAt"   TIMESTAMP(3),
  "failureCount"    INTEGER NOT NULL DEFAULT 0,
  "lastFailureAt"   TIMESTAMP(3),
  "lastFailureCode" TEXT,
  "canceledAt"      TIMESTAMP(3),
  "canceledBy"      TEXT,
  "createdAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"       TIMESTAMP(3) NOT NULL,
  CONSTRAINT "RecurringMandate_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "RecurringMandate_workspaceId_key"
  ON "RecurringMandate"("workspaceId");
-- Çekim işçisinin tek sorgusu: vakti gelmiş aktif yetkiler.
CREATE INDEX "RecurringMandate_status_nextChargeAt_idx"
  ON "RecurringMandate"("status", "nextChargeAt");

-- Tek bir dönemin çekim denemesi.
--
-- ⚠️⚠️ BU TABLONUN ASIL İŞİ ÇİFT ÇEKİMİ ENGELLEMEK. Aşağıdaki tekil indeks
--    (mandateId, periodStart) bir dönem için ikinci satır açılmasını
--    VERİTABANI SEVİYESİNDE engelliyor. Satır sağlayıcı çağrısından ÖNCE
--    açılıyor: iş iki kez koşarsa ikinci koşu ekleme hatası alıp atlıyor.
--    Bu indeks düşerse çakışan iki koşu müşteriden iki kez para çeker.
CREATE TABLE "RecurringCharge" (
  "id"             TEXT NOT NULL,
  "mandateId"      TEXT NOT NULL,
  "periodStart"    TIMESTAMP(3) NOT NULL,
  "paymentId"      TEXT,
  "status"         "ChargeStatus" NOT NULL DEFAULT 'CLAIMED',
  "attemptCount"   INTEGER NOT NULL DEFAULT 0,
  "lastAttemptAt"  TIMESTAMP(3),
  "failureCode"    TEXT,
  "failureMessage" TEXT,
  "succeededAt"    TIMESTAMP(3),
  "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"      TIMESTAMP(3) NOT NULL,
  CONSTRAINT "RecurringCharge_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "RecurringCharge_mandateId_periodStart_key"
  ON "RecurringCharge"("mandateId", "periodStart");
CREATE UNIQUE INDEX "RecurringCharge_paymentId_key"
  ON "RecurringCharge"("paymentId");
CREATE INDEX "RecurringCharge_status_lastAttemptAt_idx"
  ON "RecurringCharge"("status", "lastAttemptAt");

ALTER TABLE "StoredCard"
  ADD CONSTRAINT "StoredCard_workspaceId_fkey"
  FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "RecurringMandate"
  ADD CONSTRAINT "RecurringMandate_workspaceId_fkey"
  FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ⚠️ Kart satırı CASCADE ile SİLİNMİYOR (RESTRICT): yetkisi duran bir kartın
-- kaydı kaybolursa hangi kartla çekim yapıldığı sorusu cevapsız kalır.
ALTER TABLE "RecurringMandate"
  ADD CONSTRAINT "RecurringMandate_storedCardId_fkey"
  FOREIGN KEY ("storedCardId") REFERENCES "StoredCard"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "RecurringCharge"
  ADD CONSTRAINT "RecurringCharge_mandateId_fkey"
  FOREIGN KEY ("mandateId") REFERENCES "RecurringMandate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "RecurringCharge"
  ADD CONSTRAINT "RecurringCharge_paymentId_fkey"
  FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
