/**
 * NÖBETÇİ: YAZILAN HER ALTSİSTEMİN BİR ÇAĞIRANI OLMAK ZORUNDA.
 *
 * ⚠️⚠️ BU DOSYA GERÇEK BİR HATADAN DOĞDU. İlk turda beş altsistem yazıldı,
 *    test edildi, yeşil geçti ve HİÇBİRİ ÜRÜNE BAĞLANMADI:
 *      · AI üretim kuyruğu (HTTP ucu senkron çağırıyordu)
 *      · C++ site graph motoru (hiçbir uçtan tetiklenmiyordu)
 *      · etki ölçümü nöbeti (cron yoktu)
 *      · nonce temizliği (cron yoktu)
 *      · connector tabanlı doküman keşfi (uç yoktu)
 *    Belirtisi YOK: birim testleri geçiyor, lint temiz, kod "çalışıyor".
 *    Yalnızca kimse çağırmıyor. Bu, ölü kodun en pahalı türü çünkü BAKIMI
 *    yapılıyor, GÜVENİ veriyor, ama DEĞERİ sıfır.
 *
 * ⚠️ TEST METİN ÜZERİNDEN ÇALIŞIYOR (davranışsal değil), çünkü sorulan soru
 *    "bu fonksiyon doğru mu" değil "bu fonksiyonu birisi çağırıyor mu".
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Taranacak "çağıran olabilecek" katmanlar. */
const CAGIRAN_DIZINLER = ['controllers', 'routes', 'services', 'workers', 'panel'];

function* jsDosyalari(dir) {
  let girisler;
  try { girisler = readdirSync(dir); } catch { return; }
  for (const ad of girisler) {
    const p = path.join(dir, ad);
    if (statSync(p).isDirectory()) yield* jsDosyalari(p);
    else if (p.endsWith('.js') || p.endsWith('.mjs')) yield p;
  }
}

/**
 * Bir sembol, TANIMLANDIĞI dosya dışında KULLANILIYOR mu?
 *
 * ⚠️⚠️ "ÇAĞRI" DEĞİL "KULLANIM" ARANIYOR ve bu bilinçli. Bu depo bağımlılık
 *    enjeksiyonunu yoğun kullanıyor: işlemciler `{ processor: processStudioWrite }`
 *    diye REFERANS olarak veriliyor, nöbetler `withLock(key, opts, runStudioHeartbeat)`
 *    diye geçiliyor, test seam"leri `{ findFn = findDeploymentsReadyForImpact }`
 *    varsayılan parametre oluyor. Üçü de gerçek bağlantı ama hiçbiri
 *    `sembol(` biçiminde görünmüyor. Yalnız çağrı arayan bir nöbetçi bu dördünü
 *    "ölü kod" diye işaretler, ekip de nöbetçiyi gürültü sanıp kapatır.
 *
 * ⚠️ Yorumlar ve import satırları ELENİYOR: ikisi de "kullanım" değil. Asıl
 *    yakalamak istediğimiz hâl, sembolün tanım dosyası dışında HİÇBİR YERDE
 *    geçmemesi.
 */
function cagiranVarMi(sembol, tanimDosyasi) {
  const desen = new RegExp(`\\b${sembol}\\b`);
  for (const dizin of CAGIRAN_DIZINLER) {
    for (const dosya of jsDosyalari(path.join(ROOT, dizin))) {
      const goreli = path.relative(ROOT, dosya);
      if (goreli === tanimDosyasi) continue;
      const kaynak = readFileSync(dosya, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/(^|\s)\/\/[^\n]*/g, '');
      // `import { x }` satırı çağrı DEĞİL; import'ları eleyip bakıyoruz.
      const kodsuzImport = kaynak.replace(/import\s*\{[^}]*\}\s*from\s*['"][^'"]+['"];?/g, '');
      if (desen.test(kodsuzImport)) return goreli;
    }
  }
  return null;
}

