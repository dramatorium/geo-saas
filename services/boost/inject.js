/**
 * Boost — HTML Enjeksiyon Çekirdeği
 *
 * Üretilen JSON-LD script bloğunu (ve isteğe bağlı llms.txt bağlantısını) bir
 * sayfanın <head>'ine SUNUCU TARAFINDA ekler. Bu mantık üç dağıtım kanalının
 * da ortak çekirdeğidir: proxy, edge-worker ve (kavramsal olarak) WP eklentisi.
 * Sunucu tarafı enjeksiyon, AI tarayıcılarının (JS çalıştırmasa bile) şemayı
 * ham HTML'de görmesini sağlar — GEO için kritik olan budur.
 */

/**
 * scriptBlock'u HTML'in </head>'inden hemen önce ekler. <head> yoksa <body>
 * öncesine, o da yoksa belgenin başına düşer (zarif geri çekilme).
 *
 * @param {string} html       Orijinal sayfa HTML'i.
 * @param {string} scriptBlock  Bir veya daha fazla <script type="application/ld+json"> bloğu.
 * @param {{ llmsTxtUrl?: string }} [opts]
 * @returns {string} Enjekte edilmiş HTML.
 */
export function injectIntoHead(html, scriptBlock, opts = {}) {
  const source = typeof html === 'string' ? html : '';
  const llmsLink = opts.llmsTxtUrl
    ? `<link rel="alternate" type="text/markdown" href="${opts.llmsTxtUrl}" title="llms.txt">`
    : '';

  const injection = [
    '<!-- GEO SaaS: AI görünürlük varlıkları (otomatik enjekte) -->',
    scriptBlock,
    llmsLink,
    '<!-- /GEO SaaS -->',
  ].filter(Boolean).join('\n');

  if (/<\/head>/i.test(source)) {
    return source.replace(/<\/head>/i, `\n${injection}\n</head>`);
  }
  if (/<body[^>]*>/i.test(source)) {
    return source.replace(/(<body[^>]*>)/i, `${injection}\n$1`);
  }
  return `${injection}\n${source}`;
}

export default { injectIntoHead };
