/**
 * Metinden DETERMİNİSTİK olgu çıkarımı (telefon, e-posta, para, yüzde, yıl).
 *
 * Bu modül saf ve ağsızdır. Doğrulayıcı bunun üstünde çalışır.
 *
 * ⚠️ NEDEN "ÇIKAR VE KARŞILAŞTIR": doğrulamayı bir LLM"e sormak, uyduran
 *    sistemin kendi uydurmasını denetlemesi olurdu. Sayı, telefon ve tarih gibi
 *    mekanik olarak ÇIKARILABİLİR olgular mekanik olarak çıkarılıyor ve profille
 *    KARŞILAŞTIRILIYOR; burada olasılık yok.
 *
 * ⚠️ MEKANİK OLARAK ÇIKARILAMAYAN İDDİALAR (yeni hizmet, yeni sertifika, yeni
 *    kişi/marka) düz metinden güvenilir biçimde çıkarılamaz. Onlar için üretici
 *    katmanı yapılandırılmış bir `claims` bloğu BEYAN ETMEK ZORUNDA
 *    (services/brand/validator.js → checkDeclaredClaims). Prozadan tahmin etmek
 *    hem yanlış pozitif hem sessiz kaçak üretirdi; beyan ettirmek ikisini de
 *    kapatıyor.
 */

/** Türkiye ve uluslararası telefon kalıpları (gevşek; normalize ederek karşılaştırıyoruz). */
const PHONE_RE = /(?:\+?\d[\d\s().-]{8,}\d)/g;

const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;

/**
 * Para: "1.250 TL", "1250TL", "₺1.250", "1.250,50 lira", "250 USD", "$250", "€250",
 * ve SON-EK simgeli hâller: "1.500₺", "4.999,90₺", "250€", "250 $".
 *
 * ⚠️⚠️ SON-EK SİMGE EKLENDİ (08-17 hata düzeltmesi). Eski desen simgeyi yalnız
 *    ÖNDE kabul ediyordu (`₺1.500`), sözcük kolunda ise sadece `tl|try|...`
 *    vardı. Sonuç: `49.999₺` HİÇ çıkarılmıyor, yani uydurma fiyat kapalı dünya
 *    kuralına hiç takılmadan canlıya çıkıyordu. `49.999 TL` yazılsa
 *    BRAND_PRICE_MISMATCH ile bloklanırken aynı iddia simgeyle serbestti.
 *    Türkiye pazarında "1.500₺" yazımı en az "1.500 TL" kadar yaygın; yani
 *    kural en çok tetiklenmesi gereken biçimde hiç tetiklenmiyordu.
 *    Yanlış NEGATİF, yani sessiz kaçak: en tehlikeli tür.
 * ⚠️ Simge sonda `\b` ile sınırlanamaz (simge sözcük karakteri değil), bu yüzden
 *    ardından rakam GELMEMESİ koşuluyla `(?![\d])` kullanılıyor.
 */
const MONEY_RE = /(?:[₺$€£]\s?\d[\d.,]*)|(?:\d[\d.,]*\s?(?:tl|try|usd|eur|gbp|lira|dolar|euro|avro)\b)|(?:\d[\d.,]*\s?[₺$€£](?![\d]))/gi;

/** Yüzde: "%20", "20%", "yüzde 20". */
const PERCENT_RE = /(?:%\s?\d{1,3}(?:[.,]\d+)?)|(?:\d{1,3}(?:[.,]\d+)?\s?%)|(?:yüzde\s+\d{1,3})/gi;

/** Dört haneli makul yıl. */
const YEAR_RE = /\b(1[89]\d{2}|20\d{2}|21\d{2})\b/g;

/**
 * KURULUŞ/DENEYİM iddiası taşıyan yıl kalıpları.
 * "1998'den beri", "1998 yılında kurulduk", "2010 yılından bu yana".
 */
const FOUNDING_YEAR_RE = new RegExp(
  '\\b(1[89]\\d{2}|20\\d{2})\\b\\s*(?:'
  // "1998'den beri", "1998'dan itibaren", "1998 ten bu yana"
  + "['\u2019]?[dt][ae]n\\s+(?:beri|bu\\s+yana|itibaren)"
  // "1998'de kurulduk", "1998'da kuruldu"  ⚠️ eski desen [dt][ae]n istiyordu,
  //    yani -de/-da hâlini hiç görmüyordu.
  + "|['\u2019]?[dt][ae]\\s+kurul"
  // "1998 yılında kurulduk"
  + '|\\s*yilinda\\s+kurul'
  // "2010 yılından beri / bu yana / İTİBAREN"  ⚠️ "itibaren" yalnız birinci
  //    kolda vardı; "yılından itibaren" en yaygın yazımlardan biri ve KAÇIYORDU.
  + '|\\s*yilindan\\s+(?:beri|bu\\s+yana|itibaren)'
  // "2001 senesinden bu yana / beri / itibaren"
  + '|\\s*senesinden\\s+(?:beri|bu\\s+yana|itibaren)'
  + ')',
  'gi',
);

