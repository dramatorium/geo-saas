/**
 * Agent Analytics — crawl → atıf korelasyonu (rakip boşluğu #3, Profound benzeri).
 *
 * İki mevcut veriyi birleştirir: AI tarayıcısı SENİ TARIYOR mu (AiCrawlHit) × o motor
 * SENİ ALINTILIYOR mu (citation byEngine). Tek başına anlamlı olmayan iki sinyal birlikte
 * aksiyon üretir:
 *   - tarıyor + alıntılıyor  → ideal
 *   - tarıyor, alıntılamıyor → FIRSAT: görüyor ama seçmiyor → içerik/otorite güçlendir
 *   - alıntılıyor, tarama yok → muhtemelen cache/beacon boşluğu (bilgi; UA taklit edilebilir)
 *   - ne tarıyor ne alıntılıyor → görünmez
 *
 * DÜRÜSTLÜK: tarayıcı UA "beyandır"; tarama görünmemesi cache/beacon kaynaklı olabilir
 * (kesin değil). SAF: ağsız, DB'siz → kolay test.
 */

// Citation motoru → onu besleyen AI tarayıcı bot token'ları.
const ENGINE_BOTS = {
  openai: ['gptbot', 'oai-searchbot', 'chatgpt-user'],
  claude: ['claudebot', 'claude-user', 'claude-web', 'anthropic-ai'],
  perplexity: ['perplexitybot', 'perplexity-user'],
  gemini: ['google-extended'],
  ai_overview: ['google-extended'],
  ai_mode: ['google-extended'],
};
const ENGINE_LABEL = {
  openai: 'ChatGPT', claude: 'Claude', perplexity: 'Perplexity',
  gemini: 'Gemini', ai_overview: 'Google AI Overviews', ai_mode: 'Google AI Mode',
};

function norm(value) {
  return String(value || '').toLowerCase().trim();
}

/**
 * @param {Array<{bot,count}>} crawlByBot  getAiCrawlSummary().byBot
 * @param {Object<string,{visibilityRate?:number,score?:number}>} citationByEngine  metric.selfMentions.byEngine
 * @returns {{rows:Array, summary:{cited,opportunity,cacheGap,absent}, topOpportunity}}
 */
export function correlateCrawlToCitation(crawlByBot, citationByEngine) {
  const crawlCounts = new Map();
  for (const b of Array.isArray(crawlByBot) ? crawlByBot : []) {
    crawlCounts.set(norm(b?.bot), Number(b?.count) || 0);
  }
  const byEngine = citationByEngine && typeof citationByEngine === 'object' ? citationByEngine : {};

  const rows = [];
  const seen = new Set();
  for (const [engine, bots] of Object.entries(ENGINE_BOTS)) {
    // Yalnız ölçtüğümüz motorlar (byEngine'de varsa) — yoksa atıf bilinmiyor, kıyas yapma.
    if (!(engine in byEngine)) continue;
    const crawlCount = bots.reduce((s, bot) => s + (crawlCounts.get(bot) || 0), 0);
    const crawled = crawlCount > 0;
    const stat = byEngine[engine] || {};
    const cited = (Number(stat.visibilityRate) || 0) > 0 || (Number(stat.score) || 0) > 0;
    let status;
    if (crawled && cited) status = 'cited';
    else if (crawled && !cited) status = 'crawled_not_cited';
    else if (!crawled && cited) status = 'cited_not_crawled';
    else status = 'absent';
    rows.push({
      engine,
      label: ENGINE_LABEL[engine] || engine,
      crawled,
      crawlCount,
      cited,
      visibilityPct: Math.round((Number(stat.visibilityRate) || 0) * 100),
      status,
    });
    seen.add(engine);
  }

  const summary = {
    cited: rows.filter((r) => r.status === 'cited').length,
    opportunity: rows.filter((r) => r.status === 'crawled_not_cited').length,
    cacheGap: rows.filter((r) => r.status === 'cited_not_crawled').length,
    absent: rows.filter((r) => r.status === 'absent').length,
  };
  // En değerli aksiyon: tarıyor ama alıntılamıyor (görüyor, seçmiyor).
  const topOpportunity = rows.find((r) => r.status === 'crawled_not_cited') || null;
  return { rows, summary, topOpportunity, measuredEngines: rows.length };
}

export default { correlateCrawlToCitation };
