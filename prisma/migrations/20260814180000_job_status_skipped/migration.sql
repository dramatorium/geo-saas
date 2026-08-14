-- ATLANAN İŞ ARTIK "TAMAMLANDI" DEĞİL: JobStatus.SKIPPED + gerekçe kolonları.
--
-- NEDEN: plan/kota kapısı kapalıyken işlemci bilerek FIRLATMIYOR (`attempts:5`
-- ile beş kez tekrarlanmasının anlamı yok), yani BullMQ işi başarıyla biter ve
-- izleyiciye düz COMPLETED yazılıyordu. İzlemede hiç üretim yapılmamış hafta,
-- üretim yapılmış haftadan ayırt edilemiyordu ("senin için şunu ürettim" yalanı).
-- Ayrım önce `errorLog`a `ATLANDI::KOD::sebep` damgası yazılarak kuruldu (şema o
-- turda kapalıydı). Damga çalışıyordu ama `errorLog` HATA KANALI: onboarding ucu
-- (`controllers/tenantController.js` -> getOnboardingStatus) o kolonu HAM
-- döndürüyor ve panel kırmızı kutuda basıyor.
--
-- GERİ UYUMLULUK: enum'a yalnız DEĞER EKLENİYOR (mevcut satırların statüsü
-- değişmiyor), iki kolon nullable + varsayılansız (eski satırlarda NULL = atlama
-- bilgisi yok). Damgalı ESKİ satırlar da okunabilir kalıyor: `atlamaCoz` önce
-- kolona, kolon boşsa `errorLog` damgasına bakıyor (services/queue/jobSkip.js).
--
-- ⚠️ PG 12+ gerekli (prod postgres:16): `ALTER TYPE ... ADD VALUE` transaction
--    içinde çalışır, YENİ DEĞER aynı transaction'da KULLANILAMAZ. Bu dosya değeri
--    yalnız ekliyor, hiçbir satıra yazmıyor; kod tarafı bir sonraki açılışta
--    (migrate deploy -> node) yazmaya başlar. Aynı desen daha önce
--    20260612120000_add_meta_tags_asset ile prod'da koştu.
-- ⚠️ Admin'in "Hatalı job" listesi `status IN ('FAILED','PAUSED')` süzüyor;
--    SKIPPED oraya DÜŞMEZ (bilerek: atlama arıza değil).
ALTER TYPE "JobStatus" ADD VALUE IF NOT EXISTS 'SKIPPED';

-- Atlama gerekçesi: makine kodu (PLAN/KOTA/TEKRAR) + kapının insan-okur cümlesi.
-- Tek JSONB yerine iki skaler: `Json?` kolona düz `null` yazmak gerçek Prisma'da
-- PrismaClientValidationError (500) veriyor (bu depoda ölçüldü) ve temizleme
-- sıcak yolda.
ALTER TABLE "JobQueueTracker" ADD COLUMN "skipCode" TEXT;
ALTER TABLE "JobQueueTracker" ADD COLUMN "skipReason" TEXT;
