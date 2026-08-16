/**
 * MARKA DOĞRULAYICISI — kapalı dünya kuralı.
 *
 * ⚠️⚠️ KAPALI DÜNYA: Marka Profili"nde OLMAYAN bir kritik olgu, içerikte
 *    OLAMAZ. Model "bilmiyorum" diyemediği için boşluğu makul görünen bir şeyle
 *    doldurur; bu ürün açısından uydurmadır. Bu yüzden kural "yanlışı yakala"
 *    değil, "profilde karşılığı yoksa REDDET"tir.
 *
 * ⚠️⚠️ DOĞRULAMA BİR LLM"E SORULMUYOR. Uyduran sistemin kendi uydurmasını
 *    denetlemesi bir kontrol değildir. Mekanik olarak çıkarılabilen her olgu
 *    (telefon, e-posta, para, yüzde, yıl, yasaklı ifade) deterministik olarak
 *    çıkarılıp profille KARŞILAŞTIRILIYOR.
 *
 * ⚠️ ÇIKARILAMAYAN İDDİALAR BEYAN EDİLİYOR. Yeni hizmet / sertifika / kişi /
 *    marka iddiaları düz metinden güvenilir çıkarılamaz. Üretici katman bunları
 *    yapılandırılmış `claims` bloğunda BEYAN ETMEK ZORUNDA; doğrulayıcı beyanı
 *    profille karşılaştırır. Beyan edilmemiş bir iddia sessizce geçmesin diye,
 *    beyan bloğu eksikse AI kaynaklı içerik doğrudan incelemeye düşer.
 *
 * SONUÇ: `{ passed, issues[], resolvedText, validatorVersion }`.
 * `passed === false` ise revision APPROVED OLAMAZ ve onun için ContentDeployment
 * AÇILAMAZ (services/studio/revisionService.js + deploymentService.js).
 */

import { htmlToText, hadUnsafeContent, sanitizeHtml } from './htmlSanitizer.js';
import {
  containsPhrase,
  extractEmails,
  extractExperienceYears,
  extractFoundingYears,
  extractGuaranteeClaims,
  extractMoney,
  extractPercents,
  extractPhones,
  normalizeEmail,
  normalizeMoney,
  normalizePhone,
} from './factExtractors.js';
import { PLACEHOLDERS, findPlaceholders, isLocked, resolvePlaceholders } from './placeholders.js';
import { validateSchemaPayload } from '../studio/schemaTypes.js';

export const VALIDATOR_VERSION = 1;

/** `error` onayı engeller; `warning` engellemez, yalnız gösterilir. */
const ERROR = 'error';
const WARNING = 'warning';

function issue(code, field, message, extra = {}) {
  return { code, field, severity: extra.severity || ERROR, message, ...extra };
}

/** Profildeki tüm fiyatlar (offerings içinden). */
function profilePrices(profile) {
  const list = Array.isArray(profile?.offerings) ? profile.offerings : [];
  const prices = new Set();
  for (const item of list) {
    const amount = normalizeMoney(item?.price);
    if (amount !== null) prices.add(amount);
  }
  return prices;
}

/** Profildeki hizmet/ürün adları (küçük harfe normalize). */
function profileOfferingNames(profile) {
  const list = Array.isArray(profile?.offerings) ? profile.offerings : [];
  return list
    .map((item) => String(item?.name || '').toLocaleLowerCase('tr').trim())
    .filter(Boolean);
}

function profileCertificationNames(profile) {
  const list = Array.isArray(profile?.certifications) ? profile.certifications : [];
  return list
    .map((item) => String(item?.name || '').toLocaleLowerCase('tr').trim())
    .filter(Boolean);
}

/**
 * Bir taslağı doğrular.
 *
 * @param {object} input
 * @param {object} input.profile      BrandProfile satırı (null olabilir)
 * @param {object} input.seo          Önerilen SEO alanları
 * @param {string} [input.bodyHtml]   Önerilen gövde HTML"i
 * @param {string} [input.origin]     'HUMAN' | 'GENERATED_DRAFT' | 'IMPORTED'
 * @param {object} [input.claims]     Üreticinin beyan ettiği yapılandırılmış iddialar
 * @param {Array}  [input.siteFacts]  Diğer sayfalardan toplanmış olgular (çelişki denetimi)
 */
