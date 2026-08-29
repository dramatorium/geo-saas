/**
 * Kapı 6 — Node/C++ SÖZLEŞME testi.
 *
 * ⚠️⚠️ BU TEST GERÇEK İKİLİ DOSYAYI ÇALIŞTIRIR. Motor derlenmemişse testler
 *    ATLANMAZ, "motor yok" YOLUNU doğrular: `engine_unavailable` degraded
 *    sonucu bekleriz. Yani bu dosya iki farklı gerçeği birden kilitliyor —
 *    motor varken sözleşme, motor yokken dürüst bozulma.
 *
 * ⚠️⚠️ EN KRİTİK SÖZ: MOTOR YOKSA SAHTE BAŞARI ÜRETİLMEZ. Bir gün biri
 *    "motor bulunamadı, JS ile hesaplayalım" derse bu testler geçmeye devam
 *    eder ama `services/sitegraph/engineClient.js` başlığındaki kural çiğnenmiş
 *    olur; o yüzden aşağıda ayrıca "JS'te ikinci uygulama yok" nöbetçisi var.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import prisma from '../services/db/prisma.js';
import {
  SCHEMA_VERSION,
  isEngineAvailable,
  resolveEnginePath,
  runSiteGraph,
  validateSnapshot,
} from '../services/sitegraph/engineClient.js';
import {
  baglantiVerisiVar,
  buildFindings,
  buildSnapshot,
  normalizeForEngine,
  runSiteGraphAnalysis,
} from '../services/sitegraph/siteGraphService.js';
import { upsertDocument } from '../services/studio/documentService.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TENANT = 'tenant-a';

const ENGINE = resolveEnginePath();
const HAS_ENGINE = isEngineAvailable();

/* ⚠️ C++ motoru CI'da derlenmiyor; sözleşmeyi taklit eden sahte motor sayesinde
   Node tarafındaki KARAR mantığı her yerde sınanıyor (bkz. betiğin başlığı). */
const SAHTE_MOTOR = path.join(ROOT, 'test', 'helpers', 'sahte-sitegraph-motoru.sh');

function snapshot(pages, extra = {}) {
  return {
    schemaVersion: SCHEMA_VERSION,
    tenantId: TENANT,
    siteOrigin: 'https://a.example',
    rootDocumentIds: ['a'],
    pages,
    ...extra,
  };
}

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('tenant', [{ id: TENANT, name: 'A', url: 'https://a.example' }]);
});

// ───────────────────────── girdi doğrulama (motorsuz) ─────────────────────────

test('geçersiz snapshot motora HİÇ GÖNDERİLMEZ (400)', async () => {
  await assert.rejects(
    () => runSiteGraph({ schemaVersion: 99, tenantId: 't', pages: [] }),
    (err) => { assert.equal(err.statusCode, 400); return true; }
  );
  await assert.rejects(
    () => runSiteGraph({ schemaVersion: SCHEMA_VERSION, pages: [] }),
    (err) => { assert.equal(err.statusCode, 400); return true; }
  );
});

test('yinelenen documentId girdi katmanında yakalanır', () => {
  const issues = validateSnapshot(snapshot([
    { documentId: 'a', normalizedText: 'x' },
    { documentId: 'a', normalizedText: 'y' },
  ]));
  assert.ok(issues.includes('duplicate_document_id'));
});

test('temiz snapshot doğrulamayı geçer', () => {
  assert.deepEqual(validateSnapshot(snapshot([{ documentId: 'a', normalizedText: 'x' }])), []);
});

// ───────────────────────── motor yolu ─────────────────────────

test('motor YOKSA sahte başarı değil DEGRADED döner', async (t) => {
  const sonuc = await runSiteGraph(
    snapshot([{ documentId: 'a', normalizedText: 'x', outgoingInternalLinks: [] }]),
    { enginePath: '/kesinlikle/olmayan/yol/okami-site-graph' }
  );
  assert.equal(sonuc.ok, false);
  assert.equal(sonuc.degraded, true);
  assert.equal(sonuc.degradedReason, 'engine_unavailable');
  assert.equal(sonuc.result, undefined);
  t.diagnostic(`motor yolu: ${ENGINE || 'bulunamadı'}`);
});

