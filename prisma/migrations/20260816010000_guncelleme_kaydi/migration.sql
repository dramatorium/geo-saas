-- GÜNCELLEMELER (changelog) ARTIK VERİTABANINDAN.
--
-- NEDEN: 08-16 kullanıcı isteği, "aynı yazı olayını güncellemeler kısmı içinde
-- yap, elle yazmak istiyorum". `/degisiklikler` sayfasındaki liste bugüne kadar
-- koddaki BOŞ bir diziydi; girdi eklemek deploy gerektiriyordu.
--
-- ⚠️ BLOGDAN DAHA BASİT, BİLEREK: bölüm/paragraf yapısı YOK. Sayfanın kendi
--    kuralı "tarihli, kısa, abartısız" ve girdi biçimi { tarih, baslik, metin }.
--
-- ⚠️ `BlogDurum` yeniden kullanılıyor; taslak/yayında anlamı birebir aynı,
--    ikinci bir enum yalnız migration maliyeti olurdu.
--
-- ⚠️ VERİ TAŞIMASI YOK: kod tarafındaki liste zaten boştu, taşınacak girdi
--    bulunmuyor.

CREATE TABLE "GuncellemeKaydi" (
  "id"        TEXT NOT NULL,
  "baslik"    TEXT NOT NULL,
  "metin"     TEXT NOT NULL,
  "tarih"     TIMESTAMP(3) NOT NULL,
  "durum"     "BlogDurum" NOT NULL DEFAULT 'TASLAK',
  "olusturan" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "GuncellemeKaydi_pkey" PRIMARY KEY ("id")
);

-- Liste sorgusu: yayında olanlar, yeniden eskiye.
CREATE INDEX "GuncellemeKaydi_durum_tarih_idx" ON "GuncellemeKaydi"("durum", "tarih");
