/**
 * OKAMI AI WRITER — temellendirilmiş içerik üretimi.
 *
 * ⚠️⚠️ ÜRETİM ASLA DOĞRUDAN YAYINLANMAZ. Bu modülün ürettiği her şey
 *    `origin='GENERATED_DRAFT'` bir ContentRevision olur ve DRAFT durumunda
 *    doğar. Yayın yolu tek: doğrulama PASSED → insan onayı → dağıtım.
 *    Bu dosyada `approve`, `deploy` ya da `publish` çağıran hiçbir satır YOK
 *    ve olmamalı.
 *
 * ⚠️⚠️ KİLİTLİ ALANLAR MODELE HİÇ VERİLMEZ. Prompt"a telefonun kendisi değil,
 *    "[TELEFON] yer tutucusunu kullan" talimatı giriyor. Model doğru değeri
 *    bilmiyorsa uyduramaz; bilse bile yazması yasak. Gerçek değer üretimden
 *    SONRA deterministik olarak konuyor (services/brand/placeholders.js).
 *
 * ⚠️ MODELDEN YAPILANDIRILMIŞ ÇIKTI İSTİYORUZ (JSON) ve iddialarını AYRICA
 *    BEYAN ETMESİNİ zorunlu kılıyoruz. Beyan olmadan hizmet/sertifika iddiaları
 *    prozadan güvenilir çıkarılamaz; doğrulayıcı beyansız AI içeriğini reddeder.
 */

import { generate } from '../llm/generate.js';
import { promptKunyesi } from '../llm/promptKaydi.js';
import { guvenilmeyenBlok, sinirKurali } from '../llm/guvenilmeyenBlok.js';
import { AppError } from '../../middleware/errorHandler.js';
import { stripCodeFences } from '../llm/text.js';
import { sanitizeHtml } from '../brand/htmlSanitizer.js';
import { lockedPlaceholderMap, PLACEHOLDERS } from '../brand/placeholders.js';
import { MAX_LENGTHS } from './seoShape.js';

/** Desteklenen üretim işleri. */
export const WRITER_TASKS = Object.freeze([
  'TITLE_META',      // başlık + meta açıklama
  'INTRO',           // giriş paragrafı
  'SECTION',         // yeni bölüm
  'FAQ',             // sık sorulanlar
  'EXPAND',          // mevcut içeriği genişlet
  'REWRITE',         // kontrollü yeniden yazma
  'INTERNAL_LINKS',  // iç bağlantı önerileri
]);

/** Prompt"a giren bağlam metninin üst sınırı (jeton maliyeti + sızıntı yüzeyi). */
const MAX_CONTEXT_CHARS = 6000;

function clip(value, max) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/**
 * Modele verilecek MARKA GERÇEĞİ bloğu.
 *
 * ⚠️ Kilitli alanların DEĞERİ buraya GİRMEZ, yalnız yer tutucusu tanıtılır.
 */