/**
 * "Kuruluş yılımız 1998" gibi YILIN SONDA olduğu kalıplar.
 *
 * ⚠️⚠️ AYRI DESEN ŞART (08-17): `FOUNDING_YEAR_RE` yılı BAŞTA arıyor, bu yazımda
 *    yıl sonda. Tek desende birleştirmek yakalama grubunu belirsizleştirirdi.
 */
const FOUNDING_YEAR_SUFFIX_RE = /kurulu[sş](?:\s+yili(?:miz)?)?\s*:?\s*\b(1[89]\d{2}|20\d{2})\b/g;

/** "X yıldır", "X yıllık deneyim" — süre iddiası. */
const EXPERIENCE_YEARS_RE = /\b(\d{1,3})\s*(?:\+\s*)?(?:yıl(?:dır|lık)?)\b/gi;

/**
 * GARANTİ / KESİN SONUÇ iddiaları.
 *
 * ⚠️ Liste dar tutuldu, bilerek. "en iyi", "lider", "kaliteli" gibi öznel
 *    pazarlama sıfatları BURADA DEĞİL: onlar yasaklanacaksa markanın kendi
 *    `bannedPhrases` listesine girer. Burada yalnız ÖLÇÜLEBİLİR BİR SÖZ veren,
 *    yani hukuki/ticari yükümlülük doğuran kalıplar var.
 */
/**
 * ⚠️⚠️ DESENLER KÜÇÜK HARFE GÖRE YAZILI, METİN `aramaIcinKucult` ile KATLANIYOR
 *    (08-17 hata düzeltmesi). Eskiden düz `/i` bayrağına güveniliyordu ve
 *    JavaScript'in Unicode basit harf katlamasında `İ` (U+0130) `i`ye
 *    KATLANMIYOR: `/garanti/i` deseni "GARANTİ" ile EŞLEŞMİYORDU.
 *    Ölçüldü: "KESİN SONUÇ GARANTİSİ" → hiçbir bulgu; aynı cümle küçük harfle
 *    → BRAND_GUARANTEE_UNSUPPORTED. Türkçe pazarlama metinlerinde başlık ve
 *    hero satırı çoğunlukla BÜYÜK HARF yazılır, yani kural en çok tetiklenmesi
 *    gereken yerde hiç tetiklenmiyordu.
 *    Aynı dosyadaki `containsPhrase` bu tuzağı zaten biliyor; garanti çıkarıcısı
 *    o dersi almamıştı.
 */
const GUARANTEE_PATTERNS = [
  /garanti\s*(?:ediyoruz|ederiz|veriyoruz|altinda|li|si|niz)/,
  /\bgaranti(?:si|niz|liyiz)?\b/,
  /kesin\s+(?:sonuç|çözüm|başari|netice)/,
  /%\s?100\s+(?:başari|memnuniyet|garanti|sonuç)/,
  /(?:para|ücret)\s+iade/,
  /\biade\s+garantisi\b/,
  /sonuç\s+alamazsaniz/,
  /kesinlikle\s+(?:çözüyoruz|hallediyoruz|başariyoruz)/,
];

/**
 * Arama amaçlı harf katlama. `toLocaleLowerCase('tr')` TEK BAŞINA YETMEZ:
 * Türkçe yerelde `I` → `ı` (noktasız) olur, dolayısıyla ASCII büyük I ile
 * yazılmış "GARANTI" yine kaçardı. Burada hem `İ` hem `I` `i`ye indiriliyor.
 *
 * ⚠️ Bu dönüşüm BİLEREK KAYIPLI ve YALNIZ EŞLEŞTİRME içindir; kullanıcıya
 *    gösterilen ham metin hiçbir zaman bundan üretilmez.
 */
export function aramaIcinKucult(value) {
  return String(value == null ? '' : value)
    /* ⚠️⚠️ `ı` DA `i`YE İNİYOR. Türkçe'de büyük `I`nın küçüğü `ı`, büyük `İ`nin
       küçüğü `i`dir; yani "YILINDA" ile "yılında" tek yönlü bir katlamayla
       birleşmez. Üçünü de (`İ`, `I`, `ı`) `i`ye indirince eşleştirme
       belirsizlikten kurtuluyor.
       ⚠️ BEDELİ: bu dosyadaki DESENLER de `ı` yerine `i` yazılmak zorunda
          ("yılında" değil "yilinda"). Desenler tuhaf görünür ama katlamayla
          TUTARLI olmak zorundalar; biri değişirse öteki de değişmeli. */
    .replace(/[İIı]/g, 'i')
    .replace(/Ş/g, 'ş')
    .replace(/Ğ/g, 'ğ')
    .replace(/Ü/g, 'ü')
    .replace(/Ö/g, 'ö')
    .replace(/Ç/g, 'ç')
    .toLowerCase();
}

