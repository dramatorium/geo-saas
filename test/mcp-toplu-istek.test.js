/**
 * /mcp TOPLU (BATCH) İSTEK POLİTİKASI.
 *
 * ⚠️⚠️ NEDEN VAR (08-19'da ölçüldü). `POST /mcp` gövdesi bir DİZİ olabiliyor ve
 *    eski kod diziyi `Promise.all(body.map(handleRpc))` ile sınırsız ve
 *    eşzamanlı çalıştırıyordu. `mcpLimiter` isteği 1 sayıyor, yani hız sınırı
 *    dizinin uzunluğu kadar deliniyordu: tek `tools/call` girdisi ~108 bayt,
 *    `express.json({limit:'1mb'})` altında bir gövdeye ~9.600 girdi sığıyor ve
 *    her biri içeriden `127.0.0.1/api/audit`e ayrı bir tarama açıyordu.
 *
 * ⚠️ TESTLER DAVRANIŞSAL: sayılan şey "kaç tarama AÇILDI". Tarama, enjekte
 *    edilen sahte `fetchFn` ile ölçülüyor, yani ağ yok. Metin taraması yalnız
 *    rotanın hangi katmana devrettiğini kilitlemek için kullanılıyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { MCP_SINIRLARI, handleHttpRpc, pahaliIstekMi } from '../services/mcp/server.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Tarama sayan sahte fetch. `/api/audit` yanıtının ihtiyaç duyulan şekli. */
function sahteAudit() {
  const cagrilar = [];
  const fetchFn = async (url, init) => {
    cagrilar.push({ url, body: init?.body });
    return {
      ok: true,
      status: 200,
      json: async () => ({
        error: false,
        fetched: true,
        report: {
          url: 'https://example.com',
          globalScore: 42,
          grade: 'C',
          kpis: { jsonLdSchemaDepth: 0, llmScannabilityIndex: 30, semanticFluffDensity: 90 },
        },
      }),
    };
  };
  return { fetchFn, cagrilar };
}

const tarama = (id) => ({ jsonrpc: '2.0', id, method: 'tools/call', params: { name: 'geo_audit', arguments: { url: 'example.com' } } });

test('TOPLU GÖVDE TAVANI: 1 MB\'a sığan ~9.600 girdi tek tarama bile açtırmadan reddedilir', async () => {
  /* ⚠️ Ölçülen gerçek saldırı gövdesi. Tavan yokken bu istek ~9.600 eşzamanlı
     iç tarama açıyor ve hız sınırı bunu 1 istek sayıyordu. */
  const { fetchFn, cagrilar } = sahteAudit();
  const govde = Array.from({ length: 9619 }, (_, i) => tarama(i));

  const { status, body } = await handleHttpRpc(govde, { fetchFn });

  assert.equal(status, 413);
  assert.equal(body.error.code, -32600);
  assert.match(body.error.message, /en fazla 20 girdi/);
  assert.equal(cagrilar.length, 0, 'tavan aşıldığında hiçbir tarama açılmamalı');
});

test('TOPLU GÖVDE TAVANI: tam tavan kabul, tavan+1 reddedilir', async () => {
  const { fetchFn } = sahteAudit();
  const ucuz = { jsonrpc: '2.0', id: 1, method: 'ping' };

  const tamTavan = await handleHttpRpc(Array.from({ length: MCP_SINIRLARI.MAKS_TOPLU_GIRDI }, () => ucuz), { fetchFn });
  assert.equal(tamTavan.status, 200);
  assert.equal(tamTavan.body.length, MCP_SINIRLARI.MAKS_TOPLU_GIRDI);

  const birFazla = await handleHttpRpc(Array.from({ length: MCP_SINIRLARI.MAKS_TOPLU_GIRDI + 1 }, () => ucuz), { fetchFn });
  assert.equal(birFazla.status, 413);
});

