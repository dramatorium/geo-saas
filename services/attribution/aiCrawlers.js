/**
 * AI tarayıcı (crawler) User-Agent sınıflandırıcı — SAF, bağımsız.
 *
 * Bir HTTP isteğinin User-Agent'ını tanınan AI tarayıcılarına (GPTBot, ClaudeBot,
 * PerplexityBot…) eşler. "AI motorları içeriğini topluyor" ÖNCÜ göstergesi:
 * tarama → indeksleme → atıf/trafik bu sırayla gelir.
 *
 * DÜRÜSTLÜK:
 *  - User-Agent TAKLİT EDİLEBİLİR → bu bir "beyan", kesin kanıt değil. Sağlamlaştırma
 *    için IP/reverse-DNS doğrulaması ileride eklenebilir (operatörler CIDR yayınlar).
 *  - Google-Extended ve Applebot-Extended esasen robots.txt TOKEN'larıdır (Googlebot/
 *    Applebot ile taranır), ayrı UA değildir → çoğu zaman UA'dan gözlenemez. Token UA'da
 *    görünürse yakalarız; genel Googlebot'u AI tarayıcısı SAYMAYIZ (yanlış pozitif olmasın).
 *
 * category: 'user' = kullanıcının AI'a sorması üzerine ANLIK çekim (en güçlü öncü
 * sinyal) · 'search' = canlı arama/cevap indeksi · 'training' = eğitim/genel tarama.
 */

const CRAWLER_RULES = [
  // OpenAI
  { bot: 'gptbot', label: 'GPTBot', operator: 'OpenAI', category: 'training', tokens: ['gptbot'] },
  { bot: 'oai-searchbot', label: 'OAI-SearchBot', operator: 'OpenAI', category: 'search', tokens: ['oai-searchbot'] },
  { bot: 'chatgpt-user', label: 'ChatGPT-User', operator: 'OpenAI', category: 'user', tokens: ['chatgpt-user'] },
  // Anthropic
  { bot: 'claudebot', label: 'ClaudeBot', operator: 'Anthropic', category: 'training', tokens: ['claudebot'] },
  { bot: 'claude-user', label: 'Claude-User', operator: 'Anthropic', category: 'user', tokens: ['claude-user', 'claude-web'] },
  { bot: 'anthropic-ai', label: 'anthropic-ai', operator: 'Anthropic', category: 'training', tokens: ['anthropic-ai'] },
  // Perplexity
  { bot: 'perplexitybot', label: 'PerplexityBot', operator: 'Perplexity', category: 'search', tokens: ['perplexitybot'] },
  { bot: 'perplexity-user', label: 'Perplexity-User', operator: 'Perplexity', category: 'user', tokens: ['perplexity-user'] },
  // Google / Apple (robots token; UA'da görünürse)
  { bot: 'google-extended', label: 'Google-Extended', operator: 'Google', category: 'training', tokens: ['google-extended'] },
  { bot: 'applebot-extended', label: 'Applebot-Extended', operator: 'Apple', category: 'training', tokens: ['applebot-extended'] },
  // Meta AI
  { bot: 'meta-externalagent', label: 'Meta-ExternalAgent', operator: 'Meta', category: 'training', tokens: ['meta-externalagent', 'facebookbot'] },
  // Diğer LLM besleyen tarayıcılar
  { bot: 'bytespider', label: 'Bytespider', operator: 'ByteDance', category: 'training', tokens: ['bytespider'] },
  { bot: 'ccbot', label: 'CCBot', operator: 'Common Crawl', category: 'training', tokens: ['ccbot'] },
  { bot: 'amazonbot', label: 'Amazonbot', operator: 'Amazon', category: 'training', tokens: ['amazonbot'] },
  { bot: 'youbot', label: 'YouBot', operator: 'You.com', category: 'search', tokens: ['youbot'] },
  { bot: 'cohere-ai', label: 'cohere-ai', operator: 'Cohere', category: 'training', tokens: ['cohere-ai', 'cohere-training-data-crawler'] },
  { bot: 'diffbot', label: 'Diffbot', operator: 'Diffbot', category: 'training', tokens: ['diffbot'] },
];

const CRAWLER_META = CRAWLER_RULES.reduce((acc, rule) => {
  acc[rule.bot] = { label: rule.label, operator: rule.operator, category: rule.category };
  return acc;
}, {});

export function crawlerMeta(bot) {
  return CRAWLER_META[bot] || { label: bot, operator: 'Bilinmiyor', category: 'training' };
}

export function crawlerLabel(bot) {
  return crawlerMeta(bot).label;
}

/**
 * User-Agent'ı bilinen bir AI tarayıcısına eşler.
 * @param {string} userAgent ham User-Agent başlığı
 * @returns {{bot:string,label:string,operator:string,category:string}|null} AI değilse null
 */
export function classifyAiCrawler(userAgent) {
  if (!userAgent || typeof userAgent !== 'string') return null;
  const ua = userAgent.toLowerCase();
  for (const rule of CRAWLER_RULES) {
    if (rule.tokens.some((token) => ua.includes(token))) {
      return { bot: rule.bot, label: rule.label, operator: rule.operator, category: rule.category };
    }
  }
  return null;
}

export default { classifyAiCrawler, crawlerMeta, crawlerLabel, CRAWLER_META };
