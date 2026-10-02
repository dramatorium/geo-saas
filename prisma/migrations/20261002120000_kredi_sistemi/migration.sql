-- KREDİ SİSTEMİ (2026-10-02 kullanıcı kararı: "kredi sistemi ekle")
--
-- NE DEĞİŞİYOR: ölçüm, içerik taslağı ve iyileştirme koşusu eskiden üç AYRI
-- aylık kotadan yanıyordu. Artık hepsi tek bir kredi bakiyesinden yanıyor ve
-- her işin kredi fiyatı gerçek maliyetiyle orantılı (8 motorlu ölçüm 10,
-- teknik tarama 2; tam liste `config/krediler.js`).
--
-- ⚠️⚠️ ESKİ KOVALAR SİLİNMİYOR. `UsageReservation` ve `UsageEvent` aynen
--    duruyor ve hâlâ aynı işi görüyor; değişen tek şey `amount` alanının
--    artık 1 değil GERÇEK KREDİ FİYATI taşıması. Rezervasyon mekanizmasını
--    kaldırmak, yarıda kalan işte müşterinin kredisini yakardı.
--
-- ⚠️ BAKİYE BAŞLANGIÇTA 0 VE BU DOĞRU: yükleme kodu (`krediYenileme.js`) ilk
--    koşusunda her workspace'e paketinin kredisini yazıyor ve deftere
--    PAKET_YENILEME satırı düşüyor. Buraya elle bakiye yazmak defterle
--    bakiyeyi daha ilk günde ayrıştırırdı.
--
-- ⚠️ OTOMATİK EK KREDİ VARSAYILAN KAPALI ("müşteri izin verirse otomatik
--    kredi çekebilir yoksa dursun"). İzinsiz çekim iade ve itiraz üretir.

CREATE TYPE "KrediHareketTuru" AS ENUM ('PAKET_YENILEME', 'SATIN_ALMA', 'HARCAMA', 'IADE', 'ELLE');

ALTER TABLE "Workspace"
  ADD COLUMN "krediBakiyesi" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "krediYenilemeAt" TIMESTAMP(3),
  ADD COLUMN "krediOtomatikAlim" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "krediOtomatikPaketId" TEXT,
  ADD COLUMN "krediOtomatikAylikTavan" INTEGER NOT NULL DEFAULT 1;

CREATE TABLE "KrediHareketi" (
  "id"            TEXT NOT NULL,
  "workspaceId"   TEXT NOT NULL,
  "tur"           "KrediHareketTuru" NOT NULL,
  "miktar"        INTEGER NOT NULL,
  "sonrakiBakiye" INTEGER NOT NULL,
  "operation"     TEXT,
  "reservationId" TEXT,
  "paymentId"     TEXT,
  "tenantId"      TEXT,
  "aciklama"      TEXT NOT NULL,
  "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "KrediHareketi_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "KrediHareketi_workspaceId_createdAt_idx" ON "KrediHareketi"("workspaceId", "createdAt");
CREATE INDEX "KrediHareketi_reservationId_idx" ON "KrediHareketi"("reservationId");

ALTER TABLE "KrediHareketi" ADD CONSTRAINT "KrediHareketi_workspaceId_fkey"
  FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
