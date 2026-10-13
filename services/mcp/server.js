/**
 * Minimal, stateless MCP (Model Context Protocol) sunucusu: "agentic web" (Web 4.0)
 * yüzeyi. AI asistanları (ChatGPT/Claude bağlayıcıları) Okami'yi bir ARAÇ olarak
 * çağırabilir: `geo_audit` bir web sitesinin yapay zekâ-hazırlığını tarar.
 *
 * Streamable HTTP üzerinden JSON-RPC 2.0; SSE akışı YOK (durumsuz, request/response).
 * Çekirdek metotlar: initialize · tools/list · tools/call · ping. tools/call mevcut
 * /api/audit'i iç HTTP ile yeniden kullanır (denetlenmiş controller'ı refactor etmeden).
 */

import env from '../../config/env.js';
import { deriveCompanyFromUrl } from '../companyName.js';
import { TENANT_TOOLS, tenantAraciMi, tenantAraciCalistir } from './tenantTools.js';

const PROTOCOL_VERSION = '2025-06-18';
const SERVER = { name: 'geo-saas', title: 'Okami', version: '1.0.0' };

const TOOLS = [
  {
    name: 'geo_audit',
    description:
      'Bir web sitesinin yapay zekâ motorlarına (GEO / Generative Engine Optimization) teknik hazırlığını tarar; 0-100 hazırlık skoru, schema/okunabilirlik/içerik-netliği KPI\'ları ve on-page SEO denetimi döndürür. Yalnız herkese açık sayfayı analiz eder, hiçbir şey kaydetmez.',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Taranacak web sitesi adresi (örn. example.com veya https://example.com).' },
        companyName: { type: 'string', description: 'İşletme adı (opsiyonel; rapor başlığı için).' },
      },
      required: ['url'],
    },
  },
  /* Tenant kapsamlı araçlar (kimlikli). ⚠️ Liste BURADA birleşiyor ama tanımlar
     `tenantTools.js`te: o dosya DB'ye dokunuyor, bu dosya ise `geo_audit` için
     saf kalmak zorunda (toplu-istek politikası ağsız test ediliyor). */
  ...TENANT_TOOLS,
];

const rpcResult = (id, result) => ({ jsonrpc: '2.0', id, result });
const rpcError = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });

/* ⚠️ `fetchFn` ENJEKTE EDİLEBİLİR, yalnız testler için. Bu çağrı gerçek bir
   HTTP turu açıyor (127.0.0.1/api/audit) ve o uç dış ağa çıkıyor; enjeksiyon
   olmadan "toplu istek kaç tarama açtı" sorusu ancak canlı ağla ölçülebilirdi.
   Varsayılan davranış birebir aynı. */
async function callAudit(args, fetchFn = fetch) {
  const raw = String(args?.url || '').trim();
  if (!raw) throw new Error('`url` parametresi gerekli.');
  const websiteUrl = /^https?:\/\//i.test(raw) ? raw : 'https://' + raw;
  /* companyName verilmezse host'tan türet. ⚠️ KURAL ORTAK DOSYADA: burada ve
     `controllers/geoController.js`te birebir aynı kopya vardı ve ikisi de aynı
     iki kusuru taşıyordu (Türkçe büyük harf: 'istanbul' → 'Istanbul'; alt alan
     adı: 'blog.acme.com' → 'Blog'). Kopyayı yorumla senkron tutmak tutmadı,
     bu yüzden tek kaynağa taşındı; saf fonksiyon, MCP'nin bağımsızlığı bozulmuyor. */
  const companyName = (args?.companyName && String(args.companyName).trim()) || deriveCompanyFromUrl(websiteUrl);
  const res = await fetchFn(`http://127.0.0.1:${env.PORT}/api/audit`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ websiteUrl, companyName, industryKeywords: [], share: false }),
  });
  const data = await res.json();
  if (!res.ok || data.error) throw new Error(data.message || `Tarama başarısız (${res.status}).`);
  return data;
}