export function buildBrandContext(profile) {
  if (!profile) return 'Marka Profili tanımlı değil. Hiçbir işletme bilgisi (telefon, adres, fiyat, tarih, sertifika) YAZMA.';

  const locked = lockedPlaceholderMap(profile);
  const lines = [];

  const emit = (label, field, value) => {
    if (value === null || value === undefined || value === '') return;
    const token = Object.keys(PLACEHOLDERS).find((t) => PLACEHOLDERS[t] === field);
    if (token && locked[token]) {
      lines.push(`- ${label}: KİLİTLİ. Değerini YAZMA, tam olarak ${token} yaz.`);
      return;
    }
    lines.push(`- ${label}: ${value}`);
  };

  emit('Resmî ad', 'legalName', profile.legalName);
  emit('Telefon', 'phone', profile.phone);
  emit('E-posta', 'email', profile.email);
  emit('Adres', 'address', profile.address);
  emit('Kuruluş yılı', 'foundingYear', profile.foundingYear);
  emit('Garanti koşulları', 'warrantyTerms', profile.warrantyTerms);
  emit('Teslimat koşulları', 'deliveryTerms', profile.deliveryTerms);

  const areas = Array.isArray(profile.serviceAreas) ? profile.serviceAreas : [];
  if (areas.length) lines.push(`- Hizmet bölgeleri: ${areas.join(', ')}`);

  const offerings = Array.isArray(profile.offerings) ? profile.offerings : [];
  if (offerings.length) {
    lines.push('- Hizmet/ürünler (SADECE BUNLAR):');
    for (const item of offerings.slice(0, 20)) {
      lines.push(`  · ${item.name}${item.price ? ` (${item.price})` : ''}`);
    }
  }

  const certs = Array.isArray(profile.certifications) ? profile.certifications : [];
  if (certs.length) lines.push(`- Sertifikalar (SADECE BUNLAR): ${certs.map((c) => c.name).join(', ')}`);

  const banned = Array.isArray(profile.bannedPhrases) ? profile.bannedPhrases : [];
  if (banned.length) lines.push(`- YASAK İFADELER (kullanma): ${banned.join(' | ')}`);

  const disallowed = Array.isArray(profile.disallowedClaims) ? profile.disallowedClaims : [];
  if (disallowed.length) lines.push(`- ONAYLANMAYAN İDDİALAR (kullanma): ${disallowed.join(' | ')}`);

  if (profile.toneOfVoice) lines.push(`- Marka dili: ${clip(profile.toneOfVoice, 500)}`);

  return lines.join('\n');
}

/** Kapalı dünya kuralının prompt karşılığı. */
export const CLOSED_WORLD_RULES = [
  'KAPALI DÜNYA KURALI: Yukarıdaki Marka Gerçeği bloğunda OLMAYAN hiçbir olguyu yazma.',
  'Telefon, e-posta, adres, fiyat, indirim oranı, kuruluş yılı, garanti, sertifika, kişi adı ve marka adı UYDURMA.',
  'Bilgi yoksa o cümleyi hiç kurma. "Muhtemelen", "genellikle" gibi kaçamaklarla doldurma.',
  'Kesin sonuç ya da garanti sözü verme (Marka Gerçeği"nde garanti koşulu yazmıyorsa).',
  'Sayısal iddia üretme: yüzde, süre, adet, ödül sayısı yazma.',
].join('\n');

/** Modelden istenen çıktı sözleşmesi. */
export const OUTPUT_CONTRACT = `Yanıtını YALNIZCA şu JSON nesnesi olarak ver (başka hiçbir metin yazma):
{
  "title": "arama başlığı ya da null",
  "metaDescription": "meta açıklama ya da null",
  "bodyHtml": "sadece <h2> <h3> <p> <ul> <li> <strong> <em> <table> etiketleri; ya da null",
  "rationale": "bu öneriyi neden yaptığını 1-2 cümleyle açıkla",
  "claims": {
    "services": ["metinde ADI GEÇEN hizmetler"],
    "certifications": ["metinde ADI GEÇEN sertifikalar"],
    "people": ["metinde ADI GEÇEN kişiler"],
    "brands": ["metinde ADI GEÇEN markalar"]
  }
}
claims blokları ZORUNLUDUR. Metinde hiçbiri geçmiyorsa boş dizi ver.
<script>, <style>, <iframe>, olay öznitelikleri (onclick vb.) ve satır içi stil KULLANMA.`;

