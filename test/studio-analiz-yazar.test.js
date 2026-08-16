/**
 * Kapı 3 — sayfa analizi + AI Writer.
 *
 * ⚠️⚠️ İKİ SÖZ BURADA KİLİTLENİYOR:
 *    1) SKOR AÇIKLANABİLİR: her puan kaybı bir kurala bağlı ve motor NE
 *       ÖLÇMEDİĞİNİ de söylüyor. Tek bir sayı üretip "SEO puanınız 68" demek
 *       doğrulanamaz bir iddiadır.
 *    2) AI ÇIKTISI YAYINLANMAZ: üretilen her şey DRAFT doğar, doğrulamadan
 *       geçer ve insan onayı bekler.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';

import prisma from '../services/db/prisma.js';
import {
  ANALYSIS_VERSION,
  NOT_MEASURED,
  RULES,
  analyzeHtml,
  analyzeRevision,
  compareAnalyses,
  extractPageSignals,
} from '../services/studio/pageAnalyzer.js';
import { analysisEngineHealth, isFresh, runDocumentAnalysis } from '../services/studio/analysisService.js';
import { buildBrandContext, buildPrompt, parseWriterOutput } from '../services/studio/aiWriter.js';
import { generateDraftRevision } from '../services/studio/writerService.js';
import { upsertBrandProfile, setLockedFields } from '../services/brand/brandProfile.js';
import { upsertDocument } from '../services/studio/documentService.js';

const TENANT = 'tenant-a';

const TAM_SAYFA = `<html><head>
  <title>Çatı Yalıtımı Hizmeti İstanbul Kadıköy Bölgesi</title>
  <meta name="description" content="İstanbul Kadıköy ve çevresinde profesyonel çatı yalıtımı hizmeti sunuyoruz. Isı kaybını azaltın, faturanızı düşürün.">
  <link rel="canonical" href="https://a.example/cati">
  <meta property="og:title" content="Çatı Yalıtımı">
  <meta property="og:description" content="Çatı yalıtımı hizmeti">
  <meta property="og:image" content="https://a.example/og.png">
  <meta name="twitter:card" content="summary_large_image">
  <script type="application/ld+json">{"@type":"Service","name":"Çatı yalıtımı"}</script>
</head><body>
  <h1>Çatı Yalıtımı</h1>
  <img src="/a.png" alt="çatı">
  <p>${'yalıtım '.repeat(150)}</p>
</body></html>`;

const BOS_SAYFA = '<html><head></head><body><p>kısa</p></body></html>';

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('tenant', [{ id: TENANT, name: 'A', url: 'https://a.example', trackedQueries: ['çatı yalıtımı fiyat'] }]);
});

// ───────────────────────────── analiz ─────────────────────────────

test('kural ağırlıkları toplamı TAM 100 (skor açıklanabilir kalsın)', () => {
  const toplam = RULES.reduce((sum, r) => sum + r.weight, 0);
  assert.equal(toplam, 100, 'ağırlık toplamı 100 değilse skor yüzde olarak okunamaz');
});

test('tam bir sayfa yüksek skor alır ve bulgu üretmez', () => {
  const sonuc = analyzeHtml(TAM_SAYFA);
  assert.equal(sonuc.score, 100, JSON.stringify(sonuc.findings));
  assert.deepEqual(sonuc.findings, []);
});

test('boş sayfa düşük skor alır ve HER bulgu bir kurala bağlıdır', () => {
  const sonuc = analyzeHtml(BOS_SAYFA);
  assert.ok(sonuc.score < 40, `beklenenden yüksek skor: ${sonuc.score}`);
  for (const bulgu of sonuc.findings) {
    assert.ok(RULES.some((r) => r.code === bulgu.code), `${bulgu.code} kural kataloğunda yok`);
    assert.ok(bulgu.message, 'bulgunun açıklaması olmalı');
  }
});

test('her puan kaybı hangi kuraldan geldiğini söyler', () => {
  const sonuc = analyzeHtml(BOS_SAYFA);
  const kayip = sonuc.deductions.reduce((sum, d) => sum + d.weight, 0);
  assert.equal(sonuc.score, Math.max(0, Math.round(((100 - kayip) / 100) * 100)));
  assert.ok(sonuc.deductions.length > 0);
});

test('motor NE ÖLÇMEDİĞİNİ de söyler', () => {
  const sonuc = analyzeHtml(TAM_SAYFA);
  assert.ok(sonuc.notMeasured.length > 0);
  assert.deepEqual(sonuc.notMeasured, [...NOT_MEASURED]);
  assert.ok(sonuc.notMeasured.some((s) => /sıralama/i.test(s)), 'sıralama ölçülmediği açıkça yazılmalı');
});

test('noindex KRİTİK bulgu üretir', () => {
  const html = TAM_SAYFA.replace('<title>', '<meta name="robots" content="noindex"><title>');
  const sonuc = analyzeHtml(html);
  const bulgu = sonuc.findings.find((f) => f.code === 'NOINDEX_SET');
  assert.ok(bulgu);
  assert.equal(bulgu.severity, 'critical');
});

test('birden fazla H1 yakalanır', () => {
  const html = TAM_SAYFA.replace('<h1>Çatı Yalıtımı</h1>', '<h1>A</h1><h1>B</h1>');
  assert.ok(analyzeHtml(html).findings.some((f) => f.code === 'H1_MULTIPLE'));
});

test('alt metni olmayan görsel yakalanır', () => {
  const html = TAM_SAYFA.replace('<img src="/a.png" alt="çatı">', '<img src="/a.png">');
  assert.ok(analyzeHtml(html).findings.some((f) => f.code === 'IMG_ALT_MISSING'));
});

test('bozuk JSON-LD sayılmaz (schema var sanılmaz)', () => {
  const html = TAM_SAYFA.replace('{"@type":"Service","name":"Çatı yalıtımı"}', '{bozuk json');
  assert.ok(analyzeHtml(html).findings.some((f) => f.code === 'SCHEMA_MISSING'));
});

test('sinyal çıkarımı ham HTML"i taşımaz', () => {
  const signals = extractPageSignals(TAM_SAYFA);
  assert.equal(typeof signals.wordCount, 'number');
  assert.ok(!JSON.stringify(signals).includes('<html'), 'ham HTML analiz kaydına sızmamalı');
});

test('analiz DETERMİNİSTİK: aynı HTML aynı sonucu verir', () => {
  assert.deepEqual(analyzeHtml(TAM_SAYFA), analyzeHtml(TAM_SAYFA));
});

// ──────────────────── revision analizi + karşılaştırma ────────────────────

test('revision analizi: SEO alanı değişince skor artar', () => {
  const canli = extractPageSignals(BOS_SAYFA);
  const once = analyzeHtml(BOS_SAYFA);
  const sonra = analyzeRevision({
    seo: {
      title: 'Çatı Yalıtımı Hizmeti İstanbul Kadıköy Bölgesinde',
      metaDescription: 'İstanbul Kadıköy ve çevresinde profesyonel çatı yalıtımı hizmeti sunuyoruz, ısı kaybını azaltın.',
      canonicalUrl: 'https://a.example/cati',
    },
  }, canli);
  assert.ok(sonra.score > once.score, `skor artmalıydı: ${once.score} → ${sonra.score}`);
});

test('revision gövdesi YOKSA içerik kuralları CANLI sayfadan okunur', () => {
  // Gövde değiştirilmediği hâlde "içerik çok kısa" bulgusunun yeniden
  // tetiklenmesi ya da yanlışlıkla temizlenmesi kullanıcıyı yanıltırdı.
  const canli = extractPageSignals(TAM_SAYFA);
  const sonuc = analyzeRevision({ seo: { title: 'Yeni Başlık Yeterince Uzun Olan Bir Başlık' } }, canli);
  assert.ok(!sonuc.findings.some((f) => f.code === 'CONTENT_THIN'), 'canlı içerik yeterliyken kısa sayılmamalı');
  assert.ok(!sonuc.findings.some((f) => f.code === 'H1_MISSING'));
});

test('karşılaştırma BOZULANLARI da raporlar', () => {
  const once = analyzeHtml(TAM_SAYFA);
  const sonra = analyzeRevision({ seo: { title: null, robotsIndex: false } }, extractPageSignals(TAM_SAYFA));
  const fark = compareAnalyses(once, sonra);
  assert.ok(fark.introduced.includes('NOINDEX_SET'), 'yeni ortaya çıkan sorun raporlanmalı');
  assert.ok(fark.scoreDelta < 0);
});

// ─────────────────────── analiz kalıcılığı / degraded ───────────────────────

test('analiz kaydı COMPLETED yazılır ve doküman damgalanır', async () => {
  const { document } = await upsertDocument({ tenantId: TENANT, canonicalUrl: 'https://a.example/cati' });
  const run = await runDocumentAnalysis({
    tenantId: TENANT,
    documentId: document.id,
    fetchFn: async () => ({ data: TAM_SAYFA }),
  });
  assert.equal(run.state, 'COMPLETED');
  assert.equal(run.degraded, false);
  assert.equal(run.score, 100);
  assert.equal(run.analysisVersion, ANALYSIS_VERSION);
});

test('SAYFA ÇEKİLEMEZSE "skor 0" DEĞİL, FAILED yazılır', async () => {
  const { document } = await upsertDocument({ tenantId: TENANT, canonicalUrl: 'https://a.example/yok' });
  const run = await runDocumentAnalysis({
    tenantId: TENANT,
    documentId: document.id,
    fetchFn: async () => { throw new Error('connect ETIMEDOUT'); },
  });
  assert.equal(run.state, 'FAILED');
  assert.equal(run.degraded, true);
  assert.equal(run.degradedReason, 'timeout');
  assert.equal(run.score, null, '"ölçemedik" ile "skorun 0" farklı cümleler');
});

test('ham hata mesajı analiz kaydına SIZMAZ', async () => {
  const { document } = await upsertDocument({ tenantId: TENANT, canonicalUrl: 'https://a.example/x' });
  const run = await runDocumentAnalysis({
    tenantId: TENANT,
    documentId: document.id,
    fetchFn: async () => { throw new Error('connect ECONNREFUSED 10.0.0.5:8080 secret-token=abc'); },
  });
  const serialized = JSON.stringify(run);
  assert.ok(!serialized.includes('secret-token'), 'ham hata metni kayda yazılmamalı');
  assert.ok(!serialized.includes('10.0.0.5'));
});

test('boş yanıt FAILED üretir', async () => {
  const { document } = await upsertDocument({ tenantId: TENANT, canonicalUrl: 'https://a.example/bos' });
  const run = await runDocumentAnalysis({
    tenantId: TENANT, documentId: document.id, fetchFn: async () => ({ data: '' }),
  });
  assert.equal(run.state, 'FAILED');
  assert.equal(run.degradedReason, 'empty_response');
});

test('kural seti sürümü değişince eski analiz BAYAT sayılır', () => {
  const taze = { completedAt: new Date(), analysisVersion: ANALYSIS_VERSION };
  const eski = { completedAt: new Date(), analysisVersion: ANALYSIS_VERSION - 1 };
  assert.equal(isFresh(taze), true);
  assert.equal(isFresh(eski), false, 'kurallar değiştiyse eski skor kıyaslanamaz');
});

test('motor sağlığı: çoğu koşu bozuksa UNHEALTHY', async () => {
  prisma.__seed('analysisRun', [
    { id: 'r1', tenantId: TENANT, scope: 'DOCUMENT', state: 'FAILED', engine: 'x', startedAt: new Date() },
    { id: 'r2', tenantId: TENANT, scope: 'DOCUMENT', state: 'DEGRADED', engine: 'x', startedAt: new Date() },
    { id: 'r3', tenantId: TENANT, scope: 'DOCUMENT', state: 'COMPLETED', engine: 'x', startedAt: new Date() },
  ]);
  const saglik = await analysisEngineHealth(TENANT);
  assert.equal(saglik.state, 'unhealthy');
  assert.match(saglik.message, /güvenilir değil/);
});

test('hiç analiz yoksa sağlık UNKNOWN (healthy değil)', async () => {
  const saglik = await analysisEngineHealth(TENANT);
  assert.equal(saglik.state, 'unknown');
});

// ───────────────────────────── AI Writer ─────────────────────────────

test('KİLİTLİ ALANIN DEĞERİ PROMPT"A GİRMEZ', () => {
  const profile = {
    phone: '+90 212 000 00 00',
    email: 'bilgi@ornek.com',
    legalName: 'Örnek Yapı',
    lockedFields: ['phone'],
  };
  const context = buildBrandContext(profile);
  assert.ok(!context.includes('212 000 00 00'), 'kilitli telefon modele verilmemeli');
  assert.ok(context.includes('[TELEFON]'), 'yer tutucu tanıtılmalı');
  // Kilitli OLMAYAN alan normal geçer.
  assert.ok(context.includes('bilgi@ornek.com'));
});

test('profil yoksa prompt "hiçbir işletme bilgisi yazma" der', () => {
  assert.match(buildBrandContext(null), /YAZMA/);
});

test('prompt kapalı dünya kuralını ve çıktı sözleşmesini taşır', () => {
  const prompt = buildPrompt({
    task: 'TITLE_META',
    profile: { legalName: 'X', lockedFields: [] },
    document: { canonicalUrl: 'https://a.example/x', title: 'X' },
  });
  assert.match(prompt, /KAPALI DÜNYA KURALI/);
  assert.match(prompt, /UYDURMA/);
  assert.match(prompt, /"claims"/);
});

test('BOŞ görünürlük verisi prompt"a BAŞLIK olarak bile girmez', () => {
  // Boş bir "sorular" başlığı, modele doldurulacak bir boşluk sunardı.
  const prompt = buildPrompt({
    task: 'INTRO',
    profile: null,
    document: { canonicalUrl: 'https://a.example/x' },
    queries: [],
    sourceGaps: [],
  });
  assert.ok(!prompt.includes('KULLANICILARIN SORDUĞU SORULAR'));
  assert.ok(!prompt.includes('BİZDE EKSİK KONULAR'));
});

test('bilinmeyen görev 400', () => {
  assert.throws(
    () => buildPrompt({ task: 'SACMA', profile: null, document: {} }),
    (err) => { assert.equal(err.statusCode, 400); return true; }
  );
});

test('model çıktısı JSON değilse 502 (sessizce boş taslak üretilmez)', () => {
  assert.throws(() => parseWriterOutput('merhaba, işte metniniz'), (err) => {
    assert.equal(err.statusCode, 502);
    return true;
  });
  assert.throws(() => parseWriterOutput(''), (err) => { assert.equal(err.statusCode, 502); return true; });
});

test('model çıktısındaki HTML TEMİZLENİR', () => {
  const cikti = parseWriterOutput(JSON.stringify({
    title: 'Başlık',
    bodyHtml: '<p>iyi</p><script>alert(1)</script>',
    claims: { services: [], certifications: [], people: [], brands: [] },
  }));
  assert.ok(!cikti.bodyHtml.includes('script'));
  assert.ok(cikti.bodyHtml.includes('iyi'));
  assert.ok(cikti.sanitizerRemoved.some((r) => r.detail === 'script'));
});

test('kod bloğuna sarılmış JSON çözülür', () => {
  const cikti = parseWriterOutput('```json\n{"title":"X","claims":{"services":[]}}\n```');
  assert.equal(cikti.seo.title, 'X');
});

test('beyan bloğu yoksa claims null döner (doğrulayıcı reddedecek)', () => {
  const cikti = parseWriterOutput(JSON.stringify({ title: 'X' }));
  assert.equal(cikti.claims, null);
});

// ───────────────── writer uçtan uca (sahte model) ─────────────────

function sahteModel(payload) {
  return async () => ({ answer: JSON.stringify(payload), provider: 'test' });
}

async function hazirlik() {
  await upsertBrandProfile(TENANT, {
    legalName: 'Örnek Yapı',
    phone: '+90 212 000 00 00',
    offerings: [{ name: 'Çatı yalıtımı', price: '12500 TL' }],
    foundingYear: 2010,
  });
  await setLockedFields(TENANT, ['phone']);
  const { document } = await upsertDocument({ tenantId: TENANT, canonicalUrl: 'https://a.example/cati' });
  return document;
}

test('AI ÇIKTISI DRAFT DOĞAR, doğrudan yayınlanmaz', async () => {
  const document = await hazirlik();
  const { revision } = await generateDraftRevision({
    tenantId: TENANT,
    documentId: document.id,
    task: 'TITLE_META',
    generateFn: sahteModel({
      title: 'Çatı Yalıtımı Hizmeti İstanbul Bölgesinde',
      metaDescription: 'İstanbul"da çatı yalıtımı. Bize [TELEFON] üzerinden ulaşabilirsiniz, ısı kaybınızı azaltalım.',
      rationale: 'Başlık ve açıklama eksikti.',
      claims: { services: ['Çatı yalıtımı'], certifications: [], people: [], brands: [] },
    }),
  });

  assert.equal(revision.state, 'DRAFT', 'AI çıktısı ayrıcalıklı durumda doğmamalı');
  assert.equal(revision.origin, 'GENERATED_DRAFT');
  assert.equal(revision.validationState, 'PASSED');
  assert.equal(await prisma.contentDeployment.count({}), 0, 'üretim hiçbir dağıtım açmamalı');
});

test('uydurma iddia içeren AI çıktısı FAILED doğrular', async () => {
  const document = await hazirlik();
  const { revision, validation } = await generateDraftRevision({
    tenantId: TENANT,
    documentId: document.id,
    task: 'SECTION',
    generateFn: sahteModel({
      title: 'Asansör Bakımı',
      metaDescription: 'Asansör bakımı da yapıyoruz, 2.500 TL"den başlayan fiyatlarla hizmetinizdeyiz.',
      claims: { services: ['Asansör bakımı'], certifications: [], people: [], brands: [] },
    }),
  });
  assert.equal(revision.validationState, 'FAILED');
  assert.ok(validation.issues.some((i) => i.code === 'BRAND_SERVICE_UNKNOWN'));
  assert.ok(validation.issues.some((i) => i.code === 'BRAND_PRICE_MISMATCH'));
});

test('AYNI ÇIKTI ikinci kez revision satırı AÇMAZ', async () => {
  const document = await hazirlik();
  const payload = {
    title: 'Çatı Yalıtımı Hizmeti İstanbul Bölgesinde',
    metaDescription: 'İstanbul"da çatı yalıtımı hizmeti sunuyoruz, ısı kaybınızı ciddi biçimde azaltıyoruz.',
    claims: { services: ['Çatı yalıtımı'], certifications: [], people: [], brands: [] },
  };
  const ilk = await generateDraftRevision({ tenantId: TENANT, documentId: document.id, task: 'TITLE_META', generateFn: sahteModel(payload) });
  const ikinci = await generateDraftRevision({ tenantId: TENANT, documentId: document.id, task: 'TITLE_META', generateFn: sahteModel(payload) });

  assert.equal(ikinci.deduplicated, true);
  assert.equal(ikinci.revision.id, ilk.revision.id);
  assert.equal(await prisma.contentRevision.count({}), 1);
});

test('model hata verirse revision YAZILMAZ', async () => {
  const document = await hazirlik();
  await assert.rejects(
    () => generateDraftRevision({
      tenantId: TENANT, documentId: document.id, task: 'INTRO',
      generateFn: async () => { throw new Error('model down'); },
    })
  );
  assert.equal(await prisma.contentRevision.count({}), 0);
});

test('bozuk model yanıtı revision YAZMAZ', async () => {
  const document = await hazirlik();
  await assert.rejects(
    () => generateDraftRevision({
      tenantId: TENANT, documentId: document.id, task: 'INTRO',
      generateFn: async () => ({ answer: 'düz metin, JSON değil' }),
    }),
    (err) => { assert.equal(err.statusCode, 502); return true; }
  );
  assert.equal(await prisma.contentRevision.count({}), 0);
});