function summarize(d) {
  const r = d.report || {};
  const lines = [`URL: ${r.url || ''}`];
  lines.push(d.fetched ? `AI hazırlık skoru: ${r.globalScore}/100 (not ${r.grade})` : `Sayfaya erişilemedi: ${d.note || ''}`);
  if (r.kpis) lines.push(`Schema derinliği: ${r.kpis.jsonLdSchemaDepth} · AI-okunabilirlik: ${r.kpis.llmScannabilityIndex} · İçerik netliği: ${r.kpis.semanticFluffDensity}`);
  if (d.seo && typeof d.seo.score === 'number') lines.push(`On-page SEO: ${Math.round(d.seo.score)}/100`);
  lines.push('Not: Bu TEKNİK hazırlık skorudur; gerçek AI görünürlüğü ücretsiz hesapla ölçülür.');
  return lines.join('\n');
}

/**
 * Tek bir JSON-RPC isteğini işler. Bildirim ise (id yok) null döner (yanıt yazılmaz).
 *
 * @param {object} rpc
 * @param {{fetchFn?: Function}} [opts]  yalnız test enjeksiyonu için
 */
export async function handleRpc(rpc, opts = {}) {
  if (!rpc || rpc.jsonrpc !== '2.0' || typeof rpc.method !== 'string') {
    return rpcError(rpc?.id ?? null, -32600, 'Invalid Request');
  }
  const { id, method, params } = rpc;
  const isNotification = id === undefined;

  switch (method) {
    case 'initialize':
      return rpcResult(id, {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER,
        instructions: 'geo_audit aracıyla herhangi bir web sitesinin yapay zekâ-hazırlığını (GEO) tarayabilirsiniz. okami_* araçları kendi sitenizin ÖLÇÜLMÜŞ verisini okur ve kimlik ister: isteğe `x-edge-key` başlığıyla Okami edge anahtarınızı ekleyin.',
      });
    case 'notifications/initialized':
    case 'notifications/cancelled':
      return null;
    case 'ping':
      return rpcResult(id, {});
    case 'tools/list':
      return rpcResult(id, { tools: TOOLS });
    case 'tools/call': {
      if (isNotification) return null;
      const name = params?.name;
      /* ⚠️ Tenant araçları kimliği `opts.auth`tan alıyor (taşıma katmanı başlığı
         oraya koyuyor), ARGÜMANDAN DEĞİL: argüman ajanın geçmişine ve log'lara
         düşer. Kapı `tenantTools.js` içinde, bu switch yalnız yönlendiriyor. */
      if (tenantAraciMi(name)) {
        return rpcResult(id, await tenantAraciCalistir(name, params?.arguments || {}, opts.auth || {}));
      }
      if (name !== 'geo_audit') return rpcError(id, -32602, `Bilinmeyen araç: ${name}`);
      try {
        const data = await callAudit(params?.arguments || {}, opts.fetchFn || fetch);
        return rpcResult(id, { content: [{ type: 'text', text: summarize(data) }], structuredContent: data, isError: false });
      } catch (e) {
        return rpcResult(id, { content: [{ type: 'text', text: 'Hata: ' + e.message }], isError: true });
      }
    }
    default:
      if (isNotification) return null;
      return rpcError(id, -32601, `Method not found: ${method}`);
  }
}