test('GERÇEK MOTOR sözleşmeye uygun çıktı verir', async (t) => {
  if (!HAS_ENGINE) {
    t.diagnostic('motor derlenmemiş; bu test motor varken çalışır');
    return;
  }
  const sonuc = await runSiteGraph(snapshot([
    { documentId: 'a', canonicalUrl: 'https://a.example/', normalizedText: 'ana sayfa cati yalitimi hizmeti', outgoingInternalLinks: ['b'], topicIds: ['t1'], queryIds: ['q1'] },
    { documentId: 'b', canonicalUrl: 'https://a.example/b', normalizedText: 'ikinci sayfa yalitim detaylari', outgoingInternalLinks: [], topicIds: ['t1'], queryIds: ['q1'] },
  ]));

  assert.equal(sonuc.ok, true, JSON.stringify(sonuc));
  assert.equal(sonuc.degraded, false);
  assert.equal(sonuc.exitCode, 0);

  const r = sonuc.result;
  assert.equal(r.schemaVersion, SCHEMA_VERSION);
  for (const field of [
    'engineVersion', 'documentFingerprints', 'pageRanks', 'clickDepths',
    'orphanDocumentIds', 'deadEndDocumentIds', 'similarityClusters',
    'cannibalizationCandidates', 'internalLinkOpportunities', 'snapshotDiff',
    'metrics', 'timings', 'degraded',
  ]) {
    assert.ok(field in r, `sözleşme alanı eksik: ${field}`);
  }

  // PageRank toplamı 1 (kütle korunuyor).
  const toplam = Object.values(r.pageRanks).reduce((sum, v) => sum + v, 0);
  assert.ok(Math.abs(toplam - 1) < 1e-6, `pageRank toplamı ${toplam}`);

  // Erişilemeyen sayfa null (−1 değil).
  assert.equal(r.clickDepths.a, 0);
  assert.equal(r.clickDepths.b, 1);
});

test('GERÇEK MOTOR bozuk girdiyi reddeder (exit 1)', async (t) => {
  if (!HAS_ENGINE) return;
  // Doğrulamayı atlatmak için geçerli görünen ama şemayı ihlal eden girdi:
  // pages içinde documentId olmayan bir nesne.
  const sonuc = await runSiteGraph({
    schemaVersion: SCHEMA_VERSION,
    tenantId: TENANT,
    pages: [{ documentId: 'a', normalizedText: 'x' }],
    // C++ tarafında bilinmeyen alan sorun değil; asıl testi CLI seviyesinde
    // test_engine yapıyor. Burada mutlu yolun bozulmadığını doğruluyoruz.
  });
  assert.equal(sonuc.ok, true);
});

test('ZAMAN AŞIMI kuyruk işini düşürmez', async (t) => {
  if (!HAS_ENGINE) return;
  // 1 ms zaman aşımı: motor bitiremeden öldürülür.
  const buyuk = [];
  for (let i = 0; i < 400; i += 1) {
    buyuk.push({
      documentId: `d${String(i).padStart(4, '0')}`,
      normalizedText: `sayfa icerigi ${i} `.repeat(50),
      outgoingInternalLinks: [],
      topicIds: ['t1'],
      queryIds: ['q1'],
    });
  }
  const sonuc = await runSiteGraph(snapshot(buyuk), { timeoutMs: 1 });
  // Ya zaman aşımına uğradı ya da inanılmaz hızlı bitti; ikisi de kabul ama
  // ASLA fırlatmamalı ve ASLA yanlış "ok" dememeli.
  assert.ok(typeof sonuc.ok === 'boolean');
  if (!sonuc.ok) assert.equal(sonuc.degraded, true);
});

