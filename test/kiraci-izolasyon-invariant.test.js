/**
 * KİRACI İZOLASYONU — YAPISAL INVARIANT.
 *
 * ⚠️⚠️ NEDEN VAR. `test/tenant-route-guard.test.js` ROTA tarafını kolluyor:
 *    `:tenantId` alan her rota sahiplik doğrulaması yapmalı. Ama bir sızıntı
 *    rotadan geçmeden de olur: kiracı-kapsamlı bir modele HİÇ filtre koymayan
 *    bir `findMany` yazmak yeter. O sorgu bütün kiracıların satırlarını döndürür
 *    ve hiçbir rota koruması bunu görmez.
 *    Bu dosya o ikinci yüzeyi kolluyor.
 *
 * ⚠️⚠️ KAPSAM LİSTESİ ŞEMADAN TÜRETİLİYOR, ELLE YAZILMIYOR. Yeni bir model
 *    `tenantId` ya da `workspaceId` alanıyla eklendiği anda bu test onu
 *    KENDİLİĞİNDEN kapsıyor. Elle liste tutulsaydı, listeyi güncellemeyi
 *    unutmak tam da korumak istediğimiz hatanın kendisi olurdu.
 *    Kullanıcının koyduğu çıta buydu: "en iyi güvenlik, doğru davranışın
 *    geliştirici disiplinine bağlı olmadığı güvenliktir".
 *
 * ⚠️ İKİ MEŞRU KAPSAMSIZLIK BİÇİMİ VAR, İKİSİ DE ELENİYOR (yoksa test gürültüden
 *    okunmaz olur ve kapatılır):
 *      1. Kapsam çağrının İÇİNDE: `where: { tenantId }`
 *      2. Kapsam KAPSAYAN FONKSİYONDA kuruluyor: ölçüldü, gerçek desen şu ve
 *         doğru olan da bu:
 *             const where = isAdmin ? {} : { workspaceId: req.user.workspaceId };
 *             prisma.jobQueueTracker.findMany({ where, ... })
 *         Yalnız çağrının metnine bakan bir tarayıcı buna SAHTE ALARM veriyor.
 *
 * ⚠️⚠️ ESKİDEN ÜÇÜNCÜ BİR İSTİSNA VARDI VE KALDIRILDI (2026-08-28 mutasyon
 *    kampanyası). Şöyle diyordu: "benzersiz `id` ile yazım
 *    (`updateMany({ where: { id, status } })`) satırı zaten TEK SATIRA
 *    kilitliyor". Cümle BİRİNCİ düzey id için doğru, İKİNCİ düzey id için
 *    YANLIŞ: `targetId`, `installationId`, `documentId`, `revisionId` isteğin
 *    GÖVDESİNDEN geliyor ve o satır kiracıya değil BAŞKA bir modele ait. Tek
 *    satıra kilitlemek "doğru satır" demek değil, "tek satır" demek.
 *    ALTI MUTASYON BU İSTİSNADAN KAÇTI ve süit 3246/3246 yeşil kaldı:
 *      services/studio/deploymentService.js:179   getTarget
 *      services/connectors/deliveryService.js:146 previewDelivery
 *      services/connectors/deliveryService.js:431 checkTargetHealth
 *      services/connectors/installations.js:114   getInstallation
 *      services/studio/documentService.js:208     markDocumentAnalyzed (YAZMA)
 *      services/studio/revisionService.js:269     approveRevision son okuma
 *    Beşinin davranış nöbetçisi `test/kiraci-ikinci-duzey-id.test.js`e yazıldı;
 *    altıncısı (revisionService:269) davranışla ayırt edilemiyor, tek nöbetçisi
 *    BURASI.
 *    ⚠️ TAM KALDIRMANIN BEDELİ ÖLÇÜLDÜ, TAHMİN EDİLMEDİ: istisnayı tümden
 *       kaldırmak ile yalnız `findFirst`/`updateMany` için kaldırmak AYNI
 *       sonucu veriyor (6 yeni bulgu, hepsi `updateMany`). Yani daha dar bir
 *       kural hiçbir şey kazandırmıyordu, tümü kaldırıldı; kazanç, gelecekte
 *       yazılacak bir `deleteMany({ where: { id } })`nin de yakalanması.
 *       O altı çağrı aşağıda GEREKÇESİYLE istisnaya yazıldı; hepsinin ortak
 *       özelliği id'nin İSTEMCİDEN değil sunucu tarafı bir aramadan gelmesi.
 *
 * ⚠️⚠️ İSTİSNA LİSTESİ DOSYA+MODEL+İŞLEM ANAHTARLI, SATIR NUMARALI DEĞİL,
 *    bilerek. Bu depoda nöbetçileri kaynak METNİNE bağlamak tekrar eden bir
 *    hata sınıfı: davranış hiç değişmediği hâlde testler kırmızıya dönüyor.
 *    Satır numarası her düzenlemede kayar; dosya+model+işlem kaymaz.
 *
 * 2026-08-21 taraması: 45 kapsamlı model, 244 dosya, kapsamsız çok-kayıtlı
 * çağrı 22 ve **22'si de tasarım gereği global** (admin panosu, cron süpürmesi,
 * retention, benzersizlik kontrolü). Gerçek sızıntı YOK. Bu test o durumu
 * kilitliyor: yarın kapsamsız yeni bir çağrı eklenirse süit kırmızıya döner.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TARANAN = ['controllers', 'services', 'routes', 'workers', 'middleware', 'jobs'];

/* Birden çok satıra dokunabilen işlemler. `findUnique`/`create` burada YOK:
   ilki benzersiz anahtar istiyor (IDOR riski rota tarafında, öteki nöbetçide),
   ikincisi zaten yeni satır yazıyor. */