/* ═══════════════ TOPLU (BATCH) İSTEK POLİTİKASI ═══════════════
 *
 * ⚠️⚠️ ÖLÇÜLEN AÇIK (08-19). Gövde bir DİZİ ise her girdi ayrı bir JSON-RPC
 *    isteğidir ve eski kod hepsini `Promise.all(body.map(handleRpc))` ile AYNI
 *    ANDA çalıştırıyordu. Dizi uzunluğunda tavan yoktu. Ölçüm: tek bir
 *    `tools/call` girdisi ~108 bayt, `express.json({limit:'1mb'})` altında bir
 *    gövdeye ~9.600 girdi sığıyor. Her `tools/call` içeriden
 *    `127.0.0.1/api/audit`e ayrı bir HTTP turu açtığı için TEK istek ~9.600
 *    eşzamanlı iç istek doğuruyordu. `mcpLimiter` bunu 1 sayıyor; dakikada
 *    izin verilen 10 istek ~96.000 iç isteğe dönüşüyordu, yani kova ~9.600 kat
 *    deliniyordu. İç çağrı `127.0.0.1`den geldiği için `/api/audit`in IP
 *    anahtarlı kovası da (apiWriteLimiter, 20/dk) tek kovaya toplanıyor ve
 *    landing'in public tarama formu herkes için aç kalıyordu.
 *
 * ⚠️⚠️ MALİYET İSTEĞE SABİTLENDİ, SAYAÇ ELLE ARTIRILMADI. Doğru çözüm "her
 *    girdiyi sınırlayıcıya ayrı saydırmak"; `express-rate-limit` 7.5 aynı
 *    isteği ikinci kez saydırmayı `ERR_ERL_DOUBLE_COUNT` doğrulamasıyla
 *    reddediyor (kaynakta okundu: `dist/index.mjs`, `doubleCount`), üstelik
 *    `middleware/rateLimiters.js` bu turda dokunulmazdı. Aynı sonucu ters
 *    yönden aldık: kova zaten istek başına 1 sayıyor, o hâlde BİR İSTEKTE
 *    EN FAZLA BİR PAHALI GİRDİ olsun. Böylece "10/dk" yeniden tam olarak
 *    yazıldığı şeyi ifade ediyor: dakikada 10 tarama.
 *
 * ⚠️ TAVAN NEDEN 20. İlan ettiğimiz protokol revizyonu (2025-06-18) JSON-RPC
 *    batching desteğini KALDIRDI, yani sözleşmeye uyan bir istemcinin toplu
 *    göndermesi gerekmiyor. Eski (2025-03-26) istemciler için kabul etmeye
 *    devam ediyoruz; oradaki en büyük makul toplu istek el sıkışma artı birkaç
 *    ucuz çağrı, yani 2-3 girdi. 20 bunun ~10 katı ve hâlâ sınırlı. Tavanı
 *    1'e indirmek batching'i tamamen kapatırdı; bu uç dış ajanlara bilerek
 *    public sunuluyor, gereksiz sertlik entegrasyonu kırar.
 *
 * ⚠️ UCUZ METOTLAR AYNI MALİYETLE SAYILMIYOR. `initialize`, `tools/list`,
 *    `ping` ve bildirimler saf/ağsız; onları tarama gibi saymak el sıkışmayı
 *    bile bölmek zorunda bırakırdı. Pahalı olan tek metot `tools/call`, ve
 *    yalnız BİLDİRİM OLMAYAN hâli: id'siz `tools/call` `handleRpc` içinde
 *    zaten taramaya hiç girmeden null dönüyor.
 */
export const MCP_SINIRLARI = Object.freeze({
  /** Bir toplu gövdedeki en fazla girdi sayısı. */
  MAKS_TOPLU_GIRDI: 20,
  /** Bir HTTP isteğinde çalıştırılacak en fazla PAHALI girdi (tarama). */
  MAKS_PAHALI_GIRDI: 1,
});

/**
 * Bu girdi gerçekten tarama açar mı? (Kapı `handleRpc` ile birebir aynı.)
 *
 * ⚠️⚠️ YALNIZ `geo_audit` PAHALI (10-13'te daraltıldı). Eskiden HER `tools/call`
 *    pahalı sayılıyordu, çünkü tek araç vardı ve o araç dış ağa çıkan bir tarama
 *    açıyordu. Tenant araçları (`okami_*`) salt DB okuması; onları da tarama
 *    saymak, bir ajanın tek istekte skorunu ve bulgularını birlikte okumasını
 *    engellerdi. Kovanın koruduğu şey değişmedi: dakikada en fazla 10 istek,
 *    her istekte en fazla 1 TARAMA.
 */