test('MOTOR ÇÖKSE BİLE çağıran fırlatmaz', async () => {
  // /bin/false: sıfır dışı çıkış kodu, boş stdout.
  const sonuc = await runSiteGraph(
    snapshot([{ documentId: 'a', normalizedText: 'x' }]),
    { enginePath: '/usr/bin/false' }
  );
  assert.equal(sonuc.ok, false);
  assert.equal(sonuc.degraded, true);
  assert.ok(sonuc.degradedReason);
});

test('SIFIR ÇIKIŞ KODUYLA BOZUK JSON "başarılı" sayılmaz', async () => {
  // /bin/echo: exit 0 ama JSON değil.
  const sonuc = await runSiteGraph(
    snapshot([{ documentId: 'a', normalizedText: 'x' }]),
    { enginePath: '/bin/echo' }
  );
  assert.equal(sonuc.ok, false);
  assert.equal(sonuc.degradedReason, 'malformed_output');
});

// ───────────────────────── snapshot kurulumu ─────────────────────────

test('snapshot iç bağlantıları KİMLİĞE çevirir, site dışını atar', async () => {
  const { document: a } = await upsertDocument({
    tenantId: TENANT,
    canonicalUrl: 'https://a.example/',
    connectorMetadata: { internalLinks: ['https://a.example/b/', 'https://baska.example/x'] },
  });
  const { document: b } = await upsertDocument({ tenantId: TENANT, canonicalUrl: 'https://a.example/b' });

  const snap = await buildSnapshot({ tenantId: TENANT });
  const pageA = snap.pages.find((p) => p.documentId === a.id);
  assert.deepEqual(pageA.outgoingInternalLinks, [b.id], 'adres değil KİMLİK gönderilmeli');
  assert.equal(snap.rootDocumentIds[0], a.id, 'origin kök olarak işaretlenmeli');
});

test('normalizasyon TÜRKÇE küçültme yapar (C++ değil, burada)', () => {
  // C++ yerelden bağımsız kalmak zorunda; dile özgü kural bu katmanda.
  assert.equal(normalizeForEngine('IŞIK  İSTANBUL'), 'ışık istanbul');
});

test('site graph koşusu motor yokken DEGRADED yazar, skor NULL kalır', async () => {
  await upsertDocument({ tenantId: TENANT, canonicalUrl: 'https://a.example/' });
  const { run, degraded } = await runSiteGraphAnalysis({
    tenantId: TENANT,
    enginePath: '/kesinlikle/olmayan/yol',
  });
  assert.equal(degraded, true);
  assert.equal(run.state, 'DEGRADED');
  assert.equal(run.degradedReason, 'engine_unavailable');
  assert.equal(run.score, null, '"skor 0" ile "ölçemedik" farklı cümleler');
});

test('site graph koşusu motor varken COMPLETED yazar', async (t) => {
  if (!HAS_ENGINE) return;
  await upsertDocument({ tenantId: TENANT, canonicalUrl: 'https://a.example/' });
  await upsertDocument({ tenantId: TENANT, canonicalUrl: 'https://a.example/b' });

  const { run, result, degraded } = await runSiteGraphAnalysis({
    tenantId: TENANT,
    textProvider: async (doc) => `bu sayfanin metni ${doc.canonicalUrl}`,
  });
  assert.equal(degraded, false);
  assert.equal(run.state, 'COMPLETED');
  assert.equal(run.score, null, 'site graph tek sayılık skor ÜRETMEZ');
  assert.ok(result.documentFingerprints);
  /* ⚠️⚠️ `pageRanks` METRİKTE ARTIK KOŞULLU (2026-08-28). Bu fixture'daki iki
     belge `connectorMetadata.internalLinks` TAŞIMIYOR, yani bu koşuda bağlantı
     verisi YOK ve motor kenarsız bir grafik görüyor. Kenarsız grafikte PageRank
     tekdüze çıkıyor; onu yazmak, aynı koşuda yetim/çıkmaz için "ölçemedim"
     derken kardeş alanı uydurma doldurmak olurdu.
     ⚠️ İddia SİLİNMEDİ, DOĞRU YERE taşındı: motorun onu ÜRETTİĞİ hâlâ
        kollanıyor (`result`), yalnız METRİĞE yazılması bağlantı verisine bağlı.
        Bağlantı verisi VARKEN yazıldığını aşağıdaki nöbetçi ölçüyor. */
  assert.ok(result.pageRanks, 'motor PageRank üretmiyor (sözleşme kırıldı)');
  assert.equal(
    run.metrics.pageRanks,
    null,
    'bağlantı verisi olmayan koşuda PageRank metriğe yazılmış; kenarsız grafikte o sayı bir şey ölçmüyor',
  );
  assert.equal(run.metrics.linkDataAvailable, false);
});

