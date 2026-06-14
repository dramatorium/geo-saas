/**
 * AI motoru yönlendiren (referrer) sınıflandırıcı — SAF, bağımsız.
 *
 * Gelen bir HTTP isteğinin Referer'ını tanınan AI motorlarına (ChatGPT,
 * Perplexity, Gemini…) eşler. "GEO gelir getiriyor mu?" sorusunun atıf verisi.
 *
 * DÜRÜSTLÜK KURALI: yalnız host'tan KESİN ayırt edilebilen motorlar sayılır.
 * Google AI Overviews (referrer: google.com) ve Bing Copilot (bing.com) organik
 * aramadan host bazında ayrılamaz → yanlış pozitif yaratmamak için SAYILMAZ
 * (bkz. CONTEXT honest-gaps). İleride utm_source işaretiyle genişletilebilir.
 */

// host (veya alt-domain) → kanonik motor. Eşleşme: tam host VEYA `.host` son eki.
const ENGINE_RULES = [
  { engine: 'chatgpt', label: 'ChatGPT', hosts: ['chatgpt.com', 'chat.openai.com'] },
  { engine: 'perplexity', label: 'Perplexity', hosts: ['perplexity.ai'] },
  { engine: 'gemini', label: 'Gemini', hosts: ['gemini.google.com'] },
  { engine: 'claude', label: 'Claude', hosts: ['claude.ai'] },
  { engine: 'copilot', label: 'Microsoft Copilot', hosts: ['copilot.microsoft.com'] },
  { engine: 'deepseek', label: 'DeepSeek', hosts: ['chat.deepseek.com'] },
  { engine: 'mistral', label: 'Le Chat', hosts: ['chat.mistral.ai'] },
  { engine: 'grok', label: 'Grok', hosts: ['grok.com'] },
  { engine: 'meta', label: 'Meta AI', hosts: ['meta.ai'] },
  { engine: 'you', label: 'You.com', hosts: ['you.com'] },
  { engine: 'poe', label: 'Poe', hosts: ['poe.com'] },
];

export const AI_ENGINE_LABELS = ENGINE_RULES.reduce((acc, rule) => {
  acc[rule.engine] = rule.label;
  return acc;
}, {});

export function engineLabel(engine) {
  return AI_ENGINE_LABELS[engine] || engine;
}

/** Host veya tam URL'den küçük-harf hostname çıkarır. Başarısızsa ''. */
export function normalizeReferrerHost(input) {
  if (!input || typeof input !== 'string') return '';
  let value = input.trim();
  if (!value) return '';
  try {
    if (!value.includes('://')) value = `https://${value}`;
    const { hostname } = new URL(value);
    return hostname.toLowerCase().replace(/\.$/, '');
  } catch {
    return '';
  }
}

function hostMatches(host, ruleHost) {
  return host === ruleHost || host.endsWith(`.${ruleHost}`);
}

/**
 * Referrer'ı bir AI motoruna eşler.
 * @param {string} input host veya tam referrer URL
 * @returns {{engine:string,label:string,host:string}|null} AI değilse null
 */
export function classifyAiReferrer(input) {
  const host = normalizeReferrerHost(input);
  if (!host) return null;
  for (const rule of ENGINE_RULES) {
    if (rule.hosts.some((ruleHost) => hostMatches(host, ruleHost))) {
      return { engine: rule.engine, label: rule.label, host };
    }
  }
  return null;
}

export default { classifyAiReferrer, normalizeReferrerHost, engineLabel, AI_ENGINE_LABELS };