export function pahaliIstekMi(rpc) {
  return Boolean(
    rpc
    && rpc.jsonrpc === '2.0'
    && rpc.method === 'tools/call'
    && rpc.id !== undefined
    && rpc.params?.name === 'geo_audit',
  );
}

/**
 * HTTP gövdesini (tekil ya da toplu) işler ve taşıma katmanının yazacağı
 * durum kodunu da döndürür.
 *
 * ⚠️ Politika ROTADA DEĞİL BURADA: rota bir Express router, ağsız test etmek
 *    için sınırlayıcı ve Redis bağlantısı sürüklüyor. Buradaki saf fonksiyon
 *    doğrudan ölçülebiliyor (`test/mcp-toplu-istek.test.js`).
 *
 * @returns {Promise<{status:number, body:(object|Array|null)}>} body null ise gövde yazılmaz
 */
export async function handleHttpRpc(body, opts = {}) {
  if (!Array.isArray(body)) {
    const out = await handleRpc(body, opts);
    return out ? { status: 200, body: out } : { status: 202, body: null };
  }

  if (body.length === 0) {
    // JSON-RPC 2.0: boş dizi geçersiz istektir (tek bir hata nesnesiyle yanıtlanır).
    return { status: 400, body: rpcError(null, -32600, 'Boş toplu istek.') };
  }

  if (body.length > MCP_SINIRLARI.MAKS_TOPLU_GIRDI) {
    return {
      status: 413,
      body: rpcError(
        null,
        -32600,
        `Toplu istek en fazla ${MCP_SINIRLARI.MAKS_TOPLU_GIRDI} girdi taşıyabilir (${body.length} geldi). Ayrı isteklere bölün.`,
      ),
    };
  }

  const out = [];
  let pahaliSayac = 0;

  /* ⚠️ SIRAYLA. Bu ucun asıl deliği, dizinin TAMAMINI aynı anda başlatan eski
     yoldu: N girdi N eşzamanlı iç tarama demekti. Pahalı girdi artık en fazla
     1 olduğu için havuzlu bir eşzamanlılık ölçülebilir bir şey kazandırmıyor
     (kalan metotlar saf ve ağsız), sırayla işlemek ise üst sınırı kesin
     yapıyor. Yukarıdaki başlıkta hangi çağrının kaldırıldığı yazılı. */
  for (const girdi of body) {
    if (pahaliIstekMi(girdi)) {
      pahaliSayac += 1;
      if (pahaliSayac > MCP_SINIRLARI.MAKS_PAHALI_GIRDI) {
        /* ⚠️ TARAMA ÇALIŞTIRILMADAN reddediliyor. Yanıt bir JSON-RPC HATASI,
           `isError: true` taşıyan bir araç sonucu DEĞİL: ikincisi "tarama
           koştu ve başarısız oldu" demek olurdu, oysa tarama hiç açılmadı.
           Ajan bu mesajı okuyup girdiyi ayrı bir istek olarak yollayabilir ve
           o istek kendi kova hakkını harcar. */
        out.push(rpcError(
          girdi.id,
          -32000,
          `Tek HTTP isteğinde en fazla ${MCP_SINIRLARI.MAKS_PAHALI_GIRDI} tarama çalıştırılır; bu çağrıyı ayrı bir istek olarak gönderin.`,
        ));
        continue;
      }
    }
    const sonuc = await handleRpc(girdi, opts);
    if (sonuc) out.push(sonuc);
  }

  // Yalnız bildirimlerden oluşan toplu istek: yanıt gövdesi yok.
  return out.length ? { status: 200, body: out } : { status: 202, body: null };
}

export const mcpMeta = { PROTOCOL_VERSION, SERVER, TOOLS };
export default { handleRpc, handleHttpRpc, pahaliIstekMi, MCP_SINIRLARI, mcpMeta };
