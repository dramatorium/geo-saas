-- ══════════════════════════════════════════════════════════════════════════
-- İKİ BÜTÜNLÜK DÜZELTMESİ (08-19)
--
-- 1) Studio'nun DÖRT modelinde `tenantId` düz `String`di, yabancı anahtar YOKTU:
--    ContentRevision, SeoConfiguration, ContentDeployment, DeploymentVerification.
--    Kardeş beş model (ContentDocument, AnalysisRun, DeploymentTarget,
--    ConnectorInstallation, BrandProfile) baştan beri gerçek FK taşıyordu.
--    Sonuç: var olmayan ya da YANLIŞ bir tenantId yazımını veritabanı kabul
--    ediyordu. Böyle bir satır hiçbir ekranda görünmez (tüm Studio okumaları
--    `where: { tenantId }` süzgeciyle çalışıyor), yani hata ancak sessiz veri
--    kaybı olarak fark edilirdi.
--
-- 2) WpDeploymentReceipt.boostRunId `ON DELETE CASCADE` idi. Model kendi
--    açıklamasında "değişmez makbuz" diyor ama BoostRun silinince makbuz da
--    gidiyordu.
--
-- ⚠️ TAMAMEN GERİ ALINABİLİR DEĞİL: 3. bölümdeki yedek DELETE'ler satır siler.
--    Aşağıda neden önce ONARIM denendiği açıklanıyor; ölçümde o DELETE'lerin
--    0 satır etkilemesi bekleniyor.
-- ⚠️ Prisma migration'ları tek transaction içinde koşuyor (Postgres DDL
--    transactional). Yani aşağıdaki adımlardan biri patlarsa hiçbiri kalıcı
--    olmuyor; temizlik ile FK ekleme arasında "yarı uygulanmış" bir durum yok.
-- ══════════════════════════════════════════════════════════════════════════