/**
 * Her satır: [sembol, tanımlandığı dosya, ne işe yaradığı]
 *
 * ⚠️ Buraya bir satır eklemek "bu altsistem ürüne bağlı olmak zorunda" demek.
 *    Bilerek bağlanmamış bir şey varsa buraya YAZILMAZ, ama o zaman da
 *    mimari dokümanının "YAPILMAYANLAR" başlığında görünmesi gerekir.
 */
/**
 * BILEREK BAGLANMAMIS semboller ve GEREKCELERI.
 *
 * ⚠️⚠️ BU LISTE NEDEN VAR: "yazilmis ama hicbir yerden cagrilmamis alt sistem"
 *    bu depoda YEDI kez tekrarlanan bir hata sinifi. Ama her baglanmamis sembol
 *    hata degil; bazilari BILEREK bekliyor. Farki gorunur kilmadan ikisini
 *    ayirt etmek imkansiz: gorunmeyen olu kod ile bilincli bir karar ayni sey
 *    gibi duruyor.
 *    Buraya bir satir eklemek "bunun baglanmamis olmasi BIR KARARDIR" demek.
 *    Gerekce yazilmadan satir eklenmemeli.
 *
 * ⚠️ Test bu sembollerin HALA baglanmamis oldugunu da dogruluyor: biri
 *    baglandiginda liste eskimis olur ve buradan cikarilmasi gerekir.
 */
const BILEREK_BAGLANMAMIS = [
  ['verifySignedEnvelope', 'services/connectors/manifest.js',
    'GELEN yon imza dogrulamasi. Bugunku mimaride Okami WordPress e BASIYOR, '
    + 'WordPress Okami ye imzali istek GONDERMIYOR; gelen dogrulama PHP tarafinda '
    + '(okami_verify_signature). Node ikizi, gelen yon acildiginda kullanilacak '
    + 've SOZLESMEYI iki dilde karsilastiran nobetcinin referansi.'],
  ['resolveInstallationBySecret', 'services/connectors/installations.js',
    'Ayni gerekce: sunulan sirdan kurulum cozmek GELEN yon islemidir. '
    + 'Bugun cagirani yok cunku gelen uc yok.'],
];

