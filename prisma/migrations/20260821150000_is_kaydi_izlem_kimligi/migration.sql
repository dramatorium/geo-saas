-- İş kaydına izlem kimliği: operatör "bu iş neden patladı"dan log satırlarına
-- geçebilsin. Gerekçe: services/observability/izlem.js
--
-- lint-izin: index-kilidi tablo 226 satir (uretimde olculdu), index kurulumu milisaniye surer; CONCURRENTLY migration icinde calismiyor ve bu boyutta gereksiz
--
-- ⚠️ Index ŞİMDİ kuruluyor, tablo küçükken: aynı işi tablo büyüdükten sonra
--    yapmak gerçek bir kilit riski olurdu (bkz. docs/MIGRATIONS.md).

-- AlterTable
ALTER TABLE "JobQueueTracker" ADD COLUMN     "izlemId" TEXT;

-- CreateIndex
CREATE INDEX "JobQueueTracker_izlemId_idx" ON "JobQueueTracker"("izlemId");