export function validateDraft({
  profile = null,
  seo = {},
  bodyHtml = null,
  origin = 'HUMAN',
  claims = null,
  siteFacts = [],
} = {}) {
  const issues = [];

  // ── 0. HTML güvenliği ────────────────────────────────────────────────
  let safeHtml = null;
  if (typeof bodyHtml === 'string' && bodyHtml.trim()) {
    const { html, removed } = sanitizeHtml(bodyHtml);
    safeHtml = html;
    if (hadUnsafeContent(removed)) {
      const detay = removed
        .filter((r) => r.type !== 'unwrapped' && r.type !== 'truncated')
        .slice(0, 5)
        .map((r) => r.detail)
        .join(', ');
      issues.push(issue(
        'HTML_UNSAFE_CONTENT',
        'bodyHtml',
        `İçerikte güvenli olmayan işaretleme bulundu ve temizlendi: ${detay}. Taslak incelemeye alındı.`
      ));
    }
  }

  // Doğrulama GÖRÜNÜR METİN üzerinde çalışır: işaretleme içine gizlenmiş bir
  // telefon numarası kullanıcıya görünmez ama sayfada durur.
  const seoText = [
    seo?.title, seo?.metaDescription, seo?.ogTitle, seo?.ogDescription, seo?.llmsTxt,
  ].filter((v) => typeof v === 'string' && v.trim()).join('\n');
  const bodyText = safeHtml ? htmlToText(safeHtml) : '';
  const rawText = `${seoText}\n${bodyText}`.trim();

  // ── 1. Yer tutucular ─────────────────────────────────────────────────
  const resolution = resolvePlaceholders(rawText, profile);
  for (const token of resolution.unresolved) {
    issues.push(issue(
      'BRAND_PLACEHOLDER_UNRESOLVED',
      PLACEHOLDERS[token],
      `"${token}" yer tutucusunun Marka Profili"nde karşılığı yok. Bilgi girilmeden bu içerik yayınlanamaz.`
    ));
  }
  for (const token of resolution.unknown) {
    issues.push(issue(
      'BRAND_PLACEHOLDER_UNKNOWN',
      'bodyHtml',
      `"${token}" tanınmayan bir yer tutucu. Yalnız şunlar kullanılabilir: ${Object.keys(PLACEHOLDERS).join(', ')}.`
    ));
  }

  // Kalan denetimler ÇÖZÜLMÜŞ metin üzerinde: yer tutucudan gelen gerçek
  // telefon "profille aynı mı" kontrolünde yanlış alarm üretmesin.
  const text = resolution.text;

  // ── 2. Telefon ───────────────────────────────────────────────────────
  const profilePhone = normalizePhone(profile?.phone);
  for (const phone of extractPhones(text)) {
    if (!profilePhone) {
      issues.push(issue(
        'BRAND_PHONE_UNSUPPORTED', 'phone',
        `İçerikte telefon numarası ("${phone.raw}") geçiyor ama Marka Profili"nde telefon tanımlı değil.`
      ));
      continue;
    }
    if (phone.normalized !== profilePhone) {
      issues.push(issue(
        'BRAND_PHONE_MISMATCH', 'phone',
        `İçerikteki telefon ("${phone.raw}") Marka Profili"ndeki numarayla aynı değil.`
      ));
    }
  }

  // ── 3. E-posta ───────────────────────────────────────────────────────
  const profileEmail = normalizeEmail(profile?.email);
  for (const email of extractEmails(text)) {
    if (!profileEmail) {
      issues.push(issue(
        'BRAND_EMAIL_UNSUPPORTED', 'email',
        `İçerikte e-posta adresi ("${email.raw}") geçiyor ama Marka Profili"nde e-posta tanımlı değil.`
      ));
      continue;
    }
    if (email.normalized !== profileEmail) {
      issues.push(issue(
        'BRAND_EMAIL_MISMATCH', 'email',
        `İçerikteki e-posta ("${email.raw}") Marka Profili"ndeki adresle aynı değil.`
      ));
    }
  }

  // ── 4. Fiyat ─────────────────────────────────────────────────────────
  const prices = profilePrices(profile);
  for (const money of extractMoney(text)) {
    if (!prices.size) {
      issues.push(issue(
        'BRAND_PRICE_UNSUPPORTED', 'offerings',
        `İçerikte fiyat ("${money.raw}") geçiyor ama Marka Profili"nde tanımlı fiyat yok. Fiyat uydurulamaz.`
      ));
      continue;
    }
    if (!prices.has(money.amount)) {
      issues.push(issue(
        'BRAND_PRICE_MISMATCH', 'offerings',
        `İçerikteki fiyat ("${money.raw}") Marka Profili"ndeki fiyatların hiçbiriyle eşleşmiyor.`
      ));
    }
  }

  // ── 5. İndirim / yüzde vaadi ─────────────────────────────────────────
  // ⚠️ Yalnız İNDİRİM bağlamındaki yüzde denetleniyor. "%30 daha hızlı" gibi
  //    ölçüm cümleleri ayrı bir tartışma; burada ticari taahhüt aranıyor.
  const discountContext = /(indirim|kampanya|iskonto|fırsat)/i.test(text);
  if (discountContext) {
    for (const percent of extractPercents(text)) {
      issues.push(issue(
        'BRAND_DISCOUNT_UNSUPPORTED', 'offerings',
        `İçerikte indirim oranı ("${percent.raw}") geçiyor. Kampanya oranları Marka Profili"nde tanımlı değilse yayınlanamaz.`
      ));
    }
  }

  // ── 6. Kuruluş yılı / deneyim süresi ─────────────────────────────────
  const foundingYear = Number.isInteger(profile?.foundingYear) ? profile.foundingYear : null;
  for (const year of extractFoundingYears(text)) {
    if (foundingYear === null) {
      issues.push(issue(
        'BRAND_FOUNDING_YEAR_UNSUPPORTED', 'foundingYear',
        `İçerik ${year} kuruluş/başlangıç yılını iddia ediyor ama Marka Profili"nde kuruluş yılı yok.`
      ));
      continue;
    }
    if (year !== foundingYear) {
      issues.push(issue(
        'BRAND_FOUNDING_YEAR_MISMATCH', 'foundingYear',
        `İçerikteki kuruluş yılı (${year}) Marka Profili"ndeki yıldan (${foundingYear}) farklı.`
      ));
    }
  }
  if (foundingYear !== null) {
    // Deneyim süresi kuruluş yılıyla tutarlı olmalı: 1998"de kurulan bir firma
    // "40 yıllık deneyim" diyemez. Üst sınır kontrolü; alt sınır serbest
    // (kurucunun sektör deneyimi şirketten eski olabilir, bu meşru).
    const currentYear = new Date().getFullYear();
    const maxYears = currentYear - foundingYear;
    for (const years of extractExperienceYears(text)) {
      if (years > maxYears) {
        issues.push(issue(
          'BRAND_EXPERIENCE_EXCEEDS_AGE', 'foundingYear',
          `İçerik ${years} yıllık deneyim iddia ediyor ama firma ${foundingYear} kuruluşlu (en fazla ${maxYears} yıl).`,
          { severity: WARNING }
        ));
      }
    }
  }

  // ── 7. Garanti / kesin sonuç iddiası ─────────────────────────────────
  const guarantees = extractGuaranteeClaims(text);
  if (guarantees.length) {
    const hasWarranty = typeof profile?.warrantyTerms === 'string' && profile.warrantyTerms.trim();
    if (!hasWarranty) {
      issues.push(issue(
        'BRAND_GUARANTEE_UNSUPPORTED', 'warrantyTerms',
        `"${guarantees[0]}" ifadesi Marka Profili"nde bulunmuyor. Garanti ve kesin sonuç iddiaları yalnız tanımlı koşullarla yayınlanabilir.`
      ));
    }
  }

  // ── 8. Yasaklı ifadeler / onaylanmayan iddialar ──────────────────────
  for (const phrase of Array.isArray(profile?.bannedPhrases) ? profile.bannedPhrases : []) {
    if (containsPhrase(text, phrase)) {
      issues.push(issue(
        'BRAND_BANNED_PHRASE', 'bannedPhrases',
        `İçerikte kullanılması yasak ifade geçiyor: "${phrase}".`
      ));
    }
  }
  for (const claim of Array.isArray(profile?.disallowedClaims) ? profile.disallowedClaims : []) {
    if (containsPhrase(text, claim)) {
      issues.push(issue(
        'BRAND_DISALLOWED_CLAIM', 'disallowedClaims',
        `İçerikte onaylanmayan iddia geçiyor: "${claim}".`
      ));
    }
  }

  // ── 9. Kilitli alanlar ───────────────────────────────────────────────
  issues.push(...checkLockedFields({ profile, rawText, origin }));

  // ── 10. Beyan edilen iddialar ────────────────────────────────────────
  issues.push(...checkDeclaredClaims({ profile, claims, origin }));

  // ── 11. Diğer sayfalarla çelişki ─────────────────────────────────────
  issues.push(...checkSiteContradictions({ text, siteFacts }));

  // ── 12. Yapılandırılmış veri ─────────────────────────────────────────
  // ⚠️ GEÇERSİZ ŞEMA ONAYI ENGELLER. Şema doğrulamasını buraya koymak bilinçli
  //    bir seçim: kapı zaten `validationState !== 'PASSED' → onay yok` kuralında
  //    kurulu. Ayrı bir kapı açsaydık iki farklı "onaylanabilir mi" tanımı olur
  //    ve biri unutulurdu.
  if (seo?.schemaJson !== null && seo?.schemaJson !== undefined) {
    const schemaResult = validateSchemaPayload(seo.schemaJson);
    for (const schemaIssue of schemaResult.issues) {
      issues.push(issue(
        schemaIssue.code,
        'schemaJson',
        `${schemaIssue.message} (${schemaIssue.path})`,
        { severity: schemaIssue.severity === 'error' ? ERROR : WARNING }
      ));
    }
  }

  const blocking = issues.filter((i) => i.severity === ERROR);

  return {
    passed: blocking.length === 0,
    issues,
    blockingCount: blocking.length,
    resolvedText: text,
    safeHtml,
    validatorVersion: VALIDATOR_VERSION,
    checkedAt: new Date().toISOString(),
  };
}