/** Göreve özgü talimat. */
function taskInstruction(task, options = {}) {
  switch (task) {
    case 'TITLE_META':
      return `GÖREV: Bu sayfa için arama başlığı ve meta açıklaması yaz. Başlık ${LENGTH_GUIDE_TEXT.title}, açıklama ${LENGTH_GUIDE_TEXT.metaDescription}. bodyHtml alanını null bırak.`;
    case 'INTRO':
      return 'GÖREV: Sayfanın ilk paragrafını yaz. Kullanıcının sorusunu ilk iki cümlede yanıtla. bodyHtml"e yalnız bu paragrafı koy.';
    case 'SECTION':
      return `GÖREV: "${clip(options.topic || 'ilgili konu', 200)}" başlıklı yeni bir bölüm yaz. bodyHtml"e <h2> + paragraflar koy.`;
    case 'FAQ':
      return 'GÖREV: Sayfayla ilgili sık sorulan sorular bölümü yaz. Her soru <h3>, cevabı <p> olsun. Yalnız Marka Gerçeği"nden yanıtlanabilecek soruları sor.';
    case 'EXPAND':
      return 'GÖREV: Mevcut içeriği eksik kalan yönleriyle GENİŞLET. Var olan cümleleri tekrar etme, yalnız EKLENECEK bölümleri üret.';
    case 'REWRITE':
      return 'GÖREV: Mevcut içeriği aynı olguları koruyarak daha net yeniden yaz. Hiçbir yeni olgu EKLEME; olgu eklemek bu görevin ihlalidir.';
    case 'INTERNAL_LINKS':
      return 'GÖREV: Aşağıdaki sayfa listesinden bu içeriğe uygun iç bağlantı önerileri üret. bodyHtml"e yalnız <ul><li><a href="...">...</a></li></ul> koy; listede OLMAYAN adrese bağlantı verme.';
    default:
      throw new AppError(`Bilinmeyen AI Writer görevi: ${task}`, 400);
  }
}

const LENGTH_GUIDE_TEXT = {
  title: '30-60 karakter',
  metaDescription: '70-155 karakter',
};

/**
 * Tam promptu kurar.
 *
 * @param {object} ctx
 * @param {object} ctx.profile        BrandProfile
 * @param {object} ctx.document       ContentDocument
 * @param {string} [ctx.pageText]     Sayfanın mevcut görünür metni
 * @param {object} [ctx.analysis]     Son analiz bulguları
 * @param {string[]} [ctx.queries]    İlgili takip sorguları
 * @param {string[]} [ctx.sourceGaps] Rakiplerin alıntılandığı, bizde eksik kaynaklar
 * @param {object[]} [ctx.siteLinks]  İç bağlantı adayları [{url, title}]
 */
export function buildPrompt({ task, profile, document, pageText = '', analysis = null, queries = [], sourceGaps = [], siteLinks = [], options = {} }) {
  if (!WRITER_TASKS.includes(task)) throw new AppError(`Bilinmeyen AI Writer görevi: ${task}`, 400);

  const parts = [
    'Sen bir Türkçe web içeriği editörüsün. Doğruluk, üsluptan önce gelir.',
    '',
    '## MARKA GERÇEĞİ',
    buildBrandContext(profile),
    '',
    '## KURALLAR',
    CLOSED_WORLD_RULES,
    '',
    '## SAYFA',
    `Adres: ${document?.canonicalUrl || '-'}`,
    document?.title ? `Mevcut başlık: ${document.title}` : '',
  ];

  if (pageText) {
    parts.push(
      '',
      sinirKurali(['SAYFA_METNI']),
      '## SAYFANIN MEVCUT METNİ',
      guvenilmeyenBlok(pageText, { etiket: 'SAYFA_METNI', tavan: MAX_CONTEXT_CHARS }).blok
    );
  }

  if (analysis?.findings?.length) {
    parts.push('', '## TESPİT EDİLEN EKSİKLER');
    for (const finding of analysis.findings.slice(0, 12)) {
      parts.push(`- ${finding.message}${finding.suggestion ? ` → ${finding.suggestion}` : ''}`);
    }
  }

  const cleanQueries = queries.filter((q) => typeof q === 'string' && q.trim()).slice(0, 15);
  if (cleanQueries.length) {
    parts.push('', '## KULLANICILARIN SORDUĞU SORULAR', cleanQueries.map((q) => `- ${q}`).join('\n'));
  }

  const cleanGaps = sourceGaps.filter((g) => typeof g === 'string' && g.trim()).slice(0, 10);
  if (cleanGaps.length) {
    parts.push('', '## RAKİPLERİN ALINTILANDIĞI, BİZDE EKSİK KONULAR', cleanGaps.map((g) => `- ${g}`).join('\n'));
  }

  if (task === 'INTERNAL_LINKS' && siteLinks.length) {
    parts.push('', '## BAĞLANTI VERİLEBİLECEK SAYFALAR (yalnız bunlar)');
    for (const link of siteLinks.slice(0, 30)) {
      parts.push(`- ${link.url}${link.title ? ` — ${link.title}` : ''}`);
    }
  }

  parts.push('', taskInstruction(task, options), '', OUTPUT_CONTRACT);

  return parts.filter((p) => p !== '').join('\n');
}