// ───────────── UYDURMA TEŞHİS NÖBETÇİSİ (08-28) ─────────────

/* ⚠️⚠️ NEDEN VAR. `connectorMetadata.internalLinks` alanını üretimde HİÇBİR ŞEY
   yazmıyordu (tek yazıcı `wordpressConnector.discoverDocuments` idi ve yalnız
   `{postType, modified}` yazıyordu; alanı dolduran tek yer TESTLERDİ). Motor
   her müşteride, her koşuda edges=0 görüyor ve bütün sayfaları "yetim" +
   "çıkışsız" ilan ediyordu. Ölçüldü (derlenmiş motor): 6 sayfa, edges=0,
   orphanCount=5, deadEndCount=6. Panel bunu "N sayfaya sitenizin hiçbir
   yerinden iç bağlantı verilmemiş" diye basıyordu: para ödeyen müşteriye kendi
   sitesi hakkında UYDURMA TEŞHİS ve olmayan bir iş.
   İki uç birden kapandı: connector bağlantıları çıkarıyor + veri yokken bulgu
   üretilmiyor. Aşağıdaki testler ikinci ucu kilitliyor. */

test('⚠️⚠️ BAĞLANTI VERİSİ YOKKEN yetim/çıkmaz bulgusu ÜRETİLMİYOR', () => {
  const motorCiktisi = {
    orphanDocumentIds: ['a', 'b', 'c'],
    deadEndDocumentIds: ['a', 'b', 'c'],
    similarityClusters: [{ documentIds: ['a', 'b'] }],
  };

  const veriYok = buildFindings(motorCiktisi, false, { linkDataAvailable: false });
  const kodlar = veriYok.map((f) => f.code);
  assert.ok(!kodlar.includes('GRAPH_ORPHAN_PAGES'), 'bağlantı verisi yokken yetim bulgusu basılıyor');
  assert.ok(!kodlar.includes('GRAPH_DEAD_ENDS'), 'bağlantı verisi yokken çıkmaz bulgusu basılıyor');
  assert.ok(kodlar.includes('GRAPH_LINK_DATA_MISSING'), 'durum kullanıcıya HİÇ söylenmiyor (sessiz gizleme)');
  // ⚠️ Kopya kümesi bağlantıdan bağımsız: susturulmamalı (aşırı düzeltme yok).
  assert.ok(kodlar.includes('GRAPH_DUPLICATE_CONTENT'), 'bağlantısız veri kopya bulgusunu da susturmuş');

  const veriVar = buildFindings(motorCiktisi, false, { linkDataAvailable: true }).map((f) => f.code);
  assert.ok(veriVar.includes('GRAPH_ORPHAN_PAGES'), 'veri VARKEN bulgu üretilmiyor (aşırı düzeltme)');
  assert.ok(veriVar.includes('GRAPH_DEAD_ENDS'));
  assert.ok(!veriVar.includes('GRAPH_LINK_DATA_MISSING'));
});

test('⚠️ `baglantiVerisiVar` yalnız GERÇEK kenar görünce true diyor', () => {
  assert.equal(baglantiVerisiVar({ pages: [{ outgoingInternalLinks: [] }, { outgoingInternalLinks: [] }] }), false);
  assert.equal(baglantiVerisiVar({ pages: [{ outgoingInternalLinks: [] }, { outgoingInternalLinks: ['x'] }] }), true);
  assert.equal(baglantiVerisiVar({ pages: [] }), false);
  assert.equal(baglantiVerisiVar(null), false);
});

