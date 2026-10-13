/**
 * MCP tenant araçları: müşterinin KENDİ ölçülmüş verisini bir AI ajanına açar.
 *
 * `geo_audit` herkese açık ve tek seferlik bir taramadır; buradaki dört araç ise
 * tenant'ın kayıtlı ölçümlerini okur, bu yüzden KİMLİK İSTER.
 *
 * ⚠️⚠️ KİMLİK MEVCUT EDGE ANAHTARIYLA, YENİ MODEL AÇILMADI. `EdgeApiKey` zaten
 *    tenant kapsamlı, SHA-256 hash'li, iptal edilebilir ve `lastUsedAt` tutuyor
 *    (`services/edgeApiKeys.js`). İkinci bir anahtar türü açmak yeni bir Prisma
 *    modeli, yeni bir migration, panelde ikinci bir anahtar ekranı ve iptal
 *    edilmesi unutulacak ikinci bir sır demekti. Anahtar HTTP başlığında
 *    (`x-edge-key`) taşınıyor, araç argümanında DEĞİL: argümanlar ajanın
 *    konuşma geçmişine ve log'lara düşer, başlık düşmez.
 *
 * ⚠️⚠️ BU ARAÇLAR UCUZ (salt DB okuması), `geo_audit` ise dış ağa çıkan bir
 *    tarama. `pahaliIstekMi` bu yüzden yalnız `geo_audit`i sayıyor; aksi hâlde
 *    bir ajan tek istekte skorunu ve bulgularını birlikte okuyamazdı.
 *
 * ⚠️ ÖLÇÜM KÜNYESİ HER YANITTA. Skoru künyesiz vermek, bu ürünün tam olarak
 *    karşı durduğu şey: motor seti ya da model sürümü değiştiğinde iki skor
 *    kıyaslanamaz hâle geliyor (`services/citation/engineCoverage.js`).
 *    Ajan sayıyı alıp bir yere yazacaksa, hangi koşullarda ölçüldüğünü de alsın.
 */

import prisma from '../db/prisma.js';
import { verifyEdgeApiKey } from '../edgeApiKeys.js';
import { engineBreakdown, compareCommonEngines } from '../citation/engineCoverage.js';
import { sanitizeSources } from '../citation/sourceGap.js';
import { getTechnicalCrawlHistory } from '../seo/technicalCrawl.js';
import { taramaKiyasla } from '../seo/taramaKiyasi.js';

/** Tenant kapsamlı araçların ortak girdi şeması. */
const TENANT_INPUT = Object.freeze({
  type: 'object',
  properties: {
    tenantId: { type: 'string', description: 'Okami panelindeki site (tenant) kimliği.' },
  },
  required: ['tenantId'],
});

export const TENANT_TOOLS = Object.freeze([
  {
    name: 'okami_visibility',
    description:
      'Bir sitenin ölçülmüş yapay zekâ görünürlük skorunu ve ÖLÇÜM KÜNYESİNİ döndürür (hangi motorlar, sorgu başına kaç koşu, hangi model sürümleri, ölçüm tarihi). Kimlik gerektirir: x-edge-key başlığı.',
    inputSchema: TENANT_INPUT,
  },
  {
    name: 'okami_engines',
    description:
      'Görünürlüğün motor bazındaki kırılımını döndürür (yalnız GERÇEKTEN koşan motorlar) ve bir önceki ölçümle kıyaslar. Motor seti değiştiyse kıyası elma-armut saymaz, değişimi ayrıca bildirir. Kimlik gerektirir.',
    inputSchema: TENANT_INPUT,
  },
  {
    name: 'okami_citations',
    description:
      'Yapay zekâ yanıtlarında kaynak gösterilen alan adlarını ve kaç koşuda kaynak verildiğini döndürür. Kimlik gerektirir.',
    inputSchema: TENANT_INPUT,
  },
  {
    name: 'okami_findings',
    description:
      'En güncel teknik taramanın bulgularını (kırık link, yönlendirme zinciri, kopya içerik) ve bir önceki taramayla bulgu-seviyesi kıyasını döndürür: hangi bulgu düzeldi, hangisi yeni çıktı. Kimlik gerektirir.',
    inputSchema: TENANT_INPUT,
  },
]);

export const TENANT_TOOL_NAMES = Object.freeze(TENANT_TOOLS.map((t) => t.name));

/** Araç adı tenant kapsamlı mı (yani kimlik ister mi)? */
export function tenantAraciMi(name) {
  return TENANT_TOOL_NAMES.includes(name);
}