const COK_KAYITLI = new Set([
  'findMany', 'findFirst', 'updateMany', 'deleteMany', 'count', 'aggregate', 'groupBy',
]);

/* ⚠️ HER İSTİSNA BİR GEREKÇE TAŞIMAK ZORUNDA. Gerekçesiz istisna, kapatılmış
   bir nöbetçidir. Buraya satır eklerken sorulacak tek soru şu: bu sorgu BÜTÜN
   kiracıların satırlarını döndürüyor; bunu KİM çağırıyor ve o yüzey kiracıya
   açık mı? Açıksa istisna değil, HATA. */
const ISTISNALAR = new Map(Object.entries({
  'services/agents/onay.js::ajanOnayi.updateMany': 'Süresi dolan BEKLEYEN talepleri kapatan nöbet süpürmesi (`suresiDolanlariKapat`): kapsam ölçütü `sonKullanma <= now`, sistem geneli ve zamana bağlı. ⚠️ AYNI DOSYADAKİ `onayla`/`reddet` KAPSAMLI (bu nöbetçinin bulgusu üzerine `kapsamZorunlu` eklendi); istisna yalnız süpürme için geçerli ve tarayıcı dosya+model+işlem anahtarlı olduğu için ikisini ayıramıyor. Kapsamsız karar yazımını `test/ajan-onayi.test.js` içindeki üç IDOR nöbetçisi kolluyor.',

  /* ——— Zamanlanmış iş nöbeti (Faz 3, 09-05) ——— */
  'services/scheduler/zamanlanmisIsler.js::ajanOnayi.findMany': 'Zamanlayıcı taraması: ölçüt ZAMAN (`planlananAn <= now`, `sonKullanma > now`) ve DURUM (ONAYLANDI, tüketilmemiş), sistem geneli. Kiracıyla filtrelemek üç şeyi bozardı: kiracı başına ayrı tur (N+1), `tenantId` null olan çalışma-alanı seviyesindeki onayların HİÇ koşmaması, ve nöbetin hangi kiracıyı taradığına dair yeni bir durum tutma ihtiyacı. ⚠️⚠️ SIZINTI YOK: her kuyruk işi kapsamını KENDİ SATIRINDAN alıyor (`onay.tenantId`, `onay.workspaceId`); nöbet iki satırın kapsamını asla karıştırmıyor ve okuduğu veriyi dışarı vermiyor, yalnız iş kuyruğa atıyor. Onayın geçerliliği ayrıca `ajaniKosur` içindeki kapıda (tek kullanım, süre, kapsam) yeniden denetleniyor.',

  /* ——— Ajan koşumunun harcama toplamı (Faz 1, 09-03) ——— */
  'services/agents/kosum.js::llmCall.findMany': 'Harcama toplamı, kapsamı `izlemId`: SUNUCU TARAFI üretilmiş 32 hex rastgele kimlik (`izlemKimligiUret`), istemciden HİÇ gelmiyor, yani başka bir koşumun satırlarını okumak tahmin edilemez. ⚠️⚠️ `tenantId` EKLEMEK YANLIŞ OLURDU, savunma derinliği değil: koşumun LLM satırları tenantId\'yi ALS bağlamından alıyor ve bir alt çağrı bağlamı zenginleştirirse (baglamEkle) o satır filtreden düşer, yani HARCAMA EKSİK TOPLANIR. Bu turda tam da eksik harcama ölçümü (düşünme jetonu) bir hata olarak bulundu; aynı sınıfı filtreyle geri getirmek olurdu.',

  /* ——— Retention süpürmeleri (2026-09-03'te GÖRÜNÜR oldu, bkz. tarayıcıdaki
     `prismaClient` notu). Dokuzu da YAŞ ya da TERMİNAL DURUM bazlı sistem
     geneli budama; kiracıyla filtrelemek üç şeyi birden bozardı: kiracı başına
     ayrı tur (N+1), kiracısı silinmiş yetim satırların HİÇ budanmaması, ve
     `workspaceId`/`tenantId` alanı null olan satırların sonsuza dek kalması.
     Hepsi `runRetention` içinde, hiçbiri istek yolunda değil. ——— */
  'services/maintenance/retention.js::serpRankCheck.deleteMany': 'Retention: `checkedAt` yaşına göre budama. SERP ölçümü tenant\'a bağlı ama budama ölçütü YAŞ; kiracı kapsamı budamayı tamamlamaz, yalnız yavaşlatır.',
  'services/maintenance/retention.js::technicalCrawl.deleteMany': 'Retention: `checkedAt` yaşına göre budama. Aynı gerekçe.',
  'services/maintenance/retention.js::llmCall.deleteMany': 'Retention: `createdAt` yaşına göre budama. ⚠️ Bu tabloda bağlamsız (workspaceId/tenantId null) satırlar MEŞRU (operatör betiği, açılış işi); kiracı kapsamı onları hiç budayamaz ve tablo sınırsız büyürdü.',
  'services/maintenance/retention.js::usageReservation.deleteMany': 'Retention: yalnız TERMİNAL durumlar (CONSUMED/RELEASED) + yaş. RESERVED satırlara dokunulmuyor (canlı/sweep\'e ait). Muhasebe süpürmesi sistem geneli.',
  'services/maintenance/retention.js::contentDraft.deleteMany': 'Retention: yalnız TERMİNAL durumlar (ARCHIVED/FAILED) + yaş. DRAFT/APPROVED korunuyor.',
  'services/maintenance/retention.js::jobQueueTracker.deleteMany': 'Retention: yalnız TERMİNAL durumlar (COMPLETED/FAILED/SKIPPED) + yaş. Uçuştaki iş kaydına dokunulmuyor.',
  'services/maintenance/retention.js::anomalyLog.deleteMany': 'Retention: yalnız `resolved: true` + yaş. Açık anomali korunuyor.',
  'services/maintenance/retention.js::workspaceInvite.deleteMany': 'Retention: SÜRESİ DOLMUŞ davetler (`expiresAt < now`). Süresi dolmuş davet tanımı gereği kimseye ait değil; kiracı kapsamı anlamsız.',
  'services/maintenance/retention.js::sharedReport.deleteMany': 'Retention: SÜRESİ DOLMUŞ paylaşım bağlantıları (`expiresAt < now`). Aynı gerekçe.',


  /* ——— Süreli IP (ağ) yasağı, 2026-09-09. Üçü de `services/auth/ipYasagi.js`
     içinde ve yalnız ADMIN'in hesap askıya alma akışından çağrılıyor
     (`routes/admin.js` dosya geneli `checkRole(['ADMIN'])`). ——— */
  'services/auth/ipYasagi.js::auditLog.findMany': 'İki çağrı: (1) askıya alınan hesabın son IP\'leri, kapsamı zaten `userId` (kullanıcı, kiracı değil) ve yalnız `ip` alanını seçiyor; (2) ORTAK IP KONTROLÜ, kapsamı `ip` ve yalnız `userId` alanını seçiyor. ⚠️⚠️ (2) KİRACIYLA FİLTRELENEMEZ, ÇÜNKÜ SORUNUN KENDİSİ KİRACILAR ARASI: "bu IP\'yi BAŞKA bir müşteri de kullanıyor mu". Kiracıya kapatılsaydı kontrol daima "paylaşımlı değil" derdi ve tek bir ofis ya da CGNAT IP\'si yüzünden başka çalışma alanlarındaki ödeme yapan müşteriler günlerce dışarıda kalırdı; yani kapsam eklemek bu satırda güvenliği ARTIRMAZ, koruma mekanizmasını KÖRELTİR. ⚠️ SIZINTI YOK: dönen tek şey kullanıcı kimlikleri ve IP dizeleri, hiçbiri istemciye verilmiyor; sonuç bir boolean\'a indirgeniyor.',
  'services/auth/ipYasagi.js::user.count': 'Ortak IP kontrolünün ikinci adımı: yukarıda bulunan kimliklerden kaçı YASAKSIZ. SAYI dönüyor, satır değil ve kimlikler bir önceki sorgudan geliyor. Aynı gerekçe: soru kiracılar arası, kapsam eklemek "korunacak meşru kullanıcı var mı" sorusunu cevaplanamaz kılardı.',

  // ——— Kapasite modeli (routes/admin.js dosya geneli ADMIN korumalı) ———
  'services/observability/kapasite.js::jobQueueTracker.findMany': 'Kapasite modeli: tarama SÜRELERİ sistem geneli ölçülüyor; kiracıyla filtrelemek "kaç müşteri taşır" sorusunu cevaplanamaz kılardı.',
  'services/observability/kapasite.js::tenant.count': 'Kapasite senaryosu: aktif tenant SAYISI, tanımı gereği sistem geneli.',

  // ——— SLO ölçümü (routes/admin.js dosya geneli ADMIN korumalı) ———
  'services/observability/slo.js::jobQueueTracker.findMany': 'SLO ölçümü: iş başarı oranı ve gecikme yüzdelikleri SİSTEM GENELİ hesaplanıyor; kiracıyla filtrelemek SLO kavramını anlamsız kılardı.',
  'services/observability/slo.js::contentDeployment.findMany': 'SLO ölçümü: dağıtım doğrulama gecikmesi sistem geneli p95.',

  // ——— Operatör teşhisi (routes/admin.js dosya geneli ADMIN korumalı) ———
  'services/observability/teshis.js::jobQueueTracker.findMany': 'Operatör teşhisi: sistem geneli başarısız işler. Rota ADMIN korumalı, yazma yok.',
  'services/observability/teshis.js::usageReservation.findMany': 'Operatör teşhisi: sızmış/borçlu rezervasyonlar, sistem geneli.',
  'services/observability/teshis.js::citationMetric.findMany': 'Operatör teşhisi: son ölçümlerde motor arızası dağılımı, sistem geneli.',
  'services/observability/teshis.js::contentDeployment.findMany': 'Operatör teşhisi: ara durumda takılı dağıtımlar, sistem geneli.',
  /* ⚠️ Aşağıdaki üç `count` 2026-08-22'de eklendi. Özet sayaçları eskiden
     KIRPILMIŞ listenin uzunluğuydu (`take: 20`), yani 500 başarısız iş varken
     panel 20 diyordu. Sayaçlar listelerin aynı `where`ini kullanıyor; kardeş
     `findMany` istisnalarıyla aynı gerekçe, aynı ADMIN korumalı rota. */
  'services/observability/teshis.js::jobQueueTracker.count': 'Operatör teşhisi: sistem geneli başarısız iş SAYISI (listesi kırpılıyor, sayı kırpılmamalı).',
  'services/observability/teshis.js::usageReservation.count': 'Operatör teşhisi: sızmış/borçlu rezervasyon sayısı, sistem geneli.',
  'services/observability/teshis.js::contentDeployment.count': 'Operatör teşhisi: takılı dağıtım sayısı, sistem geneli.',

  // ——— Admin panosu (routes/admin.js -> checkRole(['ADMIN']) dosya geneli) ———
  'controllers/adminController.js::jobQueueTracker.count': 'Admin panosu: hatalı iş sayacı.',
  'controllers/adminController.js::jobQueueTracker.findMany': 'Admin panosu: hatalı iş listesi.',
  'controllers/adminController.js::payment.count': 'Admin panosu: sorunlu ödeme sayacı.',
  'controllers/adminController.js::payment.findMany': 'Admin panosu: sorunlu ödeme listesi.',
  'controllers/adminController.js::usageReservation.count': 'Admin panosu: sızmış rezervasyon sayacı (dataHealth).',
  'controllers/adminController.js::workspaceInvite.count': 'Admin panosu: süresi dolmuş davet sayacı (retention birikimi).',
  'controllers/adminController.js::sharedReport.count': 'Admin panosu: süresi dolmuş paylaşılan rapor sayacı.',
  'controllers/adminController.js::boostRun.findMany': 'Admin panosu: teknik etkisi analizi, portföy geneli korelasyon.',

  // ——— ÖNCE ARA, SONRA SAHİPLİK DOĞRULA (doğru desen) ———
  'middleware/auth.js::tenant.findFirst': 'requireTenantAccess: URL slug taşıyabiliyor, hangi tenant olduğunu bilmeden workspace ile filtrelenemez. HEMEN ARDINDAN sahiplik kontrolü var (ADMIN değilse workspaceId eşleşmeli, yoksa 403). test/tenant-route-guard.test.js bu kontrolü ayrıca kolluyor.',

  // ——— Süpürmeler / retention (tanımı gereği tüm kiracılar) ———
  'services/auth/junkCleanup.js::user.findMany': 'Junk hesap temizliği: doğrulanmamış + eski hesaplar, sistem geneli.',
  'services/maintenance/promptBackfill.js::tenant.findMany': 'Backfill nöbeti: aktif tüm kiracıları gezer.',
  'services/scheduler/dailyScanHeartbeat.js::tenant.findMany': 'Günlük nöbet: aktif tüm kiracıları gezer.',
  'services/wordpress/connector.js::wpConnectorNonce.deleteMany': 'Retention: süresi dolmuş nonce temizliği.',
  'services/maintenance/takiliIsler.js::jobQueueTracker.findMany': 'Redis kaybı kurtarması: takılı kalmış işler, sistem geneli (operatör betiği).',
  'services/observability/anomalyMonitor.js::usageReservation.findMany': 'Anomali izleme: sistem geneli pencere taraması.',
  'services/observability/anomalyMonitor.js::payment.findMany': 'Anomali izleme: ödeme başarısızlık oranı sistem geneli pencerede hesaplanıyor; kiracıyla filtrelemek oranı anlamsız kılardı.',

  // ——— Global benzersizlik / rol sayımı ———
  'controllers/authController.js::user.count': 'Son ADMIN silinmesin kontrolü: rol sayımı tanımı gereği sistem geneli.',
  // ——— Admin panosu (routes/admin.js dosyanın tamamına checkRole(['ADMIN']) uyguluyor) ———
  'controllers/adminController.js::user.count': 'Admin panosu: sistemdeki ADMIN sayısı. Rota ADMIN korumalı.',
  'services/audit/auditLog.js::auditLog.findMany': 'listAuditLogs yalnız GET /api/admin/audit-logs tarafından çağrılıyor; rota ADMIN korumalı.',

  // ——— Admin genel bakış (routes/dashboard.js: overview -> checkRole(['ADMIN'])) ———
  'controllers/dashboardController.js::tenant.count': 'Admin genel bakış: sistem geneli tenant sayacı.',
  'controllers/dashboardController.js::assetCache.count': 'Admin genel bakış: sistem geneli önbellek sayacı.',
  'controllers/dashboardController.js::jobQueueTracker.groupBy': 'Admin genel bakış: durum dağılımı.',
  'controllers/dashboardController.js::citationMetric.findMany': 'Admin genel bakış: en yeni 100 ölçüm, tüm kiracılar.',

  // ——— Benzersizlik kontrolleri (kapsam kurulamaz, sorunun kendisi global) ———
  'controllers/authController.js::user.findFirst': 'Kullanıcı adı benzersizlik kontrolü; kapsamlansaydı iki workspace aynı adı alırdı.',
  'services/tenantSlug.js::tenant.findFirst': 'Slug benzersizlik kontrolü; slug URL genelinde tekil olmak zorunda.',

  // ——— Kimlik doğrulama sayaçları (e-posta/IP ekseninde, kiracı ekseninde değil) ———
  'services/audit/auditLog.js::auditLog.count': 'countRecentAuthFailures: hesap kilidi e-posta ve IP ekseninde sayar; kiracıyla filtrelemek kilidi işlevsiz bırakırdı.',

  // ——— Retention / temizlik süpürmeleri (tanımı gereği tüm kiracılar) ———
  'services/audit/auditLog.js::auditLog.deleteMany': 'Retention: yaşa göre silme.',
  'services/attribution/aiTraffic.js::aiReferralHit.deleteMany': 'Retention: yaşa göre silme.',
  'services/attribution/aiTraffic.js::aiCrawlHit.deleteMany': 'Retention: yaşa göre silme.',
  'services/attribution/aiTraffic.js::aiConversion.deleteMany': 'Retention: yaşa göre silme.',

  // ——— Zamanlayıcı süpürmeleri (nöbet tüm kiracıları gezmek için var) ———
  'services/scheduler/agentHeartbeat.js::tenant.findMany': 'Haftalık nöbet: aktif tüm kiracıları gezer.',
  'services/scheduler/studioNobet.js::contentDeployment.count': 'Stüdyo nöbeti: sistem geneli ilerleme sayacı.',
  'services/studio/impactService.js::contentDeployment.findMany': 'Etki ölçümü nöbeti: olgunlaşmış tüm yayınları gezer.',
  'services/billing/faturaTakibi.js::invoice.findMany': 'Fatura nöbeti: bekleyen tüm faturaları gezer.',
  'services/email/hosgeldin.js::user.updateMany': 'Hoş geldin kilidi: tek satır, `id` birincil anahtarla sahipleniliyor; kiracıdan bağımsız.',
  'services/email/hosgeldin.js::user.findMany': 'Hoş geldin nöbeti ve operatör toplu betiği: e-posta almamış tüm hesapları gezer (platform geneli).',
  'services/email/hosgeldin.js::user.count': 'Toplu hoş geldin betiğinin kuru koşusu: platform geneli bekleyen hesap sayacı.',
  'services/payments/abonelikYukseltme.js::billingSubscription.findMany': 'Abonelik nöbeti: aktif iyzico aboneliklerini gezer.',

  /* ─── SUNUCU TARAFI ATOMİK GUARD'LAR (`where: { id, <beklenen eski durum> }`) ───
     ⚠️⚠️ BU ALTI GİRİŞ 2026-08-28'de, üçüncü istisna kaldırılınca ortaya çıktı;
        altısı da tek tek okundu, gerçek bir sızıntı ÇIKMADI. Ortak özellikleri
        ve istisnanın tek gerekçesi şu: yazılan satırın `id`si İSTEMCİDEN
        GELMİYOR, sunucu tarafı bir aramadan geliyor (jeton hash'i, oturum
        kullanıcısı, rezervasyon defteri, kuyruk kaydı). Kiracı-kapsamlı
        modellerde `id` tek başına sahiplik kapısı değildir; buradaki kapı
        `id`nin nereden geldiği.
     ⚠️ Bu listeye yeni satır eklerken sorulacak soru: id isteğin gövdesinden ya
        da yolundan geliyor mu? Geliyorsa istisna DEĞİL, `tenantId`/`workspaceId`
        eksik demektir (bkz. test/kiraci-ikinci-duzey-id.test.js). */
  'services/auth/ikiAsamali.js::user.updateMany': 'Yedek kod tüketimi: `where: { id: user.id, totpBackupCodes: { equals: eski } }`. `user` oturumu açan kişinin kendi kaydı (parola doğrulamasından geçmiş), id istemciden gelmiyor. Koşul yarışı kapatmak için; workspace filtresi eklemek kilidi işlevsiz bırakırdı.',
  'services/auth/workspaceInvites.js::workspaceInvite.updateMany': 'claimInvite: id `findValidInvite(rawToken)` sonucundan geliyor, yani jeton HASH eşleşmesinden. Davet henüz bir workspace üyeliğine dönüşmediği için sahiplik ekseni jetonun kendisi; `acceptedAt: null` koşulu tek-kullanımı garanti ediyor.',
  'services/billing/usageService.js::usageReservation.updateMany': 'Rezervasyon defteri: `reservationId` sunucunun kendi açtığı rezervasyondan geliyor (istemci görmüyor). İki çağrı da beklenen ESKİ durumu koşula koyuyor (`status: RESERVED`), yani yarış kapalı. Tüketim borcu damgası da aynı satıra yazıyor.',
  'services/maintenance/takiliIsler.js::jobQueueTracker.updateMany': 'Operatör süpürmesi: id hemen üstteki sistem geneli `findMany` sonucundan geliyor (kiracı ekseni yok, betik zaten tüm kiracıları geziyor). `status` koşulu bitmiş bir işi FAILED yazmayı engelliyor.',
  'services/payments/paymentService.js::payment.updateMany': 'Ödeme durum makinesi: `payment.id` callback jetonu/conversationId ile yapılan sunucu tarafı aramadan geliyor. Üç çağrının üçü de beklenen ESKİ durumu koşula koyuyor (PENDING, ya da ileri yönde PENDING|FAILED) ve PAID satırı geri çevrilemiyor.',
  'services/queue/jobTracker.js::jobQueueTracker.updateMany': 'İş başlama damgası: `trackerId` kuyruk kaydının kendi id`si (iş verisinden geliyor, istemciden değil). `startedAt: null` koşulu iki worker aynı anda denerse ikinci yazımı engelliyor.',
}));