test('MALİYET: bir HTTP isteği en fazla BİR tarama açar, fazlası çalıştırılmadan reddedilir', async () => {
  /* ⚠️⚠️ ASIL KİLİT BU. `mcpLimiter` istek başına 1 sayıyor; bir istekte iki
     tarama koşabilseydi "10/dk" dakikada 10 tarama demek olmazdı. */
  const { fetchFn, cagrilar } = sahteAudit();

  const { status, body } = await handleHttpRpc([tarama(1), tarama(2), tarama(3), tarama(4), tarama(5)], { fetchFn });

  assert.equal(status, 200);
  assert.equal(cagrilar.length, MCP_SINIRLARI.MAKS_PAHALI_GIRDI, 'tavanı aşan tarama gerçekten açılmış');
  assert.equal(body.length, 5, 'reddedilen girdiler de yanıtlanmalı (id eşleşmesi bozulmasın)');
  assert.ok(body[0].result, 'ilk tarama koşmalı');
  for (const yanit of body.slice(1)) {
    assert.equal(yanit.error.code, -32000);
    assert.match(yanit.error.message, /ayrı bir istek/);
    assert.equal(yanit.result, undefined, 'reddedilen girdi "tarama koştu" görünümü vermemeli');
  }
  assert.deepEqual(body.map((y) => y.id), [1, 2, 3, 4, 5]);
});

test('UCUZ METOTLAR tarama gibi sayılmaz (el sıkışma + liste + ping aynı gövdede geçer)', async () => {
  /* ⚠️ Hepsini aynı maliyetle saymak, batching kullanan bir istemcinin el
     sıkışmasını bile bölmeye zorlardı. Pahalı olan tek metot `tools/call`. */
  const { fetchFn, cagrilar } = sahteAudit();

  const { status, body } = await handleHttpRpc([
    { jsonrpc: '2.0', id: 'a', method: 'initialize', params: {} },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 'b', method: 'tools/list' },
    { jsonrpc: '2.0', id: 'c', method: 'ping' },
    tarama('d'),
  ], { fetchFn });

  assert.equal(status, 200);
  assert.equal(cagrilar.length, 1);
  assert.deepEqual(body.map((y) => y.id), ['a', 'b', 'c', 'd']); // bildirim yanıtsız
  assert.ok(body.every((y) => y.result), 'ucuz metotların hiçbiri reddedilmemeli');
});

test('ID\'SİZ tools/call (bildirim) tarama açmaz ve pahalı sayılmaz', async () => {
  /* ⚠️ `handleRpc` id'siz `tools/call`ı taramaya hiç girmeden null döndürüyor.
     Onu pahalı saymak, gerçek taramanın hakkını yiyerek gereksiz sertlik olurdu. */
  const { fetchFn, cagrilar } = sahteAudit();
  const bildirim = { jsonrpc: '2.0', method: 'tools/call', params: { name: 'geo_audit', arguments: { url: 'example.com' } } };

  assert.equal(pahaliIstekMi(bildirim), false);
  const { status, body } = await handleHttpRpc([bildirim, bildirim, tarama(7)], { fetchFn });

  assert.equal(status, 200);
  assert.equal(cagrilar.length, 1);
  assert.equal(body.length, 1);
  assert.ok(body[0].result, 'gerçek tarama bildirimler yüzünden reddedilmemeli');
});

test('HER GÖVDE ŞEKLİNDE tarama sayısı tavanı aşmaz (karışık diziler)', async () => {
  /* ⚠️ Tek tek senaryo yazmak politikanın deliklerini kapatmaz; burada tavana
     kadar farklı karışımlar taranıyor ve ölçülen tek şey açılan tarama sayısı. */
  const ucuzlar = [
    { jsonrpc: '2.0', id: 'x', method: 'initialize' },
    { jsonrpc: '2.0', id: 'y', method: 'tools/list' },
    { jsonrpc: '2.0', method: 'notifications/cancelled' },
    { jsonrpc: '2.0', id: 'z', method: 'bilinmeyen/metot' },
    { method: 'bozuk-zarf' },
  ];

  for (let uzunluk = 1; uzunluk <= MCP_SINIRLARI.MAKS_TOPLU_GIRDI; uzunluk += 1) {
    const govde = Array.from({ length: uzunluk }, (_, i) => (i % 3 === 0 ? tarama(i) : ucuzlar[i % ucuzlar.length]));
    const { fetchFn, cagrilar } = sahteAudit();
    await handleHttpRpc(govde, { fetchFn });
    assert.ok(
      cagrilar.length <= MCP_SINIRLARI.MAKS_PAHALI_GIRDI,
      `uzunluk ${uzunluk}: ${cagrilar.length} tarama açıldı, tavan ${MCP_SINIRLARI.MAKS_PAHALI_GIRDI}`,
    );
  }
});

