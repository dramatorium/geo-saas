/**
 * Kapı 4 — imzalı manifest + makbuz güvenliği.
 *
 * ⚠️⚠️ ÜÇ KORUMA, ÜÇ FARKLI SALDIRI. Biri olmadan diğerleri yetmez:
 *    imza  → içeriği DEĞİŞTİRMEYİ engeller
 *    zaman → ESKİ paketi kullanmayı engeller
 *    nonce → AYNI paketi TEKRAR oynatmayı engeller
 *
 *    Yalnız imzayla korunan bir sistemde, ağı dinleyen biri geçerli bir teslim
 *    isteğini bin kez tekrar gönderebilir. Aşağıdaki testler üçünü de ayrı ayrı
 *    kilitliyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  MIN_SECRET_LENGTH,
  TIMESTAMP_WINDOW_SECONDS,
  buildSignedEnvelope,
  canonicalString,
  hashSecret,
  newSharedSecret,
  sign,
  signReceipt,
  signaturesMatch,
  verifyReceipt,
  verifySignedEnvelope,
} from '../services/connectors/manifest.js';
import { CAPABILITIES, assertCapability, assertConnectorShape, capabilitySnapshot } from '../services/connectors/contract.js';
import { listConnectors, getConnector } from '../services/connectors/registry.js';
import { compareLive, readLiveSeo } from '../services/connectors/liveVerifier.js';
import { buildExportBundle, buildJsonLdBlock, buildMetaBlock } from '../services/connectors/manualConnector.js';

const SECRET = 'a'.repeat(48);
const HASH = 'b'.repeat(64);
const BASE = { tenantId: 't1', documentId: 'd1', revisionId: 'r1', connectorType: 'WORDPRESS' };

function envelope(now = Date.now()) {
  return buildSignedEnvelope({
    manifest: { ...BASE },
    manifestHash: HASH,
    secret: SECRET,
    now,
  });
}

// ───────────────────────────── imza ─────────────────────────────

test('kanonik dize ALANLARI AYIRICIYLA birleştirir', () => {
  // Ayırıcı olmasaydı "a"+"bc" ile "ab"+"c" aynı dizeyi verir, iki FARKLI
  // manifest aynı imzayı üretebilirdi.
  const a = canonicalString({ ...BASE, manifestHash: 'ab', timestamp: 1, nonce: 'c' });
  const b = canonicalString({ ...BASE, manifestHash: 'a', timestamp: 1, nonce: 'bc' });
  assert.notEqual(a, b);
});

test('kısa sır REDDEDİLİR', () => {
  assert.throws(() => sign('x', 'kısa'), (err) => { assert.equal(err.statusCode, 500); return true; });
  assert.ok(newSharedSecret().length >= MIN_SECRET_LENGTH);
});

test('geçerli zarf doğrulanır', async () => {
  const { headers } = envelope();
  const sonuc = await verifySignedEnvelope({ manifestHash: HASH, headers, secret: SECRET, ...BASE });
  assert.equal(sonuc.ok, true);
});

test('İMZA DEĞİŞTİRİLİRSE reddedilir', async () => {
  const { headers } = envelope();
  headers['x-okami-signature'] = headers['x-okami-signature'].replace(/^./, (c) => (c === 'a' ? 'b' : 'a'));
  const sonuc = await verifySignedEnvelope({ manifestHash: HASH, headers, secret: SECRET, ...BASE });
  assert.equal(sonuc.ok, false);
  assert.equal(sonuc.reason, 'signature_mismatch');
});

test('YANLIŞ SIRLA imzalanmış zarf reddedilir', async () => {
  const { headers } = buildSignedEnvelope({ manifest: { ...BASE }, manifestHash: HASH, secret: 'c'.repeat(48) });
  const sonuc = await verifySignedEnvelope({ manifestHash: HASH, headers, secret: SECRET, ...BASE });
  assert.equal(sonuc.ok, false);
  assert.equal(sonuc.reason, 'signature_mismatch');
});

test('HASH UYUŞMAZLIĞI imzadan ÖNCE yakalanır', async () => {
  const { headers } = envelope();
  const sonuc = await verifySignedEnvelope({ manifestHash: 'c'.repeat(64), headers, secret: SECRET, ...BASE });
  assert.equal(sonuc.reason, 'hash_mismatch');
});

test('BAŞKA BİR DOKÜMANA ait imza kabul edilmez', async () => {
  // İmza doküman/revision kimliğini de kapsıyor: bir sayfanın zarfı başka bir
  // sayfaya uygulanamaz.
  const { headers } = envelope();
  const sonuc = await verifySignedEnvelope({
    manifestHash: HASH, headers, secret: SECRET, ...BASE, documentId: 'BASKA',
  });
  assert.equal(sonuc.ok, false);
  assert.equal(sonuc.reason, 'signature_mismatch');
});

test('eksik başlık reddedilir', async () => {
  const sonuc = await verifySignedEnvelope({ manifestHash: HASH, headers: {}, secret: SECRET, ...BASE });
  assert.equal(sonuc.reason, 'missing_headers');
});

// ───────────────────────────── zaman ─────────────────────────────

test('PENCERE DIŞINDAKİ eski zarf reddedilir', async () => {
  const eski = Date.now() - (TIMESTAMP_WINDOW_SECONDS + 60) * 1000;
  const { headers } = envelope(eski);
  const sonuc = await verifySignedEnvelope({ manifestHash: HASH, headers, secret: SECRET, ...BASE });
  assert.equal(sonuc.ok, false);
  assert.equal(sonuc.reason, 'timestamp_out_of_window');
});

test('GELECEKTEN gelen zarf da reddedilir', async () => {
  const gelecek = Date.now() + (TIMESTAMP_WINDOW_SECONDS + 60) * 1000;
  const { headers } = envelope(gelecek);
  const sonuc = await verifySignedEnvelope({ manifestHash: HASH, headers, secret: SECRET, ...BASE });
  assert.equal(sonuc.reason, 'timestamp_out_of_window');
});

test('küçük saat kayması TOLERE EDİLİR', async () => {
  const { headers } = envelope(Date.now() - 30_000);
  const sonuc = await verifySignedEnvelope({ manifestHash: HASH, headers, secret: SECRET, ...BASE });
  assert.equal(sonuc.ok, true);
});

// ───────────────────────────── nonce / replay ─────────────────────────────

test('AYNI ZARF İKİNCİ KEZ kabul edilmez (replay)', async () => {
  const { headers } = envelope();
  const gorulen = new Set();
  const consumeNonce = async (nonce) => {
    if (gorulen.has(nonce)) return false;
    gorulen.add(nonce);
    return true;
  };

  const ilk = await verifySignedEnvelope({ manifestHash: HASH, headers, secret: SECRET, ...BASE, consumeNonce });
  const ikinci = await verifySignedEnvelope({ manifestHash: HASH, headers, secret: SECRET, ...BASE, consumeNonce });
  assert.equal(ilk.ok, true);
  assert.equal(ikinci.ok, false);
  assert.equal(ikinci.reason, 'replay_detected');
});

test('GEÇERSİZ İMZA nonce"u TÜKETMEZ', async () => {
  // Aksi hâlde saldırgan geçersiz imzalarla nonce tablosunu doldurup meşru
  // istekleri düşürebilirdi.
  const { headers } = envelope();
  const tuketilen = [];
  const consumeNonce = async (nonce) => { tuketilen.push(nonce); return true; };

  headers['x-okami-signature'] = 'f'.repeat(64);
  await verifySignedEnvelope({ manifestHash: HASH, headers, secret: SECRET, ...BASE, consumeNonce });
  assert.deepEqual(tuketilen, [], 'imza geçersizken nonce yakılmamalı');
});

test('her zarf FARKLI nonce taşır', () => {
  const a = envelope().headers['x-okami-nonce'];
  const b = envelope().headers['x-okami-nonce'];
  assert.notEqual(a, b);
  assert.match(a, /^[0-9a-f]{32}$/);
});

// ───────────────────────────── makbuz ─────────────────────────────

test('geçerli makbuz doğrulanır', () => {
  const receipt = signReceipt({ manifestHash: HASH, secret: SECRET, connectorVersion: '2.0.0' });
  assert.equal(verifyReceipt({ receipt, manifestHash: HASH, secret: SECRET }).ok, true);
});

test('İMZASIZ MAKBUZ REDDEDİLİR', () => {
  // İmzasız makbuz "uyguladım" diyen herhangi biri tarafından üretilebilir ve
  // dağıtımı DELIVERED"a taşırdı.
  const sonuc = verifyReceipt({ receipt: { appliedHash: HASH, appliedAt: new Date().toISOString() }, manifestHash: HASH, secret: SECRET });
  assert.equal(sonuc.ok, false);
  assert.equal(sonuc.reason, 'missing_fields');
});

test('BAŞKA HASH için imzalanmış makbuz reddedilir', () => {
  const receipt = signReceipt({ manifestHash: 'c'.repeat(64), secret: SECRET });
  const sonuc = verifyReceipt({ receipt, manifestHash: HASH, secret: SECRET });
  assert.equal(sonuc.ok, false);
  assert.equal(sonuc.reason, 'hash_mismatch');
});

test('ESKİ makbuz reddedilir', () => {
  const receipt = signReceipt({
    manifestHash: HASH, secret: SECRET,
    now: Date.now() - (TIMESTAMP_WINDOW_SECONDS + 60) * 1000,
  });
  assert.equal(verifyReceipt({ receipt, manifestHash: HASH, secret: SECRET }).reason, 'timestamp_out_of_window');
});

test('sabit zamanlı karşılaştırma farklı uzunlukta çökmez', () => {
  assert.equal(signaturesMatch('abc', 'abcd'), false);
  assert.equal(signaturesMatch(null, 'abc'), false);
  assert.equal(signaturesMatch('abc', 'abc'), true);
});

test('hashSecret deterministik ve 64 hane', () => {
  assert.equal(hashSecret('x'), hashSecret('x'));
  assert.match(hashSecret('x'), /^[0-9a-f]{64}$/);
  assert.notEqual(hashSecret('x'), hashSecret('y'));
});

// ───────────────────────── sözleşme / kayıt defteri ─────────────────────────

test('kayıtlı connector"ların HEPSİ sözleşmeye uyar', () => {
  for (const { connectorType } of listConnectors()) {
    assert.doesNotThrow(() => assertConnectorShape(getConnector(connectorType)), `${connectorType} sözleşmeyi ihlal ediyor`);
  }
});

test('BEYAN EDİLEN ama UYGULANMAYAN yetenek import"ta patlar', () => {
  assert.throws(
    () => assertConnectorShape({
      connectorType: 'X', version: '1', capabilities: { deliver: true },
    }),
    /beyan ediyor ama uygulamıyor/
  );
});

test('UYGULANAN ama BEYAN EDİLMEYEN yetenek de hatadır', () => {
  // Beyan edilmeyen yetenek merkezî katman tarafından hiç çağrılmaz;
  // "neden çalışmıyor" diye aranırdı.
  assert.throws(
    () => assertConnectorShape({
      connectorType: 'X', version: '1', capabilities: {}, deliver: async () => {},
    }),
    /uyguluyor ama beyan etmiyor/
  );
});

test('DESTEKLENMEYEN yetenek çağrısı 409 (sessiz no-op DEĞİL)', () => {
  const manual = getConnector('MANUAL');
  assert.equal(manual.capabilities.discoverDocuments, false);
  assert.throws(
    () => assertCapability(manual, 'discoverDocuments'),
    (err) => { assert.equal(err.statusCode, 409); return true; }
  );
});

test('yetenek fotoğrafı TÜM yetenekleri kapsar', () => {
  const snapshot = capabilitySnapshot(getConnector('WORDPRESS'));
  for (const capability of CAPABILITIES) {
    assert.equal(typeof snapshot[capability], 'boolean', `${capability} fotoğrafta yok`);
  }
  assert.ok(snapshot.connectorVersion);
});

test('üç connector kayıtlı ve durum adları hedef taşımıyor', () => {
  const types = listConnectors().map((c) => c.connectorType).sort();
  assert.deepEqual(types, ['EDGE', 'MANUAL', 'WORDPRESS']);
});

// ───────────────────────── manuel dışa aktarma ─────────────────────────

test('manuel paket TÜM gerekli dosyaları üretir', () => {
  const files = buildExportBundle({
    document: { canonicalUrl: 'https://a.example/x' },
    revision: { revisionNumber: 3, id: 'r1', contentHash: 'h', seo: { title: 'X', schemaJson: { '@type': 'WebPage' } } },
    manifest: { tenantId: 't1' },
    manifestHash: HASH,
  });
  for (const ad of ['meta-block.html', 'llms.txt', 'KURULUM.txt', 'manifest.json', 'schema.jsonld']) {
    assert.ok(files[ad], `${ad} üretilmedi`);
  }
  assert.match(files['manifest.json'], /manifestHash/);
});

test('manuel paket SIR SIZDIRMAZ', () => {
  const files = buildExportBundle({
    document: { canonicalUrl: 'https://a.example/x' },
    revision: { revisionNumber: 1, id: 'r1', contentHash: 'h', seo: { title: 'X' } },
    manifest: { tenantId: 't1' },
    manifestHash: HASH,
  });
  const hepsi = Object.values(files).join('\n');
  assert.ok(!hepsi.includes(SECRET));
  assert.ok(!/authorization|password|secret|token/i.test(hepsi), 'talimatta sır/anahtar geçmemeli');
});

test('kurulum talimatı "indirdin = canlıdasın" DEMİYOR', () => {
  const files = buildExportBundle({
    document: { canonicalUrl: 'https://a.example/x' },
    revision: { revisionNumber: 1, id: 'r1', contentHash: 'h', seo: {} },
    manifest: {}, manifestHash: HASH,
  });
  assert.match(files['KURULUM.txt'], /canlıda olduğu anlamına GELMEZ/);
});

test('meta bloğu TÜM değerleri kaçışlar (işaretleme enjeksiyonu)', () => {
  const html = buildMetaBlock({ title: 'Kötü" onload="alert(1)', metaDescription: '<script>x</script>' });
  assert.ok(!html.includes('onload="alert(1)"'), `kaçışlanmamış: ${html}`);
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('&quot;'));
});

test('JSON-LD bloğunda </script> KIRILIR', () => {
  // Kırılmazsa script etiketi erken kapanır ve kalan JSON sayfaya HTML olarak
  // düşer; JSON-LD üzerinden XSS"in klasik yolu budur.
  const block = buildJsonLdBlock({ name: 'x</script><img src=1 onerror=alert(1)>' });
  assert.ok(!block.includes('</script><img'), `script erken kapandı: ${block}`);
  assert.ok(block.includes('<\\/script>'));
});

// ───────────────────────── canlı doğrulama ─────────────────────────

const CANLI_HTML = `<html><head>
  <title>Beklenen Başlık</title>
  <meta name="description" content="Beklenen açıklama">
  <link rel="canonical" href="https://a.example/x">
</head><body></body></html>`;

test('canlı sayfa eşleşirse geçer', () => {
  const sonuc = compareLive(
    { title: 'Beklenen Başlık', metaDescription: 'Beklenen açıklama' },
    readLiveSeo(CANLI_HTML)
  );
  assert.equal(sonuc.passed, true);
  assert.equal(sonuc.criticalMismatches.length, 0);
});

test('KRİTİK alan eşleşmezse GEÇMEZ', () => {
  const sonuc = compareLive(
    { title: 'Bambaşka Başlık', metaDescription: 'Beklenen açıklama' },
    readLiveSeo(CANLI_HTML)
  );
  assert.equal(sonuc.passed, false);
  assert.deepEqual(sonuc.criticalMismatches, ['title']);
});

test('BEKLENTİSİ OLMAYAN alan "eşleşmedi" sayılmaz', () => {
  // Revision og:title göndermiyorsa canlıdaki değer neyse odur; bunu uyumsuzluk
  // diye raporlamak kullanıcıyı olmayan bir sorunla uğraştırırdı.
  const sonuc = compareLive({ title: 'Beklenen Başlık', metaDescription: 'Beklenen açıklama' }, readLiveSeo(CANLI_HTML));
  assert.equal(sonuc.fields.ogTitle.state, 'not_expected');
  assert.equal(sonuc.passed, true);
});

test('kritik OLMAYAN uyumsuzluk raporlanır ama geçmeyi engellemez', () => {
  const sonuc = compareLive(
    { title: 'Beklenen Başlık', metaDescription: 'Beklenen açıklama', ogTitle: 'Yok Böyle' },
    readLiveSeo(CANLI_HTML)
  );
  assert.equal(sonuc.passed, true, 'sosyal alan tema tarafından basılmıyor olabilir');
  assert.equal(sonuc.fields.ogTitle.state, 'mismatch');
});

test('bozuk JSON-LD canlıda sayılmaz', () => {
  const live = readLiveSeo('<html><head><script type="application/ld+json">{bozuk</script></head></html>');
  assert.deepEqual(live.jsonLdBlocks, []);
});