/* ─── Şemadan kapsam haritası ─── */
function kapsamliModeller() {
  const sema = readFileSync(path.join(KOK, 'prisma/schema.prisma'), 'utf8');
  const set = new Set();
  for (const [, ad, govde] of sema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)) {
    const alanlar = new Set([...govde.matchAll(/^\s{2}(\w+)\s/gm)].map((m) => m[1]));
    if (alanlar.has('tenantId') || alanlar.has('workspaceId')) {
      /* Prisma istemcisi model adını camelCase yapıyor: CitationMetric -> citationMetric */
      set.add(ad[0].toLowerCase() + ad.slice(1));
    }
  }
  return set;
}

function jsDosyalari() {
  const cikti = [];
  const gez = (d) => {
    let girisler;
    try { girisler = readdirSync(d); } catch { return; }
    for (const g of girisler) {
      const p = path.join(d, g);
      if (statSync(p).isDirectory()) gez(p);
      else if (p.endsWith('.js')) cikti.push(p);
    }
  };
  for (const d of TARANAN) gez(path.join(KOK, d));
  return cikti;
}

/* ⚠️ Yorumlar ayıklanıyor ama SATIR SAYISI korunuyor (blok yorum boşlukla
   değiştiriliyor): yoksa raporlanan satır numarası kayar ve bulguyu bulmak
   zorlaşır. Bu depoda "nöbetçi kendi açıklamasına takıldı" hatası bir kez
   ölçüldü; yorum ayıklamayan tarama mutasyonda yeşil kalıyor. */