/**
 * Model yanıtını güvenli bir taslağa çevirir.
 *
 * ⚠️ HER ŞEY REDDEDİLEBİLİR OLMALI: bozuk JSON, eksik beyan ya da güvensiz HTML
 *    sessizce "boş taslak" üretmemeli; çağıran hatayı görmeli.
 */
export function parseWriterOutput(raw) {
  const text = stripCodeFences(String(raw || '')).trim();
  if (!text) throw new AppError('AI Writer boş yanıt döndü.', 502);

  // Model bazen JSON"un etrafına cümle ekler; ilk { ile son } arasını alıyoruz.
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new AppError('AI Writer yanıtı JSON değil.', 502);
  }

  let parsed;
  try {
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new AppError('AI Writer yanıtı çözümlenemedi (geçersiz JSON).', 502);
  }

  const seo = {};
  if (typeof parsed.title === 'string' && parsed.title.trim()) seo.title = parsed.title.trim().slice(0, MAX_LENGTHS.title);
  if (typeof parsed.metaDescription === 'string' && parsed.metaDescription.trim()) {
    seo.metaDescription = parsed.metaDescription.trim().slice(0, MAX_LENGTHS.metaDescription);
  }

  let bodyHtml = null;
  let removed = [];
  if (typeof parsed.bodyHtml === 'string' && parsed.bodyHtml.trim()) {
    const sanitized = sanitizeHtml(parsed.bodyHtml);
    bodyHtml = sanitized.html || null;
    removed = sanitized.removed;
  }

  const claimList = (value) => (Array.isArray(value)
    ? value.filter((v) => typeof v === 'string' && v.trim()).map((v) => v.trim().slice(0, 200)).slice(0, 40)
    : []);

  const claims = parsed.claims && typeof parsed.claims === 'object'
    ? {
      services: claimList(parsed.claims.services),
      certifications: claimList(parsed.claims.certifications),
      people: claimList(parsed.claims.people),
      brands: claimList(parsed.claims.brands),
    }
    : null;

  return {
    seo,
    bodyHtml,
    claims,
    rationale: typeof parsed.rationale === 'string' ? parsed.rationale.trim().slice(0, 2000) : null,
    sanitizerRemoved: removed,
  };
}

/**
 * Bir üretim çağrısı yapar. SADECE metin üretir; kalıcılaştırma çağıranın işi
 * (services/studio/writerService.js), böylece bu modül ağ + model sınırında kalır.
 *
 * @param {Function} [generateFn] Test seam"i.
 */
export async function runWriter(context, { generateFn = generate } = {}) {
  const prompt = buildPrompt(context);
  const response = await generateFn(prompt, { locale: 'tr', multiline: true, kunye: promptKunyesi('studio-yazar') });
  const answer = response?.answer;
  if (!answer) throw new AppError('AI Writer yanıt üretemedi.', 502);

  const parsed = parseWriterOutput(answer);
  return { ...parsed, provider: response.provider || null, promptChars: prompt.length };
}

export default {
  WRITER_TASKS,
  CLOSED_WORLD_RULES,
  OUTPUT_CONTRACT,
  buildBrandContext,
  buildPrompt,
  parseWriterOutput,
  runWriter,
};