-- ──────────────────────────────────────────────────────────────────────────
-- BÖLÜM 1: ÖNCE ONARIM (yetim tenantId'yi EBEVEYNDEN doldur)
--
-- ⚠️⚠️ NEDEN ÖNCE ONARIM, NEDEN DÜZ DELETE DEĞİL: yetim satır demek "tenantId
--    kolonu bozuk" demek, "satır çöp" demek DEĞİL. Örneğin bir ContentRevision'ın
--    `documentId`i GEÇERLİ olabilir (o kolonun FK'si zaten var); o revision
--    gerçek müşteri içeriğidir. Onu silmek (a) gerçek içeriği yok eder,
--    (b) `ContentDocument.currentRevisionId` FK DEĞİL, o yüzden sessizce
--    sarkan bir işaretçi bırakırdı. Ebeveynin `tenantId`i her zaman GEÇERLİDİR
--    (ContentDocument.tenantId ve ContentDeployment.tenantId FK'lidir /
--    bu migration'da FK'li hâle geliyor), yani onarım kaynağı güvenilir.
--
-- ⚠️ Bu ifadeler yalnız BOZUK satırlara dokunuyor (`NOT EXISTS` süzgeci).
--    tenantId'si geçerli ama ebeveyninden FARKLI olan satırlara BİLEREK
--    dokunulmuyor: FK onları zaten kabul eder ve "sessizce satırı başka
--    tenant'a taşımak" bir şema migration'ının işi değil. O sınıf ayrı bir
--    ölçüm + karar ister (aşağıdaki tespit sorgusu bunun içindir).
-- ──────────────────────────────────────────────────────────────────────────

UPDATE "ContentRevision" r
   SET "tenantId" = d."tenantId"
  FROM "ContentDocument" d
 WHERE r."documentId" = d."id"
   AND NOT EXISTS (SELECT 1 FROM "Tenant" t WHERE t."id" = r."tenantId");

UPDATE "SeoConfiguration" s
   SET "tenantId" = d."tenantId"
  FROM "ContentDocument" d
 WHERE s."documentId" = d."id"
   AND NOT EXISTS (SELECT 1 FROM "Tenant" t WHERE t."id" = s."tenantId");

UPDATE "ContentDeployment" p
   SET "tenantId" = d."tenantId"
  FROM "ContentDocument" d
 WHERE p."documentId" = d."id"
   AND NOT EXISTS (SELECT 1 FROM "Tenant" t WHERE t."id" = p."tenantId");

-- DeploymentVerification, ContentDeployment'tan onarılıyor; bu yüzden SIRA ÖNEMLİ,
-- yukarıdaki ContentDeployment onarımından SONRA gelmek zorunda.
UPDATE "DeploymentVerification" v
   SET "tenantId" = p."tenantId"
  FROM "ContentDeployment" p
 WHERE v."deploymentId" = p."id"
   AND NOT EXISTS (SELECT 1 FROM "Tenant" t WHERE t."id" = v."tenantId");


-- ──────────────────────────────────────────────────────────────────────────
-- BÖLÜM 2: KALAN YETİMİ SİL (yedek ağ)
--
-- ⚠️⚠️ NEDEN GEREKLİ: `ALTER TABLE ... ADD CONSTRAINT FOREIGN KEY` mevcut
--    satırları DOĞRULAR ve tek bir yetim satır bile onu 23503 ile düşürür
--    (yerel PG 16.14 replikasında ölçüldü: tek bozuk tenantId, ADD CONSTRAINT'i
--    patlattı). Transaction sayesinde migration yarıda kalmaz ama DEPLOY DURUR.
--    Bu yüzden temizlik FK'lardan ÖNCE yazıldı.
--
-- ⚠️ Bölüm 1'den sonra bu DELETE'lerin 0 satır etkilemesi BEKLENİYOR: onarım
--    kaynağı olan ebeveyn kolonları NOT NULL + FK'li, yani her satırın
--    onarılabilir bir ebeveyni var. Yine de bırakıldılar: beklentiye göre değil
--    gerçeğe göre çalışmalı, ve "deploy 23503 ile duruyor" en kötü sonuç.
--
-- Silme sırası ÇOCUKTAN EBEVEYNE: DeploymentVerification -> ContentDeployment.
-- (Aksi sırada aynı satırlar cascade ile zaten giderdi, ama sıra açık yazılınca
--  ne olduğu okunabiliyor.)
-- ──────────────────────────────────────────────────────────────────────────

DELETE FROM "DeploymentVerification" v
 WHERE NOT EXISTS (SELECT 1 FROM "Tenant" t WHERE t."id" = v."tenantId");

DELETE FROM "ContentDeployment" p
 WHERE NOT EXISTS (SELECT 1 FROM "Tenant" t WHERE t."id" = p."tenantId");

DELETE FROM "SeoConfiguration" s
 WHERE NOT EXISTS (SELECT 1 FROM "Tenant" t WHERE t."id" = s."tenantId");

DELETE FROM "ContentRevision" r
 WHERE NOT EXISTS (SELECT 1 FROM "Tenant" t WHERE t."id" = r."tenantId");

-- Yukarıdaki son DELETE bir revision sildiyse `ContentDocument.currentRevisionId`
-- artık olmayan bir satırı gösteriyor olabilir (o kolon BİLEREK FK değil, bkz.
-- schema.prisma). Sarkan işaretçiyi NULL'a çekiyoruz: olmayan bir kimliği
-- göstermektense boş olması her zaman daha tutarlı. Bugün o kolon yalnız
-- YAZILIYOR (services/studio/revisionService.js), hiçbir yerde okunmuyor,
-- yani bu temizliğin davranışsal yan etkisi yok.
UPDATE "ContentDocument" d
   SET "currentRevisionId" = NULL
 WHERE d."currentRevisionId" IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM "ContentRevision" r WHERE r."id" = d."currentRevisionId");


-- ──────────────────────────────────────────────────────────────────────────
-- BÖLÜM 3: DÖRT YABANCI ANAHTAR
--
-- ⚠️ İNDEKS EKLENMEDİ, bilerek. Postgres FK'yı otomatik indekslemez ve bu dört
--    kolonda `ON DELETE CASCADE` var, yani indekssiz kalsalardı her tenant
--    silmede tam tablo taraması yapılırdı (bkz. 20260817120000 migration'ının
--    gerekçesi). Ama dördünde de tenantId ZATEN bir indeksin BAŞTAKİ kolonu:
--      ContentRevision        -> ("tenantId","state")
--      SeoConfiguration       -> ("tenantId")
--      ContentDeployment      -> ("tenantId","state")
--      DeploymentVerification -> ("tenantId","kind","checkedAt")
--    PG 16.14'te EXPLAIN ile ölçüldü: `WHERE "tenantId" = $1` sorgusu bileşik
--    indeksi Bitmap Index Scan ile kullanıyor (hem cascade DELETE hem RI kilit
--    sorgusu). İkinci bir tek-kolon indeks yalnız yazma maliyeti ve disk olurdu.
--
-- ⚠️ Bu dört satır ZATEN documentId/deploymentId üzerinden Cascade siliniyordu;
--    tenantId FK'si İKİNCİ bir cascade yolu açıyor. Postgres aynı satıra inen
--    iki cascade yolundan rahatsız olmuyor (yerel replikada `DELETE FROM
--    "Tenant"` hem tekil hem çoklu satırla ölçüldü, hatasız). Silme sırası
--    değişmiyor, ikinci yol satırı bulamayıp boş dönüyor.
-- ──────────────────────────────────────────────────────────────────────────

-- AddForeignKey
ALTER TABLE "ContentRevision" ADD CONSTRAINT "ContentRevision_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeoConfiguration" ADD CONSTRAINT "SeoConfiguration_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentDeployment" ADD CONSTRAINT "ContentDeployment_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeploymentVerification" ADD CONSTRAINT "DeploymentVerification_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ──────────────────────────────────────────────────────────────────────────
-- BÖLÜM 4: "DEĞİŞMEZ MAKBUZ" ARTIK CASCADE İLE SİLİNMİYOR
--
-- WpDeploymentReceipt.boostRunId: CASCADE -> RESTRICT.
--
-- ÖLÇÜM 1 (kod): `boostRun.delete` / `boostRun.deleteMany` deponun HİÇBİR
--   yerinde yok. Tarananlar: services/, controllers/, scripts/, routes/,
--   workers/, test/, prisma/ ve ham SQL (`DELETE FROM "BoostRun"`).
--   `services/maintenance/retention.js` içindeki silinen model listesi tek tek
--   okundu (citationMetric, analysisRun, usageEvent, serpRankCheck,
--   technicalCrawl, usageReservation, refreshToken, authToken, jobQueueTracker,
--   anomalyLog, workspaceInvite, sharedReport); BoostRun orada YOK.
--   Yani RESTRICT, bu migration yazılırken var olan hiçbir yolu kırmıyor.
--
--   ⚠️⚠️ AYNI GÜN, PARALEL İŞ (ölçüm 1'in son durumu): retention.js'e
--   `pruneBoostRunsKeepLatest` ekleniyor, yani BoostRun'ın İLK silme yolu
--   doğuyor. O kod bu RESTRICT'e göre yazılmış: makbuzu olan koşuların kimlik
--   kümesini önce okuyup onları ATLIYOR ve WpDeploymentReceipt'i hiç budamıyor.
--   Bağ çift yönlü: atlama kaldırılırsa budama P2003 alır ve parça hâlindeki
--   deleteMany komple düşer. Doğru tepki RESTRICT'i gevşetmek DEĞİL, atlamayı
--   geri koymaktır; gevşetmek teslim makbuzunu sessizce yok eder.
--
-- ÖLÇÜM 2 (veritabanı, PG 16.14 yerel replika): tenant silme yolu RESTRICT ile
--   de ÇALIŞIYOR. Endişe gerçekti çünkü bir ELMAS var:
--     Tenant -> BoostRun            (CASCADE)
--     Tenant -> WpDeploymentReceipt (CASCADE)
--     WpDeploymentReceipt -> BoostRun (bu migration'da RESTRICT)
--   Gerçek tablo adları/kısıt sırasıyla replika kuruldu; hem
--   `DELETE FROM "Tenant" WHERE id = ...` hem workspaceId süzgeçli çoklu
--   DELETE denendi: İKİSİ DE HATASIZ. tenantId cascade'i makbuzu aynı ifade
--   içinde siliyor ve RESTRICT denetimi geriye referans veren satır bulamıyor.
--   Kısıtların yaratılma sırası ters çevrilip tekrar ölçüldü, sonuç aynı.
--   Doğrudan `DELETE FROM "BoostRun"` ise beklendiği gibi 23503 veriyor,
--   yani makbuz korunuyor.
--   İlgili canlı yollar: controllers/tenantController.js (deleteTenant),
--   controllers/authController.js (deleteOwnAccount), services/auth/junkCleanup.js.
--
-- ⚠️ `SET NULL` BİLEREK SEÇİLMEDİ: değişmez kaydı MUTASYONA uğratırdı (kolonu
--    nullable yapmak gerekirdi), makbuzun hangi Boost'u belgelediği kaybolurdu
--    ve `@unique` işlevsizleşirdi (Postgres birden çok NULL'a izin verir).
--    RESTRICT bağı koruyor ve kararı insana bırakıyor.
--
-- ⚠️ DROP + ADD arasında tabloda ACCESS EXCLUSIVE kilit var, yani eşzamanlı
--    yazıcılar bekliyor; ara pencerede kısıtsız satır giremiyor. Tablo yeni ve
--    küçük (Connector v2, 08-13), kilit süresi kabul edilebilir. Tablo büyürse
--    `NOT VALID` + ayrı `VALIDATE CONSTRAINT` gerekir.
-- ──────────────────────────────────────────────────────────────────────────

-- DropForeignKey
ALTER TABLE "WpDeploymentReceipt" DROP CONSTRAINT "WpDeploymentReceipt_boostRunId_fkey";

-- AddForeignKey
ALTER TABLE "WpDeploymentReceipt" ADD CONSTRAINT "WpDeploymentReceipt_boostRunId_fkey" FOREIGN KEY ("boostRunId") REFERENCES "BoostRun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ──────────────────────────────────────────────────────────────────────────
-- YAYINDAN SONRA ELLE ÇALIŞTIRILACAK TESPİT SORGUSU (migration'ın parçası DEĞİL)
--
-- FK artık "olmayan tenant"ı yakalıyor ama "başka tenant'a damgalanmış satır"ı
-- yakalayamaz (o tenant gerçekten var). Aşağıdaki sorgu o sınıfı sayar; sıfır
-- dönmezse ayrı bir düzeltme + sızıntı incelemesi gerekir:
--
--   SELECT 'ContentRevision' AS tablo, count(*) FROM "ContentRevision" r
--     JOIN "ContentDocument" d ON d."id" = r."documentId" WHERE d."tenantId" <> r."tenantId"
--   UNION ALL SELECT 'SeoConfiguration', count(*) FROM "SeoConfiguration" s
--     JOIN "ContentDocument" d ON d."id" = s."documentId" WHERE d."tenantId" <> s."tenantId"
--   UNION ALL SELECT 'ContentDeployment', count(*) FROM "ContentDeployment" p
--     JOIN "ContentDocument" d ON d."id" = p."documentId" WHERE d."tenantId" <> p."tenantId"
--   UNION ALL SELECT 'DeploymentVerification', count(*) FROM "DeploymentVerification" v
--     JOIN "ContentDeployment" p ON p."id" = v."deploymentId" WHERE p."tenantId" <> v."tenantId";
-- ──────────────────────────────────────────────────────────────────────────