function yorumsuz(ham) {
  return ham
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/^[ \t]*\/\/.*$/gm, '');
}


/**
 * Çağrı metninden `where: { ... }` bölümünü dengeli süslü parantezle çıkarır.
 * @returns {string|null} `null` = `where` yok ya da DEĞİŞKEN (`{ where, ... }`)
 */
function whereBolumu(arg) {
  const m = /where:\s*\{/.exec(arg);
  if (!m) return null; // ya hiç where yok ya da `{ where }` kısaltması
  let i = m.index + m[0].length - 1;
  let derinlik = 0;
  for (; i < arg.length; i += 1) {
    if (arg[i] === '{') derinlik += 1;
    else if (arg[i] === '}') { derinlik -= 1; if (derinlik === 0) return arg.slice(m.index, i + 1); }
  }
  return arg.slice(m.index);
}

const FONKSIYON_BILDIRIMI = /^(?:export\s+)?(?:async\s+)?function\s+\w+|^(?:export\s+)?const\s+\w+\s*=\s*(?:async\s*)?\(/gm;
const KAPSAM_IZI = /\b(tenantId|workspaceId)\b/;

/**
 * TEK BİR KAYNAK METNİNİ tarar.
 *
 * ⚠️ Dosya döngüsünden AYRILDI (2026-08-28): karar mantığı ancak sentetik bir
 *    örnekle sınanabilirse "istisna geri kondu mu" sorusu test edilebiliyor.
 *    Dosya okumasına gömülü bir tarayıcı yalnız BUGÜNKÜ depoda doğru olduğunu
 *    gösterir, kuralın kendisini göstermez.
 */
function kapsamsizCagrilarKaynakta(ham, etiket, kapsamli = kapsamliModeller()) {
  const bulgular = [];
  {
    const kod = yorumsuz(ham);
    const dosya = etiket;
    const sinirlar = [...kod.matchAll(FONKSIYON_BILDIRIMI)].map((m) => m.index);
    const kapsayanGovde = (i) => {
      let bas = 0;
      for (const s of sinirlar) { if (s <= i) bas = s; else return kod.slice(bas, s); }
      return kod.slice(bas);
    };

    /* ⚠️⚠️ `prismaClient` 2026-09-03'TE EKLENDİ, KÖR NOKTAYDI. Desen
       `\b(?:prisma|db|tx)\.` idi ve `prismaClient.` ile yapılan HİÇBİR
       çağrıyı görmüyordu (`prisma`dan sonra nokta değil `Client` geliyor).
       Ölçüldü: 5 dosyada 19 çok-kayıtlı çağrı bu kör noktadaydı
       (retention 11 · boostVerifier 4 · holdout 2 · sectorBenchmark 1 ·
       trendEngine 1). O gün gerçek sızıntı YOKTU (18'i `where: { tenantId }`
       taşıyordu, 1'i tasarım gereği agrega) ama delik gerçekti: enjekte
       edilebilir istemci deseni bu depoda yaygın ve nöbetçi onu görmüyordu. */
    for (const m of kod.matchAll(/\b(?:prismaClient|prisma|db|tx)\.(\w+)\.(\w+)\s*\(/g)) {
      const [, model, op] = m;
      if (!kapsamli.has(model) || !COK_KAYITLI.has(op)) continue;

      /* Dengeli parantezle çağrının tam metni */
      let i = m.index + m[0].length - 1;
      let derinlik = 0;
      for (; i < kod.length; i += 1) {
        if (kod[i] === '(') derinlik += 1;
        else if (kod[i] === ')') { derinlik -= 1; if (derinlik === 0) break; }
      }
      const arg = kod.slice(m.index, i + 1);

      /* ⚠️⚠️ KAPSAM `where` İÇİNDE ARANIYOR, ÇAĞRININ TAMAMINDA DEĞİL (08-21).
         Önceki hâl çağrı metninin tamamına bakıyordu ve `select: { tenantId: true }`
         gibi bir PROJEKSİYONU kapsam FİLTRESİ sanıyordu. Ölçüldü: yeni yazılan
         `services/observability/teshis.js` dört tabloyu kapsamsız tarıyor ve
         nöbetçi onu SESSİZCE geçirdi. Projeksiyon "bu alanı bana getir" der,
         filtre "yalnız bu kiracının satırları" der; ikisini karıştıran bir
         nöbetçi tam da yakalaması gereken şeyi kaçırır. */
      const nerede = whereBolumu(arg);
      if (nerede && KAPSAM_IZI.test(nerede)) continue;        // 1) where içinde
      /* `where` bir DEĞİŞKENSE içeriğini göremiyoruz; kapsayan fonksiyonda
         kuruluyor mu diye bakıyoruz (gerçek desen: `const where = isAdmin ? {} : { workspaceId }`). */
      if (nerede === null && KAPSAM_IZI.test(kapsayanGovde(m.index))) continue; // 2)
      /* ⚠️⚠️ ÜÇÜNCÜ BİR İSTİSNA YOK. Buraya "ama `where: { id }` zaten tek
         satıra kilitliyor" diye bir `continue` eklemek CAZİP ve YANLIŞ; iki kez
         eklendi, ikisinde de delik açtı:
           · 2026-08-28 (birinci): desen `where:\s*\{\s*id[,:]` idi ve
             `where: { id: { in: [...] } }` biçimini de eşleştiriyordu, yani
             istemciden gelen bir id LİSTESİYLE toplu yazma/silme geçiyordu.
           · 2026-08-28 (ikinci, mutasyon kampanyası): daraltılmış hâli bile
             altı çapraz-kiracı mutasyonunu geçirdi (dosya başlığındaki liste).
         Tek satıra kilitlemek SAHİPLİK doğrulaması değildir: kiracı-kapsamlı
         bir modelde "hangi satır" sorusunun cevabı `tenantId`dir, `id` değil.
         Gerçekten kiracıdan bağımsız bir atomik yazımsa (sunucu tarafı
         üretilmiş id) ISTISNALAR listesine GEREKÇESİYLE yaz. */

      bulgular.push({
        anahtar: `${dosya}::${model}.${op}`,
        satir: kod.slice(0, m.index).split('\n').length,
        ozet: arg.replace(/\s+/g, ' ').slice(0, 120),
      });
    }
  }
  return bulgular;
}

function kapsamsizCagrilar() {
  const kapsamli = kapsamliModeller();
  const bulgular = [];
  for (const dosya of jsDosyalari()) {
    bulgular.push(...kapsamsizCagrilarKaynakta(
      readFileSync(dosya, 'utf8'), path.relative(KOK, dosya), kapsamli,
    ));
  }
  return bulgular;
}

test('şemadan türetilen kapsam listesi boş değil (tarayıcı sessizce ölmesin)', () => {
  const k = kapsamliModeller();
  /* ⚠️ Bu iddia olmadan, şema ayrıştırması bozulduğunda tarayıcı HİÇBİR model
     bulmaz, hiçbir bulgu üretmez ve test SESSİZCE yeşil kalır. En tehlikeli
     nöbetçi arızası budur: koruma gitmiş ama gösterge yeşil. */
  assert.ok(k.size >= 40, `şemadan yalnız ${k.size} kapsamlı model çıktı; ayrıştırma bozulmuş olabilir.`);
  assert.ok(k.has('citationMetric') && k.has('contentDocument') && k.has('auditLog'),
    'bilinen kapsamlı modeller listede yok; ayrıştırma bozuk.');
});

test('taranan dosya sayısı makul (dizin adları değişmiş olmasın)', () => {
  const d = jsDosyalari();
  assert.ok(d.length >= 150, `yalnız ${d.length} dosya tarandı; TARANAN dizin listesi eskimiş olabilir.`);
});

test('⚠️⚠️ kiracı-kapsamlı modelde KAPSAMSIZ çok-kayıtlı sorgu yok (istisnalar hariç)', () => {
  const kacak = kapsamsizCagrilar().filter((b) => !ISTISNALAR.has(b.anahtar));
  const rapor = kacak.map((b) => `\n  ${b.anahtar}  (satır ${b.satir})\n     ${b.ozet}`).join('');
  assert.equal(kacak.length, 0,
    `Kiracı-kapsamlı modelde kapsam filtresi olmayan ${kacak.length} sorgu var. `
    + 'Bu sorgular BÜTÜN kiracıların satırlarını döndürür. Ya `where`e tenantId/workspaceId ekle, '
    + 'ya da gerçekten global olması gerekiyorsa ISTISNALAR listesine GEREKÇESİYLE yaz.'
    + rapor);
});

test('⚠️⚠️ `select: { tenantId: true }` KAPSAM SAYILMIYOR (projeksiyon ≠ filtre)', () => {
  /* ⚠️⚠️ BU TESTİN GERÇEK BİR SEBEBİ VAR (08-21). Tarayıcı önce çağrı metninin
     TAMAMINA bakıyordu ve `select: { tenantId: true }` gibi bir PROJEKSİYONU
     kapsam FİLTRESİ sanıyordu. Ölçüldü: yeni yazılan
     `services/observability/teshis.js` dört tabloyu kapsamsız tarıyor ve nöbetçi
     onu SESSİZCE geçirdi; düzeltilince 21 gizli bulgu ortaya çıktı.
     Projeksiyon "bu alanı bana getir" der, filtre "yalnız bu kiracının satırları"
     der. İkisini karıştıran bir nöbetçi tam da yakalaması gereken şeyi kaçırır. */
  const yalnizSelect = `
    export function x() {
      return prisma.citationMetric.findMany({
        where: { scannedAt: { gte: d } },
        select: { id: true, tenantId: true, workspaceId: true },
      });
    }`;
  const gercekFiltre = `
    export function y() {
      return prisma.citationMetric.findMany({
        where: { tenantId, scannedAt: { gte: d } },
        select: { id: true },
      });
    }`;

  const dene = (kaynak) => {
    const kapsamli = kapsamliModeller();
    const kod = yorumsuz(kaynak);
    const m = /\bprisma\.(\w+)\.(\w+)\s*\(/.exec(kod);
    assert.ok(m && kapsamli.has(m[1]), 'örnek kapsamlı bir modele dokunmuyor');
    let i = m.index + m[0].length - 1;
    let d = 0;
    for (; i < kod.length; i += 1) {
      if (kod[i] === '(') d += 1;
      else if (kod[i] === ')') { d -= 1; if (d === 0) break; }
    }
    const arg = kod.slice(m.index, i + 1);
    const nerede = whereBolumu(arg);
    return Boolean(nerede && KAPSAM_IZI.test(nerede));
  };

  assert.equal(dene(yalnizSelect), false,
    'select içindeki tenantId kapsam filtresi sayıldı: nöbetçi gerçek sızıntıyı kaçırır');
  assert.equal(dene(gercekFiltre), true,
    'where içindeki gerçek tenantId filtresi görülmüyor: nöbetçi sahte alarm verir');
});

test('⚠️ istisna listesi eskimemiş (artık var olmayan istisna kalmasın)', () => {
  /* ⚠️⚠️ BU İDDİA OLMAZSA LİSTE ÇÜRÜR. Birisi sorguyu düzeltip kapsam ekler ama
     istisnayı silmez; liste zamanla "her şeye izin veren" bir dosyaya döner ve
     nöbetçi işlevini kaybeder. Ölü istisna = sessizce açılmış kapı. */
  const mevcut = new Set(kapsamsizCagrilar().map((b) => b.anahtar));
  const olu = [...ISTISNALAR.keys()].filter((k) => !mevcut.has(k));
  assert.deepEqual(olu, [],
    `ISTISNALAR listesinde artık karşılığı olmayan ${olu.length} giriş var; sil: ${olu.join(', ')}`);
});

test('⚠️ her istisna gerekçe taşıyor', () => {
  const gerekcesiz = [...ISTISNALAR.entries()]
    .filter(([, sebep]) => typeof sebep !== 'string' || sebep.trim().length < 20)
    .map(([k]) => k);
  assert.deepEqual(gerekcesiz, [],
    `Gerekçesiz istisna kapatılmış nöbetçidir: ${gerekcesiz.join(', ')}`);
});

test('⚠️⚠️ admin genel bakış rotası ADMIN korumalı (global sayaçlar oradan çıkıyor)', () => {
  /* `dashboardController.overview` sistem geneli sayaçlar döndürüyor ve bu
     ISTISNALAR'da öyle gerekçelendirildi. O gerekçe ancak rota ADMIN korumalı
     kaldığı sürece doğru; rol gevşetilirse istisna sessizce YALANA dönüşür. */
  const rota = yorumsuz(readFileSync(path.join(KOK, 'routes/dashboard.js'), 'utf8'));
  const satir = rota.split('\n').find((s) => /router\.get\(\s*['"]\/overview['"]/.test(s));
  assert.ok(satir, "routes/dashboard.js içinde '/overview' rotası bulunamadı.");
  assert.match(satir, /checkRole\(\s*\[\s*['"]ADMIN['"]\s*\]\s*\)/,
    "'/overview' artık yalnız ADMIN'e açık değil; sistem geneli sayaçlar kiracıya sızar. "
    + 'Ya rolü geri sık, ya sorguları kapsamla.');
});

test('⚠️⚠️ admin rota dosyası bütününe ADMIN rolü uyguluyor', () => {
  /* ISTISNALAR'daki iki giriş (adminController user.count, listAuditLogs)
     "rota ADMIN korumalı" gerekçesine dayanıyor. Dayanak burada sınanıyor. */
  const rota = yorumsuz(readFileSync(path.join(KOK, 'routes/admin.js'), 'utf8'));
  assert.match(rota, /router\.use\(\s*checkRole\(\s*\[\s*['"]ADMIN['"]\s*\]\s*\)\s*\)/,
    "routes/admin.js dosya geneline checkRole(['ADMIN']) uygulamıyor; "
    + 'ISTISNALAR listesindeki admin gerekçeleri geçersizleşti.');
});

test('⚠️⚠️ `where: { id }` TEK BAŞINA kapsam SAYILMIYOR (ikinci düzey id tuzağı)', () => {
  /* ⚠️⚠️ BU TEST KALDIRILAN 3. İSTİSNANIN GERİ GELMESİNİ KOLLUYOR. Sentetik
     örnekler gerçek mutasyonların birebir kopyası (2026-08-28 kampanyası):
     `targetId` ve `documentId` isteğin GÖVDESİNDEN geliyor, o satır kiracıya
     değil BAŞKA bir modele ait. Birisi "ama id zaten tek satıra kilitliyor"
     diyip `continue` eklerse burası kırmızıya döner.
     ⚠️ Depoyu taramak YETMEZ: bugün kaçak yokken tarama yeşil kalır ve kural
        sessizce gevşetilebilir. Kuralın kendisi ancak sentetik örnekle ölçülür. */
  const kapsamli = kapsamliModeller();

  const okumaKacagi = `
    export async function getTarget(tenantId, targetId) {
      const target = await prisma.deploymentTarget.findFirst({ where: { id: targetId } });
      if (!target) throw new AppError('Dağıtım hedefi bulunamadı.', 404);
      return target;
    }`;
  const yazmaKacagi = `
    export async function markDocumentAnalyzed(tenantId, documentId, data) {
      const { count } = await prisma.contentDocument.updateMany({ where: { id: documentId }, data });
      if (count !== 1) throw new AppError('Doküman bulunamadı.', 404);
    }`;
  const listeKacagi = `
    export async function topluSil(tenantId, idler) {
      return prisma.contentDocument.deleteMany({ where: { id: { in: idler } } });
    }`;
  /* Aynı çağrıların DOĞRU hâli: kaçak sayılmamalı, yoksa nöbetçi sahte alarm
     üretir ve ilk gürültüde kapatılır. */
  const dogruOkuma = `
    export async function getTarget(tenantId, targetId) {
      return prisma.deploymentTarget.findFirst({ where: { id: targetId, tenantId } });
    }`;
  const dogruYazma = `
    export async function markDocumentAnalyzed(tenantId, documentId, data) {
      return prisma.contentDocument.updateMany({ where: { id: documentId, tenantId }, data });
    }`;

  const say = (kaynak) => kapsamsizCagrilarKaynakta(kaynak, 'ornek.js', kapsamli).length;

  assert.equal(say(okumaKacagi), 1,
    '`findFirst({ where: { id: targetId } })` kaçak sayılmadı: A kiracısı B`nin dağıtım hedefini okur');
  assert.equal(say(yazmaKacagi), 1,
    '`updateMany({ where: { id: documentId } })` kaçak sayılmadı: A kiracısı B`nin dokümanına YAZAR');
  assert.equal(say(listeKacagi), 1,
    '`deleteMany({ where: { id: { in: [...] } } })` kaçak sayılmadı: id LİSTESİ tek satıra kilitlemez');
  assert.equal(say(dogruOkuma), 0, 'kapsamlı okuma kaçak sayıldı (sahte alarm)');
  assert.equal(say(dogruYazma), 0, 'kapsamlı yazma kaçak sayıldı (sahte alarm)');
});
