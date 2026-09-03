/**
 * Discovery Engine — otomatik rakip keşfi (Türkiye-pazarı duyarlı).
 *
 * Gemini'yi (Google Search grounding açık) kullanarak bir işletmenin sektör
 * anahtar kelimelerine + lokasyonuna göre ilk 3 doğrudan rakibini bulur ve
 * temiz bir URL listesi döndürür. Onboarding sırasında tetiklenir.
 */

import { generate } from '../llm/generate.js';
import { promptKunyesi } from '../llm/promptKaydi.js';
import logger from '../logger.js';

/** Türkiye'nin büyük şehirleri — anahtar kelimelerden lokasyon tespiti için. */
const TR_CITIES = [
  'istanbul', 'ankara', 'izmir', 'bursa', 'antalya', 'adana', 'konya', 'gaziantep',
  'mersin', 'diyarbakır', 'kayseri', 'eskişehir', 'samsun', 'denizli', 'trabzon',
  'rize', 'ordu', 'sakarya', 'kocaeli', 'malatya', 'erzurum', 'van', 'aydın',
  'balıkesir', 'manisa', 'muğla', 'tekirdağ', 'hatay', 'şanlıurfa', 'kahramanmaraş',
];

function domainOf(url) {
  try {
    const u = /^https?:\/\//i.test(url) ? url : `https://${url}`;
    return new URL(u).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function normalizeUrl(input) {
  let s = String(input || '').trim();
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    return `${u.protocol}//${u.hostname}`;
  } catch {
    return '';
  }
}

/** Anahtar kelimelerden Türkçe şehir tespit eder; yoksa "Türkiye". */
export function detectLocation(keywords = []) {
  const text = (Array.isArray(keywords) ? keywords.join(' ') : String(keywords || '')).toLowerCase();
  const hit = TR_CITIES.find((c) => text.includes(c));
  return hit ? hit.charAt(0).toLocaleUpperCase('tr') + hit.slice(1) : 'Türkiye';
}

/**
 * İlk 3 rakibi keşfeder.
 * @param {{ keywords?:string[], location?:string, clientUrl?:string }} args
 * @returns {Promise<Array<{name:string,url:string}>>}
 */
export async function discoverCompetitors({ keywords = [], location, clientUrl } = {}) {
  const loc = location || detectLocation(keywords);
  const kw = (Array.isArray(keywords) ? keywords : []).filter(Boolean).slice(0, 6).join(', ') || 'genel iş';
  const clientDomain = domainOf(clientUrl);

  const prompt = [
    `"${kw}" anahtar kelimeleriyle ${loc} bölgesinde faaliyet gösteren, güçlü online varlığa sahip ilk 3 DOĞRUDAN rakip işletmeyi bul.`,
    'Yalnızca aşağıdaki formatta GEÇERLİ JSON döndür, başka hiçbir açıklama veya metin yazma:',
    '[{"name":"İşletme Adı","url":"https://site.com"}]',
    `Kurallar: gerçek ve erişilebilir Türkçe web siteleri ver; "${clientDomain}" alan adını listeden HARİÇ tut; en fazla 3 sonuç.`,
  ].join('\n');

  let answer = '';
  let sources = [];
  try {
    ({ answer, sources } = await generate(prompt, { locale: 'tr', grounding: true, kunye: promptKunyesi('rakip-kesfi') }));
  } catch (err) {
    logger.warn('[discovery] Gemini sorgusu başarısız', { error: err.message });
    return [];
  }

  // 1) Cevap metninden JSON dizisini çıkar.
  let parsed = [];
  const match = answer.match(/\[[\s\S]*\]/);
  if (match) {
    try {
      parsed = JSON.parse(match[0]);
    } catch {
      /* aşağıdaki grounding fallback'ine düş */
    }
  }

  // 2) Fallback: grounding kaynak domainlerinden üret.
  if (!Array.isArray(parsed) || parsed.length === 0) {
    parsed = (sources || []).map((s) => ({
      name: s.title || domainOf(s.uri),
      url: s.title && s.title.includes('.') ? `https://${s.title}` : s.uri,
    }));
  }

  const seen = new Set();
  const out = [];
  for (const item of parsed) {
    const url = normalizeUrl(item?.url || item?.URL || '');
    const d = domainOf(url);
    if (!url || !d) continue;
    if (clientDomain && d === clientDomain) continue;
    if (seen.has(d)) continue;
    seen.add(d);
    out.push({ name: String(item?.name || d).slice(0, 120), url });
    if (out.length >= 3) break;
  }

  logger.info(`[discovery] ${out.length} rakip bulundu (${loc})`, { competitors: out.map((c) => c.url) });
  return out;
}

export default { discoverCompetitors, detectLocation };
