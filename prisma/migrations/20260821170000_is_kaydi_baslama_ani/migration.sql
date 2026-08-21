-- İşin gerçekten başladığı an. `createdAt` kuyruğa giriş, `updatedAt` son geçiş;
-- ikisinin farkı kuyruk beklemesi ile çalışma süresini birbirine karıştırıyor.
-- SLO "işlerin %99'u X dakika içinde BAŞLAR" sorusu bu kolon olmadan cevaplanamıyor.
--
-- Kilit riski yok: nullable kolon, varsayılansız.

-- AlterTable
ALTER TABLE "JobQueueTracker" ADD COLUMN     "startedAt" TIMESTAMP(3);
