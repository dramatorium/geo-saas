-- Süreli IP yasağı.
--
-- Hesap askıya alınınca o hesabın son kullandığı IP'ler bir süre (varsayılan
-- 7 gün) kapatılıyor: o sürede o IP'den kayıt ve giriş yok.
--
-- ⚠️ SÜRELİ, KALICI DEĞİL. Türkiye'de mobil operatörler CGNAT kullanıyor (tek
--    IP = binlerce abone) ve ofis ağında tek IP tüm şirket demek. Kalıcı yasak
--    hedefi tutmazken (modem kapat-aç = yeni IP, VPN = bir tık) masum
--    müşteriyi süresiz dışarıda bırakırdı.
--
-- ⚠️ Süre dolan satırı silen bir iş YOK, gerek de yok: sorgular
--    `expiresAt > now()` ile bakıyor ve satır sayısı küçük kalıyor.
--
-- ⚠️ `ip` UNIQUE: aynı IP ikinci kez yasaklanınca yeni satır değil, süresi
--    uzayan tek satır olsun (kopya satır "hangisi geçerli" sorusunu doğurur).
--
-- Yeni tablo: var olan hiçbir satıra dokunmuyor, kilit üretmiyor.
CREATE TABLE "BannedIp" (
    "id" TEXT NOT NULL,
    "ip" TEXT NOT NULL,
    "reason" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "userId" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BannedIp_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BannedIp_ip_key" ON "BannedIp"("ip");

CREATE INDEX "BannedIp_expiresAt_idx" ON "BannedIp"("expiresAt");
