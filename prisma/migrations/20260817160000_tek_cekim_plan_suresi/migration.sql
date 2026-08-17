-- Tek çekim (banka kartı) ödemesi için plan süresi.
--
-- ⚠️⚠️ NEDEN GEREKLİ. Abonelikte planın ne zaman biteceğini iyzico webhook'u
--    söylüyor. Tek çekimde sağlayıcı bir daha aramıyor: süreyi biz takip edip
--    erişimi biz kapatmak zorundayız. Bu iki kolon olmadan bir kez ödeyen
--    müşteri SÜRESİZ erişirdi.
--
-- ⚠️⚠️ VARSAYILAN 'MANUAL' BİLİNÇLİ. Mevcut tüm workspace satırları bu değeri
--    alıyor ve süre bitirici YALNIZ 'ONE_TIME' satırlara dokunuyor. Yani bu
--    migration yayına çıktığı gün hiçbir mevcut müşterinin erişimi
--    değişmiyor; 'SUBSCRIPTION' bile geriye dönük doldurulmuyor çünkü abonelik
--    yolu zaten bu kolonu okumuyor.
--
-- ⚠️ Tamamen eklemeli: kolon düşmüyor, tip daralmıyor, veri taşınmıyor.

CREATE TYPE "PlanSource" AS ENUM ('MANUAL', 'SUBSCRIPTION', 'ONE_TIME');

ALTER TABLE "Workspace"
  ADD COLUMN "planPaidUntil" TIMESTAMP(3),
  ADD COLUMN "planSource" "PlanSource" NOT NULL DEFAULT 'MANUAL';

-- Süre bitirici her turda `planSource = 'ONE_TIME' AND plan <> 'FREE' AND
-- planPaidUntil < eşik` sorguyor. Kısmi indeks: tabloda bu satırlar azınlıkta
-- kalacağı için tam indeks boşuna yer kaplardı.
CREATE INDEX "Workspace_planSource_planPaidUntil_idx"
  ON "Workspace"("planSource", "planPaidUntil")
  WHERE "planSource" = 'ONE_TIME';