const BAGLI_OLMASI_GEREKENLER = [
  ['enqueueStudioWrite', 'services/queue/index.js', 'AI üretimi kuyruğa girmeli'],
  ['processStudioWrite', 'services/queue/processors/studioWriterProcessor.js', 'kuyruk işlemcisi worker"a kayıtlı olmalı'],
  ['generateDraftRevision', 'services/studio/writerService.js', 'üretim işlemciden çağrılmalı'],
  ['runSiteGraphAnalysis', 'services/sitegraph/siteGraphService.js', 'C++ motoru tetiklenmeli'],
  ['runSiteGraph', 'services/sitegraph/engineClient.js', 'motor köprüsü kullanılmalı'],
  ['measureDeploymentImpact', 'services/studio/impactService.js', 'etki ölçülmeli'],
  ['findDeploymentsReadyForImpact', 'services/studio/impactService.js', 'ölçüme hazır kayıtlar taranmalı'],
  ['captureBaseline', 'services/studio/impactService.js', 'teslimde baseline alınmalı'],
  ['purgeExpiredNonces', 'services/connectors/installations.js', 'nonce tablosu temizlenmeli'],
  ['runStudioHeartbeat', 'services/scheduler/studioNobet.js', 'studio nöbeti cron"a kayıtlı olmalı'],
  ['createInstallation', 'services/connectors/installations.js', 'kurulum açılabilmeli'],
  ['listInstallations', 'services/connectors/installations.js', 'kurulumlar listelenebilmeli'],
  ['revokeInstallation', 'services/connectors/installations.js', 'kurulum iptal edilebilmeli'],
  ['resolveInstallationSecret', 'services/connectors/installations.js', 'sır imza için çözülmeli'],
  ['deliverRevision', 'services/connectors/deliveryService.js', 'teslim ucu olmalı'],
  ['verifyDeploymentLive', 'services/connectors/deliveryService.js', 'canlı doğrulama ucu olmalı'],
  ['rollbackToLastKnownGood', 'services/connectors/deliveryService.js', 'geri alma ucu olmalı'],
  ['previewDelivery', 'services/connectors/deliveryService.js', 'önizleme ucu olmalı'],
  ['checkTargetHealth', 'services/connectors/deliveryService.js', 'sağlık ucu olmalı'],
  ['createTarget', 'services/connectors/deliveryService.js', 'hedef oluşturulabilmeli'],
  ['runDocumentAnalysis', 'services/studio/analysisService.js', 'sayfa analizi tetiklenmeli'],
  ['validateRevision', 'services/studio/validationRunner.js', 'doğrulama çalışmalı'],
  /* ⚠️ 08-17'de eklendi: ikisi de YAZILMIŞ, TESTLİ ve HİÇBİR YERDEN
     ÇAĞRILMIYORDU (bu depoda aynı sınıfın altıncı ve yedinci örneği).
     `ensureFreshValidation` olmadan teslim kapısı bayat PASSED damgasını
     okuyordu: taslak onaylandıktan SONRA marka profiline yasaklı bir iddia
     eklense bile teslim geçiyordu. `belongsToOrigin` olmadan herhangi bir
     hesap rakip bir siteyi doküman diye ekleyip analiz ettirebiliyordu. */
  ['ensureFreshValidation', 'services/studio/validationRunner.js', 'teslimden önce doğrulama tazelenmeli'],
  ['belongsToOrigin', 'services/studio/urlKey.js', 'doküman adresi tenant sınırında kalmalı'],
  ['approveRevision', 'services/studio/revisionService.js', 'onay ucu olmalı'],
  ['discoverDocuments', 'services/studio/documentService.js', 'doküman keşfi kullanılmalı'],
  ['upsertBrandProfile', 'services/brand/brandProfile.js', 'marka profili yazılabilmeli'],
  ['setLockedFields', 'services/brand/brandProfile.js', 'kilitler yazılabilmeli'],
  ['applyDeterministicFixes', 'services/brand/autoFix.js', 'otomatik düzeltme koşmalı'],
  ['sanitizeHtml', 'services/brand/htmlSanitizer.js', 'AI HTML"i temizlenmeli'],
  ['validateSchemaPayload', 'services/studio/schemaTypes.js', 'schema doğrulanmalı'],
  ['suggestSchemaType', 'services/studio/schemaTypes.js', 'schema önerisi kullanılmalı'],
  ['resolveEdgeContent', 'services/connectors/edgeConnector.js', 'edge içeriği servis edilmeli'],
  ['buildRevisionDiff', 'services/studio/revisionService.js', 'önce/sonra farkı gösterilmeli'],
];

for (const [sembol, dosya, gerekce] of BAGLI_OLMASI_GEREKENLER) {
  test(`BAĞLI: ${sembol} (${gerekce})`, () => {
    const cagiran = cagiranVarMi(sembol, dosya);
    assert.ok(
      cagiran,
      `${sembol} yazıldı ama HİÇBİR YERDEN çağrılmıyor (${dosya}). `
      + 'Ölü kod: testleri geçiyor, bakımı yapılıyor, değeri sıfır.'
    );
  });
}