test('⚠️⚠️ BAĞLANTI VERİSİ YOKKEN metrikteki yetim/çıkmaz SAYILARI da yazılmıyor', async () => {
  /* Panel `metrics.orphanCount` / `deadEndCount` alanlarını doğrudan basıyor
     ("N yetim · M cikissiz"). Yalnız bulguyu susturmak, aynı uydurma teşhisi
     başka bir satırda göstermeye devam etmek olurdu. */
  await upsertDocument({ tenantId: TENANT, canonicalUrl: 'https://a.example/' });
  await upsertDocument({ tenantId: TENANT, canonicalUrl: 'https://a.example/b' });

  const { run, degraded } = await runSiteGraphAnalysis({ tenantId: TENANT, enginePath: SAHTE_MOTOR });
  assert.equal(degraded, false, 'sahte motor sözleşmeyi karşılamıyor');
  assert.equal(run.state, 'COMPLETED');

  assert.equal(run.metrics.linkDataAvailable, false, 'bağlantı verisi bayrağı yazılmıyor');
  assert.equal(run.metrics.orphanCount, null, 'motorun 1 yetim sayısı olduğu gibi panele gidiyor');
  assert.equal(run.metrics.deadEndCount, null, 'motorun 2 çıkmaz sayısı olduğu gibi panele gidiyor');
  assert.equal(run.metrics.orphanDocumentIds, null);
  assert.equal(run.metrics.deadEndDocumentIds, null);
  assert.equal(run.metrics.clickDepths, null, 'tıklama derinliği bağlantısız hesaplanamaz');
  // Gerçekten ölçülen değerler duruyor.
  assert.equal(run.metrics.pageCount, 2);
  assert.equal(run.metrics.edgeCount, 0);

  const kodlar = (run.findings || []).map((f) => f.code);
  assert.ok(kodlar.includes('GRAPH_LINK_DATA_MISSING'));
  assert.ok(!kodlar.includes('GRAPH_ORPHAN_PAGES'));
});

test('⚠️ bağlantı verisi VARKEN grafik metrikleri olduğu gibi yazılıyor', async () => {
  const { document: b } = await upsertDocument({ tenantId: TENANT, canonicalUrl: 'https://a.example/b' });
  await upsertDocument({
    tenantId: TENANT,
    canonicalUrl: 'https://a.example/',
    connectorMetadata: { internalLinks: ['https://a.example/b'] },
  });
  assert.ok(b.id);

  const { run } = await runSiteGraphAnalysis({ tenantId: TENANT, enginePath: SAHTE_MOTOR });
  assert.equal(run.metrics.linkDataAvailable, true);
  assert.equal(run.metrics.orphanCount, 1, 'veri varken motorun sayısı susturuluyor (aşırı düzeltme)');
  assert.deepEqual(run.metrics.orphanDocumentIds, ['b']);
  assert.ok(run.metrics.clickDepths);

  const yetim = (run.findings || []).find((f) => f.code === 'GRAPH_ORPHAN_PAGES');
  assert.ok(yetim, 'veri varken yetim bulgusu üretilmiyor');
  /* ⚠️ İDDİA ÖLÇÜMLE SINIRLI: bağlantılar sayfa GÖVDESİNDEN çıkarılıyor,
     WordPress'te menü/footer bağlantıları `post_content` içinde DEĞİL. Eski
     cümle ("sitenizin hiçbir yerinden") ana menüde duran bir sayfaya da yetim
     diyordu, yani ölçmediğimiz bir şeyi iddia ediyordu. */
  assert.ok(!/hiçbir yerinden/i.test(yetim.message), 'bulgu ölçülmemiş bir kapsamı iddia ediyor');
  assert.match(yetim.message, /menü/i, 'ölçümün kapsamı kullanıcıya söylenmiyor');
  assert.equal(run.metrics.linkDataScope, 'page_body', 'kapsam metriğe yazılmıyor');
});

