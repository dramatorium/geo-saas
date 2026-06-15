/**
 * Eğitim-botu & Pay-Per-Crawl advisory (G5) — veri-odaklı.
 *
 * Crawl verisinden EĞİTİM amaçlı botları (GPTBot/CCBot/Google-Extended…) tespit edip
 * site sahibine dürüst 3 seçenek sunar: izin ver (AI görünürlüğü için iyi) / robots ile
 * engelle / Cloudflare Pay Per Crawl (HTTP 402) ile eğitim taramasından gelir al.
 *
 * DÜRÜSTLÜK: körü körüne "engelle" demez — eğitim taraması gelecekteki AI görünürlüğüne
 * KATKI da sağlayabilir; tradeoff açıkça sunulur. SAF: ağsız, DB'siz → kolay test.
 */

/**
 * @param {Array<{bot,label,operator,category,count}>} crawlByBot  getAiCrawlSummary().byBot
 * @returns {{hasTraining, trainingBots, totalTrainingHits, operators, options}}
 */
export function buildCrawlerAdvisory(crawlByBot) {
  const training = (Array.isArray(crawlByBot) ? crawlByBot : [])
    .filter((b) => b && b.category === 'training' && (Number(b.count) || 0) > 0)
    .map((b) => ({ bot: b.bot, label: b.label || b.bot, operator: b.operator || '', count: Number(b.count) || 0 }))
    .sort((a, b) => b.count - a.count);

  if (!training.length) {
    return { hasTraining: false, trainingBots: [], totalTrainingHits: 0, operators: [], options: [] };
  }

  const totalTrainingHits = training.reduce((s, b) => s + b.count, 0);
  const operators = [...new Set(training.map((b) => b.operator).filter(Boolean))];

  const options = [
    { key: 'allow', label: 'İzin ver (varsayılan)', text: 'İçeriğinin AI modellerine girmesi gelecekteki görünürlük/atıf için genelde İYİdir — AI görünürlüğü hedefliyorsan engelleme.' },
    { key: 'block', label: 'Engelle (robots.txt)', text: 'İçeriğinin eğitimde kullanılmasını İSTEMİYORSAN robots.txt’te bu botlara Disallow ekle (görünürlük kaybı riskiyle).' },
    { key: 'monetize', label: 'Paraya çevir', text: 'Cloudflare Pay Per Crawl (HTTP 402) ile eğitim botlarından gelir al — yüksek-değerli içerik için.' },
  ];

  return { hasTraining: true, trainingBots: training, totalTrainingHits, operators, options };
}

export default { buildCrawlerAdvisory };