test('AI üretimi HTTP ucundan SENKRON çağrılmıyor (kuyruğa gidiyor)', () => {
  /* ⚠️ Senkron çağrı üç şeyi bozuyordu: LLM zaman aşımında kullanıcı tekrar
     basıp İKİNCİ fatura yazdırıyordu, kuyruk tekilleştirmesi devre dışı
     kalıyordu ve iş panelin "son işlemler" listesinde hiç görünmüyordu. */
  const ctrl = readFileSync(path.join(ROOT, 'controllers', 'studioController.js'), 'utf8');
  assert.match(ctrl, /enqueueStudioWrite\(/, 'AI üretimi kuyruğa alınmıyor');
  assert.ok(
    !/await generateDraftRevision\(/.test(ctrl),
    'controller üretimi hâlâ senkron çağırıyor'
  );
});

test('kuyruk işlemcisi worker"a KAYITLI', () => {
  const worker = readFileSync(path.join(ROOT, 'services', 'queue', 'worker.js'), 'utf8');
  assert.match(worker, /processStudioWrite/, 'işlemci import edilmemiş');
  assert.match(worker, /QUEUE_NAMES\.STUDIO_WRITE/, 'kuyruk worker"a bağlanmamış');
});

test('studio nöbeti cron"a KAYITLI', () => {
  const heartbeat = readFileSync(path.join(ROOT, 'services', 'scheduler', 'agentHeartbeat.js'), 'utf8');
  assert.match(heartbeat, /runStudioHeartbeat/, 'nöbet import edilmemiş');
  assert.match(heartbeat, /cron\.schedule\(\s*STUDIO_CRON/, 'nöbet cron"a bağlanmamış');
  assert.match(heartbeat, /STUDIO_LOCK_KEY/, 'çoklu worker kilidi yok');
});

test('Studio uçlarının HEPSİ rotaya bağlı', () => {
  const ctrl = readFileSync(path.join(ROOT, 'controllers', 'studioController.js'), 'utf8');
  const rotalar = readFileSync(path.join(ROOT, 'routes', 'studio.js'), 'utf8');

  // Controller'ın dışa verdiği her handler bir rotada kullanılmalı.
  const handlers = [...ctrl.matchAll(/^export async function (\w+)\(/gm)].map((m) => m[1]);
  assert.ok(handlers.length >= 15, `beklenenden az handler: ${handlers.length}`);
  for (const handler of handlers) {
    assert.ok(
      rotalar.includes(handler),
      `${handler} controller"da var ama HİÇBİR ROTAYA bağlı değil (erişilemez uç)`
    );
  }
});

test("HER YONLENDIRICI server.js'te MONTE edilmis olmali", () => {
  /* ⚠️⚠️ NOBETCININ KENDI KOR NOKTASI (08-17'de kapatildi). `CAGIRAN_DIZINLER`
     kok seviyesindeki `server.js`'i icermiyor, dolayisiyla bu dosya bir
     router'in MONTE EDILIP edilmedigini asla goremiyordu. "Studio uclarinin
     hepsi rotaya bagli" testi de yalnizca handler adinin `routes/studio.js`
     METNINDE gectigine bakiyor: `app.use('/api/v1/studio', studioRouter)`
     satiri silinse butun Studio API'si olur ve nobetci YESIL kalirdi.
     Yazilip baglanmamis alt sistem sinifinin bir ust katmani bu. */
  const server = readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const rotaDosyalari = [];
  for (const dosya of jsDosyalari(path.join(ROOT, 'routes'))) {
    rotaDosyalari.push(path.basename(dosya, '.js'));
  }
  assert.ok(rotaDosyalari.length >= 5, `routes/ okunamadi (${rotaDosyalari.length} dosya)`);

  // server.js'te `import xRouter from './routes/x.js'` -> `app.use(..., xRouter)`
  const monteEdilmemis = [];
  for (const ad of rotaDosyalari) {
    const importDeseni = new RegExp(`import\\s+(\\w+)\\s+from\\s+'\\./routes/${ad}\\.js'`);
    const m = server.match(importDeseni);
    if (!m) { monteEdilmemis.push(`${ad} (server.js'e import edilmemis)`); continue; }
    const degisken = m[1];
    const useDeseni = new RegExp(`app\\.use\\([^)]*\\b${degisken}\\b`);
    if (!useDeseni.test(server)) monteEdilmemis.push(`${ad} (import edilmis ama app.use yok)`);
  }
  assert.deepEqual(
    monteEdilmemis,
    [],
    'su yonlendiriciler servis edilmiyor:\n  ' + monteEdilmemis.join('\n  '),
  );
});

/* ═══════════ 08-17 ALTYAPI DUZELTMELERI (karsit inceleme turu) ═══════════
   Hepsi "calisiyor gorunup calismayan" siniftan; statik olarak kilitleniyorlar
   cunku hicbiri birim testinde gorunmuyordu. */

const okuKok = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');

test('ETKI NOBETI: filtre sorguda, take"ten SONRA degil', () => {
  /* ⚠️ `take: 100` uygulanip SONRA `impactBaseline` filtresi JS'te kosuyordu.
     En eski 100 LIVE dagitimin baseline'i yoksa fonksiyon bos donuyor ve o
     satirlar hicbir zaman LIVE'dan cikmiyor: kuyrugun basinda KALICI tikanma,
     nobet her gun `examined: 0` yaziyor, 101. dagitimin etkisi HIC olculmuyordu.
     Sinir HER ZAMAN filtreden SONRA uygulanmali. */
  const src = okuKok('services/studio/impactService.js');
  /* ⚠️ YORUMLAR AYIKLANIYOR (2026-08-28). Duzeltmenin gerekcesi fonksiyonun
     ICINE yazildi ve o yorum "impactBaseline" kelimesini tasiyor; ham metinde
     arayan bir nobetci, filtre sorgudan TAMAMEN silinse bile yorumu gorup yesil
     kalirdi. Bu tuzaga bu depoda daha once iki kez dusuldu. */
  const kod = src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|\s)\/\/[^\n]*/g, ' ');
  const govde = kod.slice(kod.indexOf('export async function findDeploymentsReadyForImpact'));
  const sorgu = govde.slice(0, govde.indexOf('});'));
  assert.match(sorgu, /impactBaseline/, 'baseline filtresi SORGUDA degil');
  /* ⚠️ `Json?` kolonunda duz `null` filtresi gercek Prisma'da
     PrismaClientValidationError veriyor (uretilen sozlesme: `JsonNullableFilter`
     duz null KABUL ETMIYOR). Dogru yazim `{ not: Prisma.DbNull }`. */
  assert.match(sorgu, /Prisma\.DbNull/,
    'baseline filtresi duz `null` kullaniyor: uretimde sorgu hic kosmaz, nobet hicbir dagitimi olcemez');
  assert.doesNotMatch(sorgu, /impactBaseline:\s*null/,
    'duz `null` filtresi geri gelmis');
});

test('DAGITIM idempotency: UC DURUMDAKI kayit yeniden kullanilmiyor', () => {
  /* ⚠️ Idempotency kaydi DURUMUNA BAKILMADAN donuluyordu. FAILED/CANCELLED/
     ROLLED_BACK uc durum oldugu icin tek bir GECICI ariza (revision, hedef)
     ciftini KALICI kilitliyordu: kullanici "Yayinla"ya basiyor, hicbir sey
     olmuyor, hata da almiyor. */
  const src = okuKok('services/studio/deploymentService.js');
  const govde = src.slice(src.indexOf('const idempotencyKey = deploymentIdempotencyKey'));
  assert.match(govde.slice(0, 500), /CANLI_DURUMLAR|PENDING'.*DELIVERED/s, 'durum suzgeci yok');
  assert.ok(
    !/if \(existing\) return existing;/.test(govde.slice(0, 500)),
    'uc durumdaki kayit hala kosulsuz donuluyor',
  );
});

test('EDGE worker GERCEK robots etiketi basiyor', () => {
  /* ⚠️ `okami-robots` diye bir ad hicbir arama motoru tarafindan okunmuyor:
     kullanici "dizine alma" dedigi halde sayfa dizine acik kaliyordu. Uc
     connector iki davranis: WP eklentisi ve manuel export gercek `robots`
     basarken yalniz EDGE basmiyordu. */
  const src = okuKok('workers/geo-inject-worker.js');
  // ⚠️ Yorumlar eleniyor: duzeltmeyi ACIKLAYAN yorum eski adi ANMAK zorunda.
  //    Kod tarayan bir nobetci yorumu de tararsa kendi aciklamasini hata sanar.
  const kod = src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|\s)\/\/[^\n]*/g, ' ');
  assert.ok(!kod.includes('okami-robots'), 'sahte robots adi hala BASILIYOR (kodda)');
  assert.match(src, /meta name="robots"/, 'gercek robots etiketi yok');
  assert.match(src, /rewriter\.on\('meta\[name="robots"\]'/, 'mevcut robots etiketi guncellenmiyor (ikili etiket riski)');
});

test('EDGE sayfa onbellegi gecersiz kilinabiliyor', () => {
  /* ⚠️ `edge:page:*` hicbir yerde dusurulmuyordu; kardeslerinin hepsinin yolu
     var. Geri alma bir EMNIYET ozelligi ve 5-10 dakika gecikmeli calisiyordu. */
  const url = okuKok('services/studio/urlKey.js');
  assert.match(url, /export function edgePageCacheKey\(/, 'anahtar yardimcisi yok');
  const ctrl = okuKok('controllers/studioController.js');
  assert.match(ctrl, /cacheDel\(edgePageCacheKey\(/, 'onbellek hicbir yerde dusurulmuyor');
  assert.ok(
    (ctrl.match(/edgeOnbelleginiDusur\(/g) || []).length >= 4,
    'teslim, dogrulama ve geri alma yollarinin hepsinde dusurulmeli',
  );
  const edge = okuKok('controllers/edgeController.js');
  assert.match(edge, /edgePageCacheKey\(/, 'yazan taraf ayni yardimciyi kullanmiyor (bicim ayrisir)');
});

test('AI TASLAK ucunda plan kapisi var', () => {
  /* ⚠️ Kota kontrolu yalniz kuyruk iscisindeydi: FREE planda uc 202 diyor, is
     `{skipped}` olarak BASARIYLA bitiyor, panel 60 sn yoklayip "Uretim hala
     suruyor" yaziyordu. Asla gorunmeyecek. FREE kademesinin tamami icin AI
     Writer sessizce oluydu. */
  const rt = okuKok('routes/studio.js');
  const satir = rt.split('\n').find((l) => l.includes("ai-draft'"));
  assert.ok(satir, 'ai-draft rotasi bulunamadi');
  assert.match(satir, /requirePlanFeature\('contentDrafts'\)/, 'plan kapisi yok');
});

test('STUDIO okumalari JWT anahtarli kovada', () => {
  /* ⚠️ `apiReadLimiter` dakikada 60 ve anahtar IP (keyGenerator verilmemis).
     Studio ekranini acmak 6 okuma, bir dokuman 2, bir AI gorevi 1+20 yoklama:
     tek kullanici tek dakikada ~29 istek. Ayni ofis IP'sinden iki kisi (hedef
     segment AJANS) kovayi kesin dolduruyordu. Kova ayrica public bir ucla
     PAYLASILIYORDU. */
  const rt = okuKok('routes/studio.js');
  assert.match(rt, /dashboardLimiter as apiReadLimiter/, 'okuma kovasi hala IP anahtarli');
  const rl = okuKok('middleware/rateLimiters.js');
  const dash = rl.slice(rl.indexOf('export const dashboardLimiter'));
  assert.match(dash.slice(0, 400), /keyGenerator/, 'dashboardLimiter JWT anahtarli degil');
});

test('WP connector isteklerinde YANIT BOYUTU tavani var', () => {
  /* ⚠️ axios varsayilani `maxContentLength: -1`, yani SINIRSIZ. Tenant siteUrl'unu
     kendi sunucusuna ayarlayip bitmeyen govde akitirsa surec OOM olur. Bu,
     `ssrfGuard` icinde belgelenmis ve duzeltilmis hatanin AYNISI; `safeRequest`
     yeni bir fetch yolu actigi icin o duzeltmenin disinda kalmisti. */
  const src = okuKok('services/connectors/wordpressConnector.js');
  const govde = src.slice(src.indexOf('async function safeRequest'));
  assert.match(govde.slice(0, 2000), /maxContentLength/, 'yanit boyutu sinirsiz');
  assert.match(govde.slice(0, 2000), /maxRedirects: 0/, 'yonlendirme imzali basliklari yabanci host"a tasiyabilir');
});

test('WP eklentisi AYNI manifesti ikinci kez uygularsa geri donus noktasini korur', () => {
  /* ⚠️ Teslim yolunda dagitik kilit yok: iki eszamanli istek connector'in
     `apply` ucunu IKI KEZ cagirabiliyor ve her cagri `last_known_good`u
     guncelledigi icin ikinci cagrida o deger BIRINCI cagrinin yazdigi YENI hal
     oluyordu. Site ustundeki geri donus noktasi yok oluyor ve "geri al"
     kullaniciyi kotu icerige goturuyordu. */
  const php = okuKok('wp-plugin/geo-saas-injector/includes/okami-studio.php');
  const govde = php.slice(php.indexOf('function okami_apply_seo('));
  assert.match(govde.slice(0, 1800), /applied_hash/, 'uygulanan manifest ozeti saklanmiyor');
  assert.match(govde.slice(0, 1800), /if \(!\$ayni_manifest\)/, 'ayni manifest tekrarinda LKG korunmuyor');
});

test('URL anahtari UNICODE normalize ediliyor', () => {
  /* ⚠️ NFC/NFD ayrimi cozulmuyordu: macOS'tan yapistirilan "catı" ile
     sitemap'ten gelen "catı" FARKLI anahtar uretiyor ve ayni sayfa icin IKI
     ContentDocument aciliyordu. */
  const src = okuKok('services/studio/urlKey.js');
  assert.match(src, /normalize\('NFC'\)/, 'unicode normalizasyonu yok');
});

test('DOCKERFILE C++ katmani COPY . . USTUNDE', () => {
  /* ⚠️ Asagida oldugunda HERHANGI bir kaynak degisikligi katmani gecersiz
     kiliyor ve 3.048 satirlik cekirdek + 8 CTest paketi HER deploy'da bastan
     kosuyordu. Motorun girdisi yalnizca `site-graph-core/`. */
  const df = okuKok('Dockerfile');
  const cpp = df.indexOf('npm run sitegraph:configure');
  const kopya = df.indexOf('\nCOPY . .');
  assert.ok(cpp > -1 && kopya > -1, 'Dockerfile adimlari bulunamadi');
  assert.ok(cpp < kopya, 'C++ derlemesi COPY . . ALTINDA; her deploy bastan derliyor');
  assert.match(df, /COPY site-graph-core\//, 'motor kaynagi ayri kopyalanmiyor');
});

test("BILEREK BAGLANMAMIS liste GUNCEL (baglanan sembol listede kalmamali)", () => {
  /* ⚠️ Muafiyet listesi eskiyebilir: bir sembol sonradan baglanirsa burada
     kalmasi, gercek bir olu kodu gizleyebilecek bir istisna birakir. */
  const eskimis = [];
  for (const [sembol, dosya] of BILEREK_BAGLANMAMIS) {
    const kullanan = cagiranVarMi(sembol, dosya);
    if (kullanan) eskimis.push(`${sembol} artik ${kullanan} tarafindan kullaniliyor`);
  }
  assert.deepEqual(
    eskimis,
    [],
    'su semboller BAGLANDI ama hala "bilerek baglanmamis" listesinde:\n  ' + eskimis.join('\n  '),
  );
});