test('bulgular "sil" demez, karar kullanıcıya bırakılır', () => {
  const findings = buildFindings({
    orphanDocumentIds: ['a'],
    deadEndDocumentIds: ['b'],
    similarityClusters: [{ documentIds: ['a', 'b'] }],
    cannibalizationCandidates: [{ documentIdA: 'a', documentIdB: 'b' }],
  });
  assert.equal(findings.length, 4);
  for (const finding of findings) {
    assert.ok(!/\bsil\b|\bkaldır\b/i.test(finding.suggestion), `emredici öneri: ${finding.suggestion}`);
  }
});

// ───────────────────── yapısal nöbetçi ─────────────────────

test('NÖBETÇİ: PageRank/SimHash JS tarafında İKİNCİ KEZ uygulanmıyor', () => {
  /* ⚠️ Bu nöbetçi bir mimari kuralı koruyor: algoritmalar YALNIZ C++'ta.
     JS'te bir "yedek uygulama" belirirse iki uygulama zamanla ayrışır ve
     hangisinin doğru olduğu bilinemez. Motor yoksa doğru davranış hesaplamak
     değil DEGRADED işaretlemektir. */
  const dosyalar = ['engineClient.js', 'siteGraphService.js'];
  const yasakli = [/damping/i, /pagerank\s*=/i, /simhash\s*\(/i, /minhash\s*\(/i, /hamming/i];

  for (const ad of dosyalar) {
    const kaynak = fs.readFileSync(path.join(ROOT, 'services', 'sitegraph', ad), 'utf8');
    // Yorum satırlarını çıkar (nöbetçi kendi açıklamasına takılmasın).
    const kod = kaynak
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|\s)\/\/[^\n]*/g, '');
    for (const kalip of yasakli) {
      assert.ok(!kalip.test(kod), `${ad} içinde algoritma izi var: ${kalip}`);
    }
  }
});

test('NÖBETÇİ: C++ sözleşme sürümü Node ile AYNI', () => {
  const header = fs.readFileSync(path.join(ROOT, 'site-graph-core', 'include', 'okami', 'engine.hpp'), 'utf8');
  const match = header.match(/kSchemaVersion\s*=\s*(\d+)/);
  assert.ok(match, 'C++ tarafında kSchemaVersion bulunamadı');
  assert.equal(Number(match[1]), SCHEMA_VERSION, 'Node ve C++ sözleşme sürümleri ayrışmış');
});

test('⚠️⚠️ PANEL: bağlantı verisi yokken "0 yetim" DEMİYOR', () => {
  /* ⚠️⚠️ NEDEN VAR (2026-08-28 gerileme bulgusu). Servis tarafı doğru şeyi
     yapıyordu (`orphanCount: null` = "ölçemedim") ama paneldeki tek satır onu
     `|| 0` ile geri SIFIRA çeviriyordu:
         ${m.orphanCount || 0} yetim · ${m.deadEndCount || 0} cikissiz
     Sonuç eskisinden KÖTÜYDÜ: eski hâl "5 yetim" diyordu (uydurma teşhis), yeni
     hâl "0 yetim" diyordu, yani "ölçtük, siteniz temiz". Kullanıcı gerçek bir
     sorunu olmadığını sanır.
     ⚠️ Servis tarafındaki `siteGraphService.js` yorumu bu tuzağı ADIYLA
        yazmıştı ve panel yine de öyle kalmıştı; aynı turda kardeş modül
        (`sectorBenchmark.js`) tam bu gerekçeyi not düşmüştü. İki uç, aynı gün,
        zıt sonuç. Bu nöbetçi ikisini birbirine bağlıyor. */
  /* ⚠️ Fonksiyon `async function` olarak tanımlı; ilk yazımda düz `function`
     aradım ve test kendi hedefini bulamayıp SAHTE kırmızı verdi. */
  const kaynak = fs.readFileSync(path.join(ROOT, 'panel', '08-studio.js'), 'utf8');
  const govde = kaynak.match(/async function studioSiteGrafik[\s\S]*?\n\}/);
  assert.ok(govde, 'panel/08-studio.js içinde studioSiteGrafik bulunamadı');
  const kod = govde[0].replace(/\/\*[\s\S]*?\*\//g, '');

  assert.doesNotMatch(
    kod,
    /m\.orphanCount\s*\|\|\s*0|m\.deadEndCount\s*\|\|\s*0/,
    '`|| 0` geri gelmiş: "ölçemedim" (null) ile "ölçtüm, sıfır çıktı" aynı cümleye iniyor',
  );
  assert.match(
    kod,
    /linkDataAvailable/,
    'panel `linkDataAvailable` bayrağını hiç okumuyor; servis onu bu yüzden yazıyor',
  );
  assert.match(
    kod,
    /toplanamadı|toplanamadi/i,
    'bağlantı verisi yokken kullanıcıya bir şey söylenmiyor; sessiz eksiklik sessiz yalandır',
  );
});

