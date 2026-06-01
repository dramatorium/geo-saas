/**
 * Citation Engine — Tespit (v0 prototype)
 *
 * Bir AI cevabı + kaynak listesi verildiğinde, markanın:
 *   - cited     : domaini kaynaklar arasında geçiyor mu? (en güçlü sinyal)
 *   - mentioned : adı/takma adı cevap metninde geçiyor mu?
 *   - competitorsFound : hangi rakip markalar geçmiş?
 * sorularını deterministik olarak yanıtlar. Türkçe için özel normalizasyon:
 * tr-TR küçük harf (İ→i, I→ı) + ekler/noktalama temizliği.
 *
 * v0 sınırı: anılma eşleşmesi alt-dize bazlı (örn. "Acme'nin" → "acme" yakalanır
 * ama "Acmexyz" yanlış pozitif olabilir). v1'de kelime sınırı + LLM doğrulama.
 */

/** Türkçe-duyarlı normalizasyon: küçük harf + sadece harf/rakam/boşluk/nokta. */
function normalizeTr(value) {
  return String(value || '')
    .toLocaleLowerCase('tr-TR')
    .replace(/[^\p{L}\p{N}\s.]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Bir metin/URL içinden ilk alan adını ayıklar (www. atılır). */
function domainOf(text) {
  const match = String(text || '').match(/([a-z0-9-]+\.)+[a-z]{2,}/i);
  return match ? match[0].toLowerCase().replace(/^www\./, '') : '';
}

/**
 * Markanın bir cevapta görünürlüğünü tespit eder.
 * @param {object} args
 * @param {string} args.answer
 * @param {Array<{uri:string,title:string}>} [args.sources]
 * @param {{ name:string, domain?:string, aliases?:string[], competitors?:string[] }} args.brand
 * @returns {{ cited:boolean, mentioned:boolean, competitorsFound:string[] }}
 */
export function detectBrand({ answer, sources = [], brand }) {
  const domain = (brand.domain || '').toLowerCase().replace(/^www\./, '');
  const names = [brand.name, ...(brand.aliases || [])].filter(Boolean);
  const normAnswer = normalizeTr(answer);

  // cited? — domain herhangi bir kaynağın uri'sinde veya title'ında geçiyor mu.
  const cited = Boolean(domain) && sources.some((s) => {
    const uri = String(s.uri || '').toLowerCase();
    const inUri = domainOf(uri) === domain || uri.includes(domain);
    const inTitle = domainOf(s.title) === domain
      || normalizeTr(s.title).includes(normalizeTr(domain));
    return inUri || inTitle;
  });

  // mentioned? — marka adı/takma adı cevap metninde geçiyor mu.
  const mentioned = names.some((n) => {
    const nn = normalizeTr(n);
    return nn.length > 0 && normAnswer.includes(nn);
  });

  // hangi rakipler geçmiş?
  const competitorsFound = (brand.competitors || []).filter((c) => {
    const cc = normalizeTr(c);
    return cc.length > 0 && normAnswer.includes(cc);
  });

  return { cited, mentioned, competitorsFound };
}

export default { detectBrand };
