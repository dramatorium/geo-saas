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
