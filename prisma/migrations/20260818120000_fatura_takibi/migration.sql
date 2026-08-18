-- Fatura takibi: satış anındaki fatura bilgisi + fatura kaydı.
--
-- ⚠️⚠️ NEDEN GEREKLİ. İki eksik birden vardı:
--    1) Fatura bilgileri HİÇBİR YERE yazılmıyordu. Checkout'ta iyzico'ya
--       iletilip unutuluyordu; oysa fatura kesmek için müşterinin unvanı,
--       VKN/TCKN'si ve adresi gerekiyor. Fatura kesilemez durumdaydık.
--    2) "Bu ödemenin faturası kesildi mi" bilgisi hiç yoktu. Ödemeler
--       birikirken bunu elle takip etmek mümkün değil ve atlanan bir fatura
--       sonradan pahalıya patlar.
--
-- ⚠️ ANLIK GÖRÜNTÜ, CANLI REFERANS DEĞİL. `billingSnapshot` satış anındaki
--    hâli tutuyor: müşteri sonradan adresini değiştirse bile o satışın
--    faturası eski adrese kesilmiş olmalı.
--
-- ⚠️ KVKK: `billingSnapshot` kişisel veri içeriyor (TCKN, adres). Saklama
--    gerekçesi yasal fatura yükümlülüğü. Workspace silinince CASCADE ile
--    gidiyor, ayrıca bir temizlik gerekmiyor.
--
-- ⚠️ Tamamen eklemeli: bir kolon + bir tablo + iki enum. Mevcut hiçbir kolon
--    düşmüyor, tip daralmıyor, veri taşınmıyor. Yayına çıktığı gün hiçbir
--    davranış değişmiyor; `Invoice` tablosu boş başlıyor.

CREATE TYPE "BelgeTuru" AS ENUM ('BELIRSIZ', 'E_FATURA', 'E_ARSIV');
CREATE TYPE "FaturaDurumu" AS ENUM ('BEKLIYOR', 'KESILDI', 'BASARISIZ', 'IPTAL');

ALTER TABLE "Payment"
  ADD COLUMN "billingSnapshot" JSONB;

CREATE TABLE "Invoice" (
  "id"            TEXT NOT NULL,
  -- ⚠️ Ödeme başına TEK fatura: aynı tahsilat için iki belge kesilemez.
  "paymentId"     TEXT NOT NULL,
  "workspaceId"   TEXT NOT NULL,
  -- ⚠️ Varsayılan BELIRSIZ, bilerek: müşteri e-Fatura mükellefiyse e-Arşiv
  -- kesmek geçerli belge üretmez. Tür bilinmiyorsa tahmin etmek yerine
  -- operatöre sorulacak.
  "belgeTuru"     "BelgeTuru" NOT NULL DEFAULT 'BELIRSIZ',
  "durum"         "FaturaDurumu" NOT NULL DEFAULT 'BEKLIYOR',
  "providerRef"   TEXT,
  "invoiceNumber" TEXT,
  "issuedAt"      TIMESTAMP(3),
  "hataMesaji"    TEXT,
  "not"           TEXT,
  "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"     TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Invoice_paymentId_key" ON "Invoice"("paymentId");
-- Bekleyen faturaların listesi tek sorgu.
CREATE INDEX "Invoice_durum_createdAt_idx" ON "Invoice"("durum", "createdAt");
CREATE INDEX "Invoice_workspaceId_idx" ON "Invoice"("workspaceId");

ALTER TABLE "Invoice"
  ADD CONSTRAINT "Invoice_paymentId_fkey"
  FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Invoice"
  ADD CONSTRAINT "Invoice_workspaceId_fkey"
  FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