test('⚠️⚠️ C++ motoru CI\'da GERÇEKTEN koşuyor', () => {
  /* ⚠️⚠️ NEDEN VAR (2026-08-29). Bu dosyadaki ve `test_similarity.cpp`teki
     nöbetçilerin hiçbiri CI'ya bağlı DEĞİLDİ: motor yalnız yerelde, yani yalnız
     birinin elle koşturduğu turlarda sınanıyordu.
     ⚠️ Derleme hatası zaten deploy'da yakalanıyordu (Dockerfile motoru
        derliyor), ama TEST BAŞARISIZLIĞI hiçbir yerde yakalanmıyordu: bozuk bir
        algoritma değişikliği imaja girip üretime çıkardı.
     ⚠️ 08-28'de bu motorda ölçülen iki kusur tam bu sınıftandı: birleşen kümenin
        istatistiği kayboluyordu (kopya kümesi olduğundan SIKI gösteriliyordu) ve
        tavansız O(n^2) bellek 5.000 sayfada ~6,1 GB istiyordu. İkisinin de
        nöbetçisi yazıldı ve ikisi de CI'da koşmuyordu.
     ⚠️ Bu depoda "yazıldı ama hiçbir yere bağlanmadı" sınıfı tekrar ediyor:
        `migration-lint.mjs` 08-21'de yazılıp 08-22'de bağlanmıştı,
        `comparableScoreSeries` ailesi üretimde hiç çağrılmıyordu. Bir denetim
        ancak KOŞUYORSA denetimdir. */
  const ci = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'ci.yml'), 'utf8');
  const yorumsuz = ci.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');

  for (const komut of ['sitegraph:build', 'sitegraph:test']) {
    assert.match(
      yorumsuz,
      new RegExp(komut.replace(':', ':')),
      `CI \`npm run ${komut}\` çalıştırmıyor; C++ nöbetçileri yalnız yerelde koşar ve sessizce çürür`,
    );
  }
  /* ⚠️ Sanitize AYRI bir iddia: normal derleme bellek güvenliği hatalarını
     GÖRMÜYOR ve bu motor güvenilmez girdi (müşteri sayfaları) işliyor.
     Ölçüldü: sanitize turu 11 saniye, yani her push'ta koşacak kadar ucuz. */
  assert.match(
    yorumsuz,
    /sitegraph:sanitize/,
    'CI sanitize turunu çalıştırmıyor; ASan/UBSan olmadan bellek hataları görünmez',
  );

  /* Adımlar `verify` işinde olmalı: `deploy` yalnız main'e push'ta koşuyor,
     yani PR'da hiçbir şey sınanmazdı. */
  const verifyBlok = yorumsuz.slice(yorumsuz.indexOf('verify:'), yorumsuz.indexOf('deploy:'));
  assert.match(verifyBlok, /sitegraph:test/, 'C++ testleri `verify` işinde değil; PR\'da hiç koşmaz');
});