/** Araç çağrısını kimlikle kapıdan geçirir. Başarısızsa konuşma diliyle sebep döner. */
async function kapi(args, auth) {
  const tenantId = String(args?.tenantId || '').trim();
  if (!tenantId) {
    return { ok: false, mesaj: '`tenantId` parametresi gerekli (Okami panelinde Kurulum ekranında yazılı).' };
  }
  const rawKey = String(auth?.rawKey || '').trim();
  if (!rawKey) {
    return {
      ok: false,
      mesaj: 'Kimlik gerekli: isteğe `x-edge-key` başlığıyla Okami edge anahtarınızı ekleyin (panel → Kurulum → Edge anahtarı).',
    };
  }
  const sonuc = await verifyEdgeApiKey(tenantId, rawKey);
  if (!sonuc.ok) return { ok: false, mesaj: sonuc.message };
  return { ok: true, tenantId };
}

/** En güncel iki ölçüm (kıyas için). */
async function sonOlcumler(tenantId, take = 2) {
  return prisma.citationMetric.findMany({
    where: { tenantId },
    orderBy: { scannedAt: 'desc' },
    take,
  });
}

/**
 * Ölçüm künyesi: skorun hangi koşullarda üretildiği.
 * ⚠️ `protokolSurumu === 0` = künyesiz eski kayıt. Bunu gizlemek yerine açıkça
 *    söylüyoruz; ajan "bu skor hangi motorlarla alındı" sorusuna "bilinmiyor"
 *    cevabını alabilmeli.
 */
function kunye(metric) {
  if (!metric) return null;
  const p = metric.protokol && typeof metric.protokol === 'object' ? metric.protokol : null;
  return {
    olcumTarihi: metric.scannedAt,
    kunyeVar: Number(metric.protokolSurumu) > 0,
    kunyeSurumu: Number(metric.protokolSurumu) || 0,
    protokol: p,
    not: Number(metric.protokolSurumu) > 0
      ? null
      : 'Bu ölçüm künyesiz (eski kayıt): hangi motor ve model sürümleriyle alındığı kayıtlı değil, başka bir ölçümle doğrudan kıyaslamayın.',
  };
}

const yanit = (text, data) => ({
  content: [{ type: 'text', text }],
  structuredContent: data,
  isError: false,
});

const hata = (mesaj) => ({ content: [{ type: 'text', text: 'Hata: ' + mesaj }], isError: true });

async function visibility(tenantId) {
  const [metric] = await sonOlcumler(tenantId, 1);
  if (!metric) {
    return yanit('Bu site için henüz kayıtlı bir görünürlük ölçümü yok.', { tenantId, score: null, olculdu: false });
  }
  const motorlar = engineBreakdown(metric);
  const data = {
    tenantId,
    score: Math.round(metric.score),
    olculdu: true,
    olculenMotorSayisi: motorlar.length,
    olcum: kunye(metric),
  };
  const satir = [
    `Görünürlük skoru: ${data.score}/100`,
    `Ölçülen motor sayısı: ${motorlar.length}`,
    `Ölçüm tarihi: ${new Date(metric.scannedAt).toISOString()}`,
  ];
  if (data.olcum?.not) satir.push(data.olcum.not);
  return yanit(satir.join('\n'), data);
}

async function engines(tenantId) {
  const metrics = await sonOlcumler(tenantId, 2);
  const [guncel, onceki] = metrics;
  if (!guncel) {
    return yanit('Bu site için henüz kayıtlı bir ölçüm yok.', { tenantId, motorlar: [], olculdu: false });
  }
  const motorlar = engineBreakdown(guncel);
  const kiyas = onceki ? compareCommonEngines(onceki, guncel) : null;
  const data = { tenantId, motorlar, kiyas, olcum: kunye(guncel) };

  const satir = motorlar.length
    ? motorlar.map((m) => `${m.label}: ${m.score}/100${m.runs ? ` (${m.runs} koşu)` : ''}`)
    : ['Gerçekten koşan motor yok (ölçüm boş).'];
  if (kiyas?.comparable) {
    satir.push(`Ortak motorlarda değişim: ${kiyas.deltaScore > 0 ? '+' : ''}${kiyas.deltaScore} puan (${kiyas.common.length} ortak motor).`);
  }
  if (kiyas?.engineSetChanged) {
    /* ⚠️ Motor seti değişimi SESSİZ GEÇİLMİYOR: ajan skor farkını tek başına
       okuyup "düştü/çıktı" diye raporlamasın. */
    const dusen = kiyas.dropped.map((d) => d.label).join(', ');
    const eklenen = kiyas.added.map((d) => d.label).join(', ');
    satir.push(`UYARI: iki ölçümün motor seti farklı${dusen ? `, düşen: ${dusen}` : ''}${eklenen ? `, eklenen: ${eklenen}` : ''}. Havuz skorlarını doğrudan kıyaslamayın.`);
  }
  return yanit(satir.join('\n'), data);
}

