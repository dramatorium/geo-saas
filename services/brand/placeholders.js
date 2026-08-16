/**
 * KİLİTLİ MARKA DEĞERLERİ İÇİN DETERMİNİSTİK YERLEŞTİRME.
 *
 * ⚠️⚠️ ÜRÜN KARARI: sıfır tolerans gereken alanlarda modele SERBESTLİK
 *    VERİLMİYOR. Telefon, e-posta, adres, kuruluş yılı, garanti ve teslimat
 *    koşulları model tarafından YAZILMIYOR; model yalnız bir YER TUTUCU
 *    bırakıyor, gerçek değeri sistem sonradan koyuyor.
 *
 *      Model  : "Bizimle [TELEFON] üzerinden iletişime geçebilirsiniz."
 *      Sistem : "Bizimle +90 212 000 00 00 üzerinden iletişime geçebilirsiniz."
 *
 *    Sebep basit: bir dil modeli rakam üretirken bazen doğru, bazen yakın,
 *    bazen tamamen uydurma bir sayı üretir ve "yakın" telefon numarası
 *    müşterinin telefonunun çalmaması demektir. Doğruluğu istatistiğe
 *    bırakamayacağımız alanlarda üretimi tamamen devre dışı bırakıyoruz.
 *
 * ⚠️ YER TUTUCU ÇÖZÜLEMEZSE METİN YAYINLANMAZ. Profilde karşılığı olmayan bir
 *    yer tutucu sessizce boş dizeye çevrilseydi "Bizimle  üzerinden iletişime
 *    geçebilirsiniz" gibi bir cümle canlıya çıkardı. Çözülemeyen yer tutucu
 *    DOĞRULAMA HATASIDIR (kapalı dünya kuralı).
 */

/** Yer tutucu → BrandProfile alanı. Yalnız bu sekiz jeton tanınır. */
export const PLACEHOLDERS = Object.freeze({
  '[TELEFON]': 'phone',
  '[EPOSTA]': 'email',
  '[ADRES]': 'address',
  '[FIRMA_ADI]': 'legalName',
  '[KURULUS_YILI]': 'foundingYear',
  '[GARANTI_KOSULLARI]': 'warrantyTerms',
  '[TESLIMAT_KOSULLARI]': 'deliveryTerms',
  '[HIZMET_BOLGELERI]': 'serviceAreas',
});

/** Kilitlenebilir kritik alanlar. */
export const LOCKABLE_FIELDS = Object.freeze([
  'phone', 'email', 'address', 'legalName', 'foundingYear',
  'warrantyTerms', 'deliveryTerms', 'offerings', 'certifications',
]);

const TOKEN_RE = /\[[A-Z_]+\]/g;

/** Profil alanının metne dönüşmüş hali (yoksa null). */
export function fieldToText(profile, field) {
  if (!profile) return null;
  const value = profile[field];
  if (value === null || value === undefined) return null;
  if (field === 'serviceAreas') {
    const list = Array.isArray(value) ? value.filter((v) => typeof v === 'string' && v.trim()) : [];
    return list.length ? list.join(', ') : null;
  }
  if (field === 'foundingYear') {
    return Number.isInteger(value) ? String(value) : null;
  }
  const text = String(value).trim();
  return text || null;
}

/** Metinde geçen TÜM yer tutucular (tanınmayanlar dâhil). */
export function findPlaceholders(text) {
  const found = String(text || '').match(TOKEN_RE);
  return found ? [...new Set(found)] : [];
}

/**
 * Yer tutucuları gerçek değerlerle DETERMİNİSTİK olarak doldurur.
 *
 * @returns {{ text:string, resolved:string[], unresolved:string[], unknown:string[] }}
 *   unresolved : tanınan ama profilde karşılığı OLMAYAN jeton (kapalı dünya ihlali)
 *   unknown    : hiç tanınmayan jeton (model uydurmuş)
 */
export function resolvePlaceholders(text, profile) {
  const input = typeof text === 'string' ? text : '';
  const resolved = new Set();
  const unresolved = new Set();
  const unknown = new Set();

  const output = input.replace(TOKEN_RE, (token) => {
    const field = PLACEHOLDERS[token];
    if (!field) {
      unknown.add(token);
      return token; // dokunma: doğrulama bunu hata olarak raporlayacak
    }
    const value = fieldToText(profile, field);
    if (value === null) {
      unresolved.add(token);
      return token; // BOŞ DİZEYE ÇEVİRMİYORUZ (yarım cümle canlıya çıkmasın)
    }
    resolved.add(token);
    return value;
  });

  return {
    text: output,
    resolved: [...resolved],
    unresolved: [...unresolved],
    unknown: [...unknown],
  };
}

/** Bir alan kilitli mi? */
export function isLocked(profile, field) {
  const locked = Array.isArray(profile?.lockedFields) ? profile.lockedFields : [];
  return locked.includes(field);
}

/** Kilitli alanların hangi yer tutucuyla temsil edildiği (prompt için). */
export function lockedPlaceholderMap(profile) {
  const map = {};
  for (const [token, field] of Object.entries(PLACEHOLDERS)) {
    if (isLocked(profile, field)) map[token] = field;
  }
  return map;
}

export default {
  PLACEHOLDERS,
  LOCKABLE_FIELDS,
  fieldToText,
  findPlaceholders,
  resolvePlaceholders,
  isLocked,
  lockedPlaceholderMap,
};