/**
 * KİLİTLİ ALAN DENETİMİ.
 *
 * ⚠️ AI kaynaklı içerikte kilitli bir alanın DEĞERİ yazılamaz, yalnız YER
 *    TUTUCUSU kullanılabilir. Model doğru numarayı yazmış olsa bile kabul
 *    etmiyoruz: bugün doğru yazması yarın doğru yazacağının garantisi değil ve
 *    kilit tam olarak bu belirsizliği ortadan kaldırmak için var.
 * ⚠️ İnsan yazımında kural daha yumuşak: değer YAZILABİLİR ama profille
 *    EŞLEŞMEK ZORUNDA (bu kontrol yukarıdaki telefon/e-posta bloklarında).
 */
export function checkLockedFields({ profile, rawText, origin }) {
  const issues = [];
  if (origin !== 'GENERATED_DRAFT' || !profile) return issues;

  const text = String(rawText || '');
  const placeholdersUsed = new Set(findPlaceholders(text));

  const literalChecks = [
    { field: 'phone', token: '[TELEFON]', found: extractPhones(text).length > 0, label: 'telefon numarası' },
    { field: 'email', token: '[EPOSTA]', found: extractEmails(text).length > 0, label: 'e-posta adresi' },
  ];

  for (const check of literalChecks) {
    if (!isLocked(profile, check.field)) continue;
    // Yer tutucu kullanılmışsa çözüm SONRASI metinde gerçek değer görünür; bu
    // yüzden HAM metne bakıyoruz. Ham metinde hem yer tutucu hem de ayrıca
    // düz bir değer varsa yine ihlal.
    if (check.found) {
      issues.push(issue(
        'BRAND_LOCKED_FIELD_LITERAL', check.field,
        `"${check.field}" alanı kilitli. Üretilen metinde ${check.label} doğrudan yazılamaz; ${check.token} yer tutucusu kullanılmalı.`
      ));
    }
  }

  /* ⚠️⚠️ `!placeholdersUsed.has(...)` MUAFİYETİ KALDIRILDI (08-17 düzeltmesi).
     Telefon ve e-posta kontrollerinde böyle bir muafiyet yok ve yukarıdaki
     yorum açıkça "ham metinde hem yer tutucu hem de ayrıca düz bir değer varsa
     YİNE İHLAL" diyor. Üç kilitli alandan biri kendi belgelenmiş kuralını
     uygulamıyordu: metnin bir yerinde [KURULUS_YILI] geçiyorsa, başka bir
     yerdeki YANLIŞ düz yıl serbest kalıyordu. Ölçüldü:
       "Kurulus: [KURULUS_YILI]. Ayrica 1990'dan beri hizmette." → sıfır bulgu
     Kilit tam olarak bunu engellemek için var. */
  if (isLocked(profile, 'foundingYear') && extractFoundingYears(text).length) {
    issues.push(issue(
      'BRAND_LOCKED_FIELD_LITERAL', 'foundingYear',
      'Kuruluş yılı kilitli. Üretilen metinde yıl doğrudan yazılamaz; [KURULUS_YILI] yer tutucusu kullanılmalı.'
    ));
  }

  return issues;
}