async function citations(tenantId) {
  const [metric] = await sonOlcumler(tenantId, 1);
  if (!metric) {
    return yanit('Bu site için henüz kayıtlı bir ölçüm yok.', { tenantId, kaynaklar: [], olculdu: false });
  }
  const runs = Array.isArray(metric.selfMentions?.runs) ? metric.selfMentions.runs : [];
  const sayac = new Map();
  let kaynakliKosu = 0;
  for (const run of runs) {
    const sources = sanitizeSources(run?.sources);
    if (sources.length) kaynakliKosu += 1;
    /* ⚠️ `sanitizeSources` zaten normalize edip `domain` garantiliyor (ve izleme
       parametrelerini atıyor); burada ikinci bir türetme yapmak, kaynak alan
       adının (`uri`) şekli değiştiğinde sessizce yanlış sayan bir yedek yol
       bırakırdı. */
    for (const s of sources) {
      if (!s.domain) continue;
      sayac.set(s.domain, (sayac.get(s.domain) || 0) + 1);
    }
  }
  const kaynaklar = [...sayac.entries()]
    .map(([domain, adet]) => ({ domain, adet }))
    .sort((a, b) => b.adet - a.adet)
    .slice(0, 50);

  const data = {
    tenantId,
    kaynaklar,
    toplamKosu: runs.length,
    kaynakGosterilenKosu: kaynakliKosu,
    olcum: kunye(metric),
  };
  const satir = [
    `Kaynak gösterilen koşu: ${kaynakliKosu}/${runs.length}`,
    ...kaynaklar.slice(0, 15).map((k) => `${k.domain}: ${k.adet}`),
  ];
  if (!kaynaklar.length) satir.push('Hiçbir koşuda kaynak alan adı yakalanmadı.');
  return yanit(satir.join('\n'), data);
}

async function findings(tenantId) {
  const history = await getTechnicalCrawlHistory(tenantId, { limit: 2 });
  if (!history.length) {
    return yanit('Bu site için henüz teknik tarama yok.', { tenantId, tarandi: false });
  }
  const guncel = history[0];
  const r = guncel.results && typeof guncel.results === 'object' ? guncel.results : {};
  const kiyas = history.length >= 2 ? taramaKiyasla(history[0], history[1]) : taramaKiyasla(null, null);

  const data = {
    tenantId,
    tarandi: true,
    taramaTarihi: guncel.checkedAt,
    sayfaTarandi: r.pagesCrawled ?? null,
    linkKontrol: r.linksChecked ?? null,
    kirikLink: Array.isArray(r.brokenLinks) ? r.brokenLinks.slice(0, 50) : [],
    yonlendirme: Array.isArray(r.redirectChains) ? r.redirectChains.slice(0, 50) : [],
    kopya: Array.isArray(r.duplicates) ? r.duplicates.slice(0, 50) : [],
    kiyas,
  };
  const satir = [
    `Tarama: ${new Date(guncel.checkedAt).toISOString()} · ${data.sayfaTarandi ?? '?'} sayfa, ${data.linkKontrol ?? '?'} link kontrol edildi`,
    `Kırık link: ${guncel.brokenCount} · Yönlendirme zinciri: ${guncel.redirectCount} · Kopya içerik: ${guncel.duplicateCount}`,
  ];
  if (kiyas.kiyaslanabilir) {
    satir.push(`Önceki taramaya göre: ${kiyas.ozet.duzelen} düzeldi, ${kiyas.ozet.yeni} yeni, ${kiyas.ozet.suren} sürüyor.`);
    if (kiyas.ozet.belirsiz) {
      satir.push(`${kiyas.ozet.belirsiz} bulgu bu taramada kontrol edilmedi, durumu bilinmiyor (düzeldi sayılmadı).`);
    }
    if (kiyas.kopyaNedeni) satir.push(kiyas.kopyaNedeni);
  } else if (kiyas.neden) {
    satir.push(kiyas.neden);
  }
  return yanit(satir.join('\n'), data);
}

const CALISTIRICI = { okami_visibility: visibility, okami_engines: engines, okami_citations: citations, okami_findings: findings };

/**
 * Tenant kapsamlı bir aracı çalıştırır.
 * @param {string} name
 * @param {object} args   tools/call arguments
 * @param {{rawKey?:string}} auth  taşıma katmanından gelen kimlik (x-edge-key)
 */
export async function tenantAraciCalistir(name, args, auth) {
  const calistirici = CALISTIRICI[name];
  if (!calistirici) return hata(`Bilinmeyen araç: ${name}`);
  const kapiSonuc = await kapi(args, auth);
  if (!kapiSonuc.ok) return hata(kapiSonuc.mesaj);
  try {
    return await calistirici(kapiSonuc.tenantId);
  } catch (e) {
    return hata(e.message);
  }
}

export default { TENANT_TOOLS, TENANT_TOOL_NAMES, tenantAraciMi, tenantAraciCalistir };
