/**
 * FAQ üretimi — işletmeye özel Türkçe Soru-Cevap üretip FAQPage schema'sına besler.
 *
 * AI motorları "soru -> cevap" eşlemesiyle çalışır; FAQPage tam bu formatta
 * doğrudan-alıntılanabilir yapısal veri verir (site-içi en yüksek ROI sinyali).
 *
 * HALÜSİNASYON KORUMASI: cevaplar SADECE sağlanan site içeriğine + genel-doğru
 * bilgiye dayanır; somut iddialar (fiyat/saat/garanti) uydurulmaz. Gemini hata
 * verir veya geçersiz JSON dönerse mevcut doğrulanmış SSS korunur.
 */

import { generate } from '../llm/generate.js';
import { promptKunyesi } from '../llm/promptKaydi.js';
import { guvenilmeyenBlok, sinirKurali } from '../llm/guvenilmeyenBlok.js';
import { extractSiteContent } from './semanticExtractor.js';
import prisma from '../db/prisma.js';
import logger from '../logger.js';

const MAX_FAQS = 8;
const MAX_SITE_CHARS = 2000;

/** Gemini çıktısını katı şekilde {question, answer}[] dizisine çevirir; hata -> []. */
export function parseFaqJson(raw) {
  return parseFaqJsonResult(raw).faqs;
}

function parseFaqJsonResult(raw) {
  let s = String(raw || '').trim();
  // ```json ... ``` çitlerini ve dizi dışı metni temizle
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  const start = s.indexOf('[');
  const end = s.lastIndexOf(']');
  if (start !== -1 && end !== -1 && end > start) s = s.slice(start, end + 1);

  let arr;
  try {
    arr = JSON.parse(s);
  } catch {
    return { valid: false, faqs: [] };
  }
  if (!Array.isArray(arr)) return { valid: false, faqs: [] };

  const faqs = arr
    .filter((x) => x && typeof x.question === 'string' && typeof x.answer === 'string')
    .map((x) => ({
      question: x.question.replace(/\s+/g, ' ').trim().slice(0, 200),
      answer: x.answer.replace(/\s+/g, ' ').trim().slice(0, 600),
    }))
    .filter((x) => x.question.length >= 5 && x.answer.length >= 5)
    .slice(0, MAX_FAQS);
  return { valid: arr.length === 0 || faqs.length > 0, faqs };
}

/**
 * İşletme için grounded Türkçe SSS üretir. Geçerli boş JSON dizisi [] döner;
 * sağlayıcı veya çıktı biçimi hatası fırlatır ve refresh katmanı mevcut SSS'yi korur.
 * @returns {Promise<Array<{question:string, answer:string}>>}
 */
export async function generateFaqs({ companyName, businessType, industryKeywords = [], siteText = '' }) {
  try {
    const duzMetin = String(siteText || '').replace(/\s+/g, ' ').trim();
    const content = duzMetin ? guvenilmeyenBlok(duzMetin, { etiket: 'SITE_METNI', tavan: MAX_SITE_CHARS }).blok : '';
    const prompt = [
      sinirKurali(['SITE_METNI']),
      'Sen bir GEO (AI görünürlük) asistanısın. Aşağıdaki işletme için, müşterilerin yapay zeka asistanlarına soracağı türden 5-7 SIK SORULAN SORU ve KISA cevap üret.',
      'KATI KURALLAR:',
      '- Cevaplar yalnızca SAĞLANAN İÇERİĞE ve genel-doğru bilgilere dayansın. İçerikte bulunmayan somut iddiaları (fiyat, çalışma saati, garanti, kesin teslimat süresi) UYDURMA.',
      '- Emin olmadığın detayda cevabı genel ve temkinli tut.',
      '- Tümü Türkçe olsun, cevaplar 1-2 cümle.',
      '- SADECE şu JSON dizisini döndür, başka HİÇBİR metin/markdown yazma:',
      '[{"question":"...","answer":"..."}]',
      '',
      `İşletme: ${companyName} (${businessType})`,
      `Anahtar kelimeler: ${(industryKeywords || []).join(', ') || 'yok'}`,
      content
        ? `Site içeriği (özet): ${content}`
        : 'Site içeriği yok; cevapları işletme tipine göre genel ve temkinli tut.',
    ].join('\n');

    const { answer } = await generate(prompt, { locale: 'tr', grounding: false, kunye: promptKunyesi('sss-uretimi') });
    const parsed = parseFaqJsonResult(answer);
    if (!parsed.valid) throw new Error('FAQ sağlayıcısı geçersiz JSON döndürdü.');
    return parsed.faqs;
  } catch (err) {
    logger.warn('[faq] üretim başarısız; mevcut SSS korunuyor', { error: err.message });
    throw err;
  }
}

/**
 * Tenant için SSS üretip Postgres'e yazar. Site metnine dayandırır (grounding).
 * Üretilemezse hiçbir şey yazmaz (boş > yanlış). ASLA fırlatmaz.
 * @returns {Promise<Array|null>}
 */
export async function refreshTenantFaqs(tenantId, {
  siteText,
  extractFn = extractSiteContent,
  generateFn = generateFaqs,
} = {}) {
  try {
    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { name: true, url: true, businessType: true, industryKeywords: true },
    });
    if (!tenant) return null;

    let groundedText = typeof siteText === 'string' ? siteText : '';
    if (!groundedText) {
      try {
        const res = await extractFn(tenant.url);
        groundedText = res?.text || '';
      } catch (err) {
        logger.warn('[faq] site metni çekilemedi, genel üretim', { tenantId, error: err.message });
      }
    }

    const faqs = await generateFn({
      companyName: tenant.name,
      businessType: tenant.businessType,
      industryKeywords: tenant.industryKeywords,
      siteText: groundedText,
    });
    await prisma.tenant.update({ where: { id: tenantId }, data: { faqItems: faqs } });
    logger.info(faqs.length ? '[faq] SSS kaydedildi' : '[faq] geçerli boş sonuç; eski SSS temizlendi', {
      tenantId,
      count: faqs.length,
    });
    return faqs;
  } catch (err) {
    logger.warn('[faq] refreshTenantFaqs atlandı (degrade)', { tenantId, error: err.message });
    return null;
  }
}

export default { parseFaqJson, generateFaqs, refreshTenantFaqs };
