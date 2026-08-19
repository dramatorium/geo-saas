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

/**
 * Kilitlenebilir kritik alanlar.
 *
 * ⚠️⚠️ `offerings` ve `certifications` LİSTEDEN ÇIKARILDI (08-19 hata
 *    düzeltmesi). Liste dokuz alan sunuyordu, doğrulayıcı üçünü uyguluyordu;
 *    kalanların altısı kilitliyken değerleri üretilen metinde düz geçiyor ve
 *    SESSİZCE kabul ediliyordu (ölçüldü). Dördü (`address`, `legalName`,
 *    `warrantyTerms`, `deliveryTerms`) artık gerçekten uygulanıyor
 *    (validator.js → checkLockedFields), ikisi ise UYGULANAMAZ:
 *
 *      · İkisinin de bir YER TUTUCUSU yok. Kilidin tanımı "değeri yazma, yer
 *        tutucuyu yaz"; jetonu olmayan alanda söylenecek bir şey kalmıyor.
 *        Jeton eklemek tek başına yetmez: `[HIZMETLER]` bir LİSTEYİ temsil eder,
 *        cümlenin içine deterministik olarak yerleştirilemez ("[HIZMETLER]
 *        yapıyoruz" gibi bir cümle Türkçe olmaz).
 *      · `aiWriter.buildBrandContext` bu ikisini kilit durumuna BAKMADAN
 *        prompt"a tam değeriyle veriyordu, yani kilit prompt tarafında da
 *        hiçbir şey yapmıyordu.
 *      · Kapalı dünya bu iki alanı ZATEN koruyor ve kilitten bağımsız
 *        uyguluyor: profilde tanımlı olmayan hizmet/sertifika iddiası
 *        BRAND_SERVICE_UNKNOWN / BRAND_CERTIFICATION_UNKNOWN ile bloklanıyor.
 *
 *    Uygulanmayan bir kilidi listede bırakmak, olmayan bir korumayı satmaktı.
 *
 * ⚠️ PANELDE HÂLÂ DOKUZ KUTU VAR (`panel/08-studio.js` → STUDIO_KILITLENEBILIR).
 *    Bu turda panel dosyalarına dokunulmadı; o iki kutu işaretlenip
 *    kaydedilirse `brandProfile.setLockedFields` 400 döner ve hata mesajı izin
 *    verilen alanları TEK TEK yazar. Sessiz bir yalan yerine gürültülü bir
 *    ret; yine de panel listesinden bu iki madde ÇIKARILMALI.
 *
 * ⚠️ `serviceAreas` bilerek EKLENMEDİ: jetonu var ama kilit talebi yok ve
 *    listeye eklemek panel ile ters yönde bir ayrışma daha üretirdi.
 */
export const LOCKABLE_FIELDS = Object.freeze([
  'phone', 'email', 'address', 'legalName', 'foundingYear',
  'warrantyTerms', 'deliveryTerms',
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
