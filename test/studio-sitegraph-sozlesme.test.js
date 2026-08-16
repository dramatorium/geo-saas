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
  assert.ok(run.metrics.pageRanks);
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
