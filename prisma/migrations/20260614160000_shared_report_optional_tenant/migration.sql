-- Lead-magnet (#8): public hızlı tarama raporu tenant'sız (anonim) paylaşılabilir.
-- SharedReport.tenantId artık opsiyonel (NULL = anonim lead-magnet raporu).
ALTER TABLE "SharedReport" ALTER COLUMN "tenantId" DROP NOT NULL;