/** Rakamları normalize eder: yalnız haneler kalır. */
export function normalizePhone(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (digits.length < 7) return null;
  // Ülke kodu ve baştaki 0 farklarını yutmak için SON 10 haneyi karşılaştırıyoruz.
  // "+90 212 000 00 00", "0212 000 00 00" ve "212 000 00 00" aynı numaradır.
  return digits.slice(-10);
}

export function normalizeEmail(value) {
  const text = String(value || '').trim().toLowerCase();
  return text.includes('@') ? text : null;
}

/** Para tutarının sayısal değeri (binlik/ondalık ayırıcı farkına dayanıklı). */
export function normalizeMoney(value) {
  const raw = String(value || '').replace(/[^\d.,]/g, '');
  if (!raw) return null;
  // Son ayırıcı ondalıksa (ardından 1-2 hane) onu koru, diğerlerini at.
  const lastComma = raw.lastIndexOf(',');
  const lastDot = raw.lastIndexOf('.');
  const lastSep = Math.max(lastComma, lastDot);
  let normalized;
  if (lastSep !== -1 && raw.length - lastSep - 1 <= 2 && raw.length - lastSep - 1 >= 1) {
    normalized = `${raw.slice(0, lastSep).replace(/[.,]/g, '')}.${raw.slice(lastSep + 1)}`;
  } else {
    normalized = raw.replace(/[.,]/g, '');
  }
  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

/**
 * Metinde TELEFON GİBİ GÖRÜNEN ama telefon olmayan diziler.
 *
 * ⚠️⚠️ TARİHLER ÖNCE MASKELENİYOR (08-17 hata düzeltmesi). `PHONE_RE` sınıfı
 *    `[\d\s().-]` olduğu için nokta ve tireyi ayırt etmeden yutuyordu ve
 *    ölçüldü:
 *      "Sözleşme 01.01.2020 - 31.12.2024 arası geçerlidir" → telefon "2031122024"
 *      "2020 2021 2022 2023 yılları"                       → telefon "2120222023"
 *      "Sipariş no: 1234567890123"                         → telefon "4567890123"
 *    Profilde telefon varsa BRAND_PHONE_MISMATCH, yoksa BRAND_PHONE_UNSUPPORTED;
 *    ikisi de BLOKLAYICI. Yani tarih aralığı içeren tamamen dürüst bir sayfa
 *    onaylanamıyor, kullanıcı da "içerikteki telefon profildekiyle aynı değil"
 *    gibi anlamsız bir hata görüyordu. `autoFix` de bunu düzeltemiyor
 *    (kodu AUTO_FIXABLE listesinde değil), yani içerik orada takılıp kalıyordu.
 */
const TARIH_RE = /\b\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\b/g;

export function extractPhones(text) {
  const out = new Map();
  // Tarihleri aynı uzunlukta boşlukla değiştiriyoruz: konumlar korunuyor,
  // rakamlar telefon desenine yem olmuyor.
  const maskeli = String(text || '').replace(TARIH_RE, (m) => ' '.repeat(m.length));

  for (const match of maskeli.matchAll(PHONE_RE)) {
    const ham = match[0].trim();
    const normalized = normalizePhone(ham);
    if (!normalized) continue;

    /* ⚠️ ŞEKİL KISITI: gerçek numaralarda 10-13 hane olur. Daha uzunu sipariş
       numarası / kimlik / yıl listesi; `normalizePhone` son 10 haneyi aldığı
       için bunlar sessizce "numara" oluyordu. */
    const haneSayisi = ham.replace(/\D/g, '').length;
    if (haneSayisi < 10 || haneSayisi > 13) continue;

    /* ⚠️ AYIRAÇSIZ UZUN DİZİ telefon değil: sipariş/fatura/kimlik numaraları
       bitişik yazılır ("1234567890123"), gerçek numaralarda ise boşluk, tire,
       nokta, parantez ya da `+` bulunur. `normalizePhone` son 10 haneyi aldığı
       için bitişik 13 hane sessizce "numara" oluyordu. */
    const ayiracVar = /[\s().+-]/.test(ham);
    if (!ayiracVar && haneSayisi > 11) continue;

    /* ⚠️ Boşlukla ayrılmış 4 haneli grupların dizisi (yıl listesi) telefon
       değildir: "2020 2021 2022 2023". */
    if (/^(?:\d{4}\s+){2,}\d{4}$/.test(ham)) continue;

    if (!out.has(normalized)) out.set(normalized, ham);
  }
  return [...out.entries()].map(([normalized, raw]) => ({ normalized, raw }));
}

export function extractEmails(text) {
  const out = new Map();
  for (const match of String(text || '').matchAll(EMAIL_RE)) {
    const normalized = normalizeEmail(match[0]);
    if (normalized && !out.has(normalized)) out.set(normalized, match[0].trim());
  }
  return [...out.entries()].map(([normalized, raw]) => ({ normalized, raw }));
}

export function extractMoney(text) {
  const out = new Map();
  for (const match of String(text || '').matchAll(MONEY_RE)) {
    const amount = normalizeMoney(match[0]);
    if (amount === null) continue;
    const key = String(amount);
    if (!out.has(key)) out.set(key, { amount, raw: match[0].trim() });
  }
  return [...out.values()];
}

export function extractPercents(text) {
  const out = new Map();
  for (const match of String(text || '').matchAll(PERCENT_RE)) {
    const digits = match[0].replace(/[^\d.,]/g, '').replace(',', '.');
    const value = Number(digits);
    if (!Number.isFinite(value)) continue;
    if (!out.has(String(value))) out.set(String(value), { value, raw: match[0].trim() });
  }
  return [...out.values()];
}

export function extractYears(text) {
  const out = new Set();
  for (const match of String(text || '').matchAll(YEAR_RE)) out.add(Number(match[1]));
  return [...out];
}

/** Yalnız KURULUŞ iddiası taşıyan yıllar (her yıl bir kuruluş yılı değildir). */
export function extractFoundingYears(text) {
  const out = new Set();
  /* ⚠️ KATLANMIŞ metinde aranıyor: "1998 YILINDA KURULDUK" gibi büyük harfli
     yazımlar `/i` bayrağıyla da eşleşmiyordu (Türkçe İ tuzağı, bkz.
     `aramaIcinKucult`). Yıl rakamları katlamadan etkilenmiyor. */
  const katlanmis = aramaIcinKucult(text);
  for (const match of katlanmis.matchAll(FOUNDING_YEAR_RE)) out.add(Number(match[1]));
  for (const match of katlanmis.matchAll(FOUNDING_YEAR_SUFFIX_RE)) out.add(Number(match[1]));
  return [...out];
}

/** "15 yıldır", "20 yıllık deneyim" gibi süre iddiaları. */
export function extractExperienceYears(text) {
  const out = new Set();
  for (const match of String(text || '').matchAll(EXPERIENCE_YEARS_RE)) {
    const value = Number(match[1]);
    if (Number.isFinite(value) && value > 0 && value < 200) out.add(value);
  }
  return [...out];
}

/** Garanti / kesin sonuç iddiası içeren parçalar. */
export function extractGuaranteeClaims(text) {
  const input = String(text == null ? '' : text);
  /* ⚠️ Eşleştirme KATLANMIŞ metinde, raporlama HAM metinden. `aramaIcinKucult`
     karakter sayısını değiştirmediği için eşleşme indeksi ham metinde de
     geçerli; böylece kullanıcıya kendi yazdığı biçim gösteriliyor. */
  const katlanmis = aramaIcinKucult(input);
  const hits = [];
  for (const pattern of GUARANTEE_PATTERNS) {
    const match = katlanmis.match(pattern);
    if (!match) continue;
    const ham = input.slice(match.index, match.index + match[0].length).trim();
    hits.push(ham || match[0].trim());
  }
  return [...new Set(hits)];
}

/**
 * Metinde bir ifade geçiyor mu? Türkçe"ye duyarlı, aksana toleranslı arama.
 *
 * ⚠️ `toLowerCase()` DEĞİL `toLocaleLowerCase('tr')`: Türkçe"de "I" harfinin
 *    küçüğü "ı", "İ" harfinin küçüğü "i"dir. Varsayılan küçültme "İSTANBUL"u
 *    "i̇stanbul" yapar ve yasaklı ifade araması sessizce ıskalardı.
 */
export function containsPhrase(text, phrase) {
  const haystack = String(text || '').toLocaleLowerCase('tr').replace(/\s+/g, ' ');
  const needle = String(phrase || '').toLocaleLowerCase('tr').replace(/\s+/g, ' ').trim();
  if (!needle) return false;
  return haystack.includes(needle);
}

export default {
  normalizePhone,
  normalizeEmail,
  normalizeMoney,
  extractPhones,
  extractEmails,
  extractMoney,
  extractPercents,
  extractYears,
  extractFoundingYears,
  extractExperienceYears,
  extractGuaranteeClaims,
  containsPhrase,
};