/**
 * BEYAN EDİLEN İDDİALAR — prozadan çıkarılamayan sınıflar.
 *
 * Üretici katman şu şekilde beyan eder:
 *   claims = { services:[...], certifications:[...], people:[...], brands:[...] }
 *
 * ⚠️ AI KAYNAKLI İÇERİKTE BEYAN ZORUNLU. Eksikse doğrulama BAŞARISIZ olur.
 *    "Beyan yoksa iddia da yoktur" varsayımı, beyan etmeyi unutan (ya da
 *    beyanı atlamayı öğrenen) bir üreticiye sessiz bir kaçış yolu açardı.
 */
export function checkDeclaredClaims({ profile, claims, origin }) {
  const issues = [];
  if (origin !== 'GENERATED_DRAFT') return issues;

  if (!claims || typeof claims !== 'object') {
    issues.push(issue(
      'BRAND_CLAIMS_MISSING', 'claims',
      'Üretilen içerik için yapılandırılmış iddia beyanı yok. Beyan olmadan hizmet/sertifika iddiaları doğrulanamaz.'
    ));
    return issues;
  }

  const knownServices = profileOfferingNames(profile);
  for (const raw of Array.isArray(claims.services) ? claims.services : []) {
    const name = String(raw || '').toLocaleLowerCase('tr').trim();
    if (!name) continue;
    /* ⚠️⚠️ `name.includes(k)` KALDIRILDI (08-17 düzeltmesi). Beyan edilen ad,
       bilinen adın ALT dizesi olabilir ("temizlik" ⊂ "asbest sökümü ve
       temizlik": daha DAR bir iddia, kabul); ama ÜST dizesi olamaz. Eski hâlde
       profilde yalnız "temizlik" varken "asbest sökümü ve temizlik" iddiası
       geçiyordu; beyan zorunluluğunun kapatmak için var olduğu kaçak tam da bu
       yöndeydi. */
    const known = knownServices.some((k) => k === name || k.includes(name));
    if (!known) {
      issues.push(issue(
        'BRAND_SERVICE_UNKNOWN', 'offerings',
        `İçerik "${raw}" hizmetini iddia ediyor ama bu hizmet Marka Profili"nde tanımlı değil.`
      ));
    }
  }

  const knownCerts = profileCertificationNames(profile);
  for (const raw of Array.isArray(claims.certifications) ? claims.certifications : []) {
    const name = String(raw || '').toLocaleLowerCase('tr').trim();
    if (!name) continue;
    // ⚠️ Aynı gerekçe: profilde "ISO 9001" varken "ISO 9001 ve ISO 14001"
    //    iddiası geçiyordu. Üst-dize yönü kapatıldı.
    if (!knownCerts.some((k) => k === name || k.includes(name))) {
      issues.push(issue(
        'BRAND_CERTIFICATION_UNKNOWN', 'certifications',
        `İçerik "${raw}" sertifikasını iddia ediyor ama bu sertifika Marka Profili"nde tanımlı değil.`
      ));
    }
  }

  // Kişi ve marka adları: profilde bir karşılığı yoksa kapalı dünya ihlali.
  const knownPeople = [String(profile?.legalName || '')].filter(Boolean).map((v) => v.toLocaleLowerCase('tr'));
  for (const raw of Array.isArray(claims.people) ? claims.people : []) {
    const name = String(raw || '').toLocaleLowerCase('tr').trim();
    if (!name) continue;
    if (!knownPeople.some((k) => k.includes(name) || name.includes(k))) {
      issues.push(issue(
        'BRAND_PERSON_UNKNOWN', 'claims',
        `İçerik "${raw}" kişisinden söz ediyor ama bu kişi Marka Profili"nde tanımlı değil.`
      ));
    }
  }

  /* ⚠️⚠️ MARKA ADLARI DENETLENİYOR (08-17 hata düzeltmesi). Bu fonksiyonun
     sözleşmesi `{ services, certifications, people, brands }` diyor ve yukarıdaki
     yorum "kişi ve marka adları: profilde bir karşılığı yoksa kapalı dünya
     ihlali" diye yazıyordu; ama `brands` için hiçbir döngü YOKTU. "Siemens
     yetkili servisi", "Bosch bayii" gibi iddialar sıfır bulguyla geçiyordu.
     Kapalı dünyanın en zayıf kapısı, hiç olmayan kapıdır; üstelik yetkisiz
     marka kullanımı doğrudan hukuki risk.
     ⚠️ KAÇIŞ YOLU BIRAKILDI: profilde ayrı bir "yetkili markalar" alanı yok, o
        yüzden bilinen küme yasal ad + sertifikalar + hizmet adlarından
        kuruluyor. Gerçekten yetkili bir bayi yetkisini zaten sertifika ya da
        hizmet olarak beyan edebiliyor. Kapıyı kaçış yolu olmadan kapatmak
        meşru içeriği kalıcı olarak bloke ederdi.
        (Ayrı bir `authorizedBrands` kolonu daha temiz olurdu; migration
         gerektirdiği için ürün kararına bırakıldı.) */
  const knownBrands = [
    String(profile?.legalName || ''),
    ...profileCertificationNames(profile),
    ...profileOfferingNames(profile),
  ].filter(Boolean).map((v) => String(v).toLocaleLowerCase('tr'));

  for (const raw of Array.isArray(claims.brands) ? claims.brands : []) {
    const name = String(raw || '').toLocaleLowerCase('tr').trim();
    if (!name) continue;
    if (!knownBrands.some((k) => k === name || k.includes(name))) {
      issues.push(issue(
        'BRAND_NAME_UNKNOWN', 'claims',
        `İçerik "${raw}" markasından söz ediyor ama bu marka Marka Profili"nde (yasal ad, sertifika ya da hizmet olarak) tanımlı değil.`
      ));
    }
  }

  return issues;
}

