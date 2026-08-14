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
];

const rpcResult = (id, result) => ({ jsonrpc: '2.0', id, result });
const rpcError = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });

async function callAudit(args) {
  const raw = String(args?.url || '').trim();
  if (!raw) throw new Error('`url` parametresi gerekli.');
  const websiteUrl = /^https?:\/\//i.test(raw) ? raw : 'https://' + raw;
  /* companyName verilmezse host'tan türet. ⚠️ KURAL ORTAK DOSYADA: burada ve
     `controllers/geoController.js`te birebir aynı kopya vardı ve ikisi de aynı
     iki kusuru taşıyordu (Türkçe büyük harf: 'istanbul' → 'Istanbul'; alt alan
     adı: 'blog.acme.com' → 'Blog'). Kopyayı yorumla senkron tutmak tutmadı,
     bu yüzden tek kaynağa taşındı; saf fonksiyon, MCP'nin bağımsızlığı bozulmuyor. */
  const companyName = (args?.companyName && String(args.companyName).trim()) || deriveCompanyFromUrl(websiteUrl);
  const res = await fetch(`http://127.0.0.1:${env.PORT}/api/audit`, {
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
 */
export async function handleRpc(rpc) {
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
        instructions: 'geo_audit aracıyla bir web sitesinin yapay zekâ-hazırlığını (GEO) tarayabilirsiniz.',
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
      if (name !== 'geo_audit') return rpcError(id, -32602, `Bilinmeyen araç: ${name}`);
      try {
        const data = await callAudit(params?.arguments || {});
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

export const mcpMeta = { PROTOCOL_VERSION, SERVER, TOOLS };
export default { handleRpc, mcpMeta };
