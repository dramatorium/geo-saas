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
 * ⚠️ ÜÇ MEŞRU KAPSAMSIZLIK BİÇİMİ VAR, ÜÇÜ DE ELENİYOR (yoksa test gürültüden
 *    okunmaz olur ve kapatılır):
 *      1. Kapsam çağrının İÇİNDE: `where: { tenantId }`
 *      2. Kapsam KAPSAYAN FONKSİYONDA kuruluyor: ölçüldü, gerçek desen şu ve
 *         doğru olan da bu:
 *             const where = isAdmin ? {} : { workspaceId: req.user.workspaceId };
 *             prisma.jobQueueTracker.findMany({ where, ... })
 *         Yalnız çağrının metnine bakan bir tarayıcı buna SAHTE ALARM veriyor.
 *      3. Benzersiz `id` ile yazım: `updateMany({ where: { id, status } })`
 *         satırı zaten tek satıra kilitliyor.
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
  'services/payments/abonelikYukseltme.js::billingSubscription.findMany': 'Abonelik nöbeti: aktif iyzico aboneliklerini gezer.',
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

function kapsamsizCagrilar() {
  const kapsamli = kapsamliModeller();
  const bulgular = [];
  for (const dosya of jsDosyalari()) {
    const kod = yorumsuz(readFileSync(dosya, 'utf8'));
    const sinirlar = [...kod.matchAll(FONKSIYON_BILDIRIMI)].map((m) => m.index);
    const kapsayanGovde = (i) => {
      let bas = 0;
      for (const s of sinirlar) { if (s <= i) bas = s; else return kod.slice(bas, s); }
      return kod.slice(bas);
    };

    for (const m of kod.matchAll(/\b(?:prisma|db|tx)\.(\w+)\.(\w+)\s*\(/g)) {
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
      /* 3) TEK SATIRA kilitlenmiş yazım.
         ⚠️⚠️ ESKİ DESEN `where:\s*\{\s*id[,:]` İDİ VE ÇOK GENİŞTİ (2026-08-28
            denetim bulgusu): `where: { id: { in: [...] } }` biçimini de
            eşleştiriyordu, yani istemciden gelen bir id LİSTESİYLE yapılan
            toplu yazma/silme sessizce geçiyordu. İstisnanın gerekçesi
            "benzersiz `id` satırı zaten TEK SATIRA kilitliyor"; bir liste onu
            kilitlemiyor, tam tersine kiracı sınırını aşmanın yolu oluyor.
            MUTASYONLA ÖLÇÜLDÜ: `deleteMany({ where: { id: { in: idler } } })`
            eski desenden kaçıyordu.
         ⚠️ Yeni desen iki meşru biçimi kabul ediyor: kısayol yazım (`{ id, ... }`)
            ve doğrudan değere eşitleme (`{ id: degisken }`). `{ in: ... }`,
            `{ not: ... }` gibi FİLTRE NESNELERİ artık istisnaya girmiyor;
            `id: {` görüldüğü anda sorgu tek satıra kilitli sayılmıyor. */
      /* ⚠️ Lookahead'de `[{\s]` var, yalnız `{` DEĞİL: `\s*` geri izleyip sıfır
         genişliğe dönerse lookahead boşluğu görüp geçiyordu ve `id: { in: ... }`
         yine istisnaya giriyordu. Boşluğu da reddedince `\s*` tam tüketmek
         zorunda kalıyor. Bu satır mutasyonla doğrulandı. */
      if (/where:\s*\{\s*id\s*(?:,|:\s*(?![{\s]))/.test(arg)) continue;

      bulgular.push({
        anahtar: `${path.relative(KOK, dosya)}::${model}.${op}`,
        satir: kod.slice(0, m.index).split('\n').length,
        ozet: arg.replace(/\s+/g, ' ').slice(0, 120),
      });
    }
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