/**
 * DİĞER SAYFALARLA ÇELİŞKİ.
 *
 * `siteFacts` biçimi: [{ canonicalUrl, phones:[], emails:[], prices:[] }]
 * Aynı olgunun sitenin başka bir sayfasında FARKLI yazılması, kullanıcı için
 * doğrudan zarardır (yanlış telefonu arar).
 */
export function checkSiteContradictions({ text, siteFacts }) {
  const issues = [];
  const facts = Array.isArray(siteFacts) ? siteFacts : [];
  if (!facts.length) return issues;

  const draftPhones = new Set(extractPhones(text).map((p) => p.normalized));
  const draftEmails = new Set(extractEmails(text).map((e) => e.normalized));
  if (!draftPhones.size && !draftEmails.size) return issues;

  for (const fact of facts) {
    for (const phone of Array.isArray(fact?.phones) ? fact.phones : []) {
      const normalized = normalizePhone(phone);
      if (normalized && draftPhones.size && !draftPhones.has(normalized)) {
        issues.push(issue(
          'BRAND_CONTRADICTS_SITE', 'phone',
          `Bu taslaktaki telefon, ${fact.canonicalUrl || 'başka bir sayfa'} adresindeki numarayla çelişiyor.`,
          { severity: WARNING, otherUrl: fact.canonicalUrl || null }
        ));
      }
    }
    for (const email of Array.isArray(fact?.emails) ? fact.emails : []) {
      const normalized = normalizeEmail(email);
      if (normalized && draftEmails.size && !draftEmails.has(normalized)) {
        issues.push(issue(
          'BRAND_CONTRADICTS_SITE', 'email',
          `Bu taslaktaki e-posta, ${fact.canonicalUrl || 'başka bir sayfa'} adresindeki adresle çelişiyor.`,
          { severity: WARNING, otherUrl: fact.canonicalUrl || null }
        ));
      }
    }
  }

  return issues;
}

/** Kullanıcıya gösterilecek tek cümlelik özet (panel + e-posta). */
export function summarizeValidation(result) {
  if (!result) return 'Doğrulama çalışmadı.';
  if (result.passed) return 'Doğrulama geçildi.';
  const first = result.issues.find((i) => i.severity === ERROR);
  return `VALIDATION_FAILED — ${first ? first.message : 'Bilinmeyen doğrulama hatası.'} Taslak otomatik olarak incelemeye alındı.`;
}

export default {
  VALIDATOR_VERSION,
  validateDraft,
  checkLockedFields,
  checkDeclaredClaims,
  checkSiteContradictions,
  summarizeValidation,
};