test('BOŞ DİZİ geçersiz istektir; YALNIZ BİLDİRİM taşıyan gövde 202 döner', async () => {
  const { fetchFn } = sahteAudit();

  const bos = await handleHttpRpc([], { fetchFn });
  assert.equal(bos.status, 400);
  assert.equal(bos.body.error.code, -32600);

  const bildirimler = await handleHttpRpc([
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', method: 'notifications/cancelled' },
  ], { fetchFn });
  assert.equal(bildirimler.status, 202);
  assert.equal(bildirimler.body, null, '202 gövdesiz olmalı');
});

test('TEKİL istek yolu değişmedi (initialize + tarama)', async () => {
  const { fetchFn, cagrilar } = sahteAudit();

  const init = await handleHttpRpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }, { fetchFn });
  assert.equal(init.status, 200);
  assert.equal(init.body.result.serverInfo.name, 'geo-saas');

  const tek = await handleHttpRpc(tarama(2), { fetchFn });
  assert.equal(tek.status, 200);
  assert.equal(cagrilar.length, 1);
  assert.equal(tek.body.result.isError, false);

  const bildirim = await handleHttpRpc({ jsonrpc: '2.0', method: 'notifications/initialized' }, { fetchFn });
  assert.equal(bildirim.status, 202);
  assert.equal(bildirim.body, null);
});

test('İÇ TARAMA gerçekten /api/audit\'e gidiyor (enjeksiyon yanlış yeri ölçmesin)', async () => {
  const { fetchFn, cagrilar } = sahteAudit();
  await handleHttpRpc(tarama(1), { fetchFn });

  assert.equal(cagrilar.length, 1);
  assert.match(cagrilar[0].url, /^http:\/\/127\.0\.0\.1:\d+\/api\/audit$/);
  assert.match(cagrilar[0].body, /"websiteUrl":"https:\/\/example\.com"/);
});

test('ROTA politikayı saf katmana devrediyor (Promise.all geri gelmesin)', () => {
  /* ⚠️ Yapısal nöbetçi, davranışsal olanların yerine değil YANINA: rota
     `mcpLimiter` üzerinden Redis'e bağımlı olduğu için ağsız çağrılamıyor.
     Kilitlediği şey, düzeltmenin geri alınmasının en olası biçimi: dizinin
     yeniden rotada ve `Promise.all` ile işlenmesi. */
  /* ⚠️ YORUMLAR AYIKLANIYOR. Bu dosyanın yorumlarında `handleHttpRpc` ve
     `Promise.all` gibi adlar gerekçe olarak GEÇİYOR; ham metinde aramak, kodu
     yorum satırına almakla yeşil kalan bir nöbetçi üretirdi (bu depoda daha
     önce ölçüldü). */
  const yorumsuz = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const rota = yorumsuz(readFileSync(path.join(ROOT, 'routes/mcp.js'), 'utf8'));
  /* ⚠️ `req.body` ARGÜMANI SABİT, ikinci argüman SERBEST: 10-13'te rota
     `handleHttpRpc(req.body, { auth: { rawKey: req.get('x-edge-key') } })`
     oldu (tenant araçlarının kimliği). Kilitlenen şey argüman sayısı değil,
     gövdenin DOĞRUDAN saf katmana devredilmesi; dizinin rotada açılmadığını
     aşağıdaki iki `doesNotMatch` zaten koruyor. */
  assert.match(rota, /handleHttpRpc\(\s*req\.body\s*[,)]/, 'rota toplu politikayı çağırmıyor');
  assert.doesNotMatch(rota, /Promise\.all/, 'toplu istek yeniden sınırsız eşzamanlı işleniyor');
  assert.doesNotMatch(rota, /body\.map\(/, 'dizi rotada yeniden haritalanıyor');
  assert.match(rota, /router\.use\(mcpLimiter\)/, 'hız sınırı kaldırılmış');

  const servis = readFileSync(path.join(ROOT, 'services/mcp/server.js'), 'utf8');
  const govde = servis.slice(servis.indexOf('export async function handleHttpRpc'));
  assert.doesNotMatch(govde, /Promise\.all/, 'toplu girdiler yeniden eşzamanlı koşuyor');
});
