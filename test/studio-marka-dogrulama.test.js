/**
 * Kapı 2 — Marka doğrulayıcısı (kapalı dünya).
 *
 * ⚠️⚠️ BU DOSYA ÜRÜNÜN DÜRÜSTLÜK SÖZÜNÜ KİLİTLİYOR. Buradaki her test bir
 *    "uydurma" sınıfını temsil ediyor: yanlış telefon (müşterinin telefonu
 *    çalmaz), uydurma fiyat (ticari zarar), olmayan garanti (hukuki risk),
 *    uydurma sertifika (itibar riski).
 *
 * ⚠️ DOĞRULAMA BİR LLM"E SORULMUYOR: aşağıdaki testlerin hiçbiri ağ istemiyor.
 *    Mekanik çıkarım + profille karşılaştırma. Uyduran sistemin kendi
 *    uydurmasını denetlemesi bir kontrol değildir.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { extractMoney, extractGuaranteeClaims, extractFoundingYears, extractPhones } from '../services/brand/factExtractors.js';

import { summarizeValidation, validateDraft, checkDeclaredClaims, checkLockedFields } from '../services/brand/validator.js';

const PROFIL = Object.freeze({
  legalName: 'Örnek Yapı Ltd. Şti.',
  phone: '+90 212 000 00 00',
  email: 'bilgi@ornek.com',
  address: 'Kadıköy, İstanbul',
  serviceAreas: ['İstanbul', 'Kocaeli'],
  offerings: [
    { name: 'Çatı yalıtımı', price: '12500 TL' },
    { name: 'Dış cephe boyama', price: '8000 TL' },
  ],
  foundingYear: 2010,
  certifications: [{ name: 'ISO 9001', issuer: 'TSE', year: 2015 }],
  bannedPhrases: ['en ucuz'],
  disallowedClaims: ['sektörün lideri'],
  lockedFields: ['phone', 'email', 'foundingYear'],
});

/** AI kaynaklı içerik için zorunlu beyan bloğu (boş ama VAR). */
const BOS_BEYAN = { services: [], certifications: [], people: [], brands: [] };

function kodlar(sonuc) {
  return sonuc.issues.map((i) => i.code);
}

function engelleyen(sonuc) {
  return sonuc.issues.filter((i) => i.severity === 'error').map((i) => i.code);
}

// ───────────────────────────── telefon ─────────────────────────────

test('YANLIŞ TELEFON reddedilir', () => {
  const sonuc = validateDraft({
    profile: PROFIL,
    seo: { title: 'İletişim', metaDescription: 'Bizi 0216 999 99 99 numarasından arayın.' },
  });
  assert.equal(sonuc.passed, false);
  assert.ok(kodlar(sonuc).includes('BRAND_PHONE_MISMATCH'));
});

test('profildeki telefonun FARKLI YAZIMI kabul edilir', () => {
  // "+90 212 000 00 00" ile "0212 000 00 00" aynı numaradır.
  const sonuc = validateDraft({
    profile: PROFIL,
    seo: { metaDescription: 'Bizi 0212 000 00 00 numarasından arayabilirsiniz.' },
  });
  assert.ok(!kodlar(sonuc).includes('BRAND_PHONE_MISMATCH'), 'aynı numaranın farklı yazımı hata sayılmamalı');
});

test('profilde telefon YOKKEN içerikte telefon geçmesi reddedilir (kapalı dünya)', () => {
  const sonuc = validateDraft({
    profile: { ...PROFIL, phone: null, lockedFields: [] },
    seo: { metaDescription: 'Bizi 0216 111 11 11 numarasından arayın.' },
  });
  assert.equal(sonuc.passed, false);
  assert.ok(kodlar(sonuc).includes('BRAND_PHONE_UNSUPPORTED'));
});

// ───────────────────────── yer tutucular ─────────────────────────

test('YER TUTUCU deterministik olarak DOLDURULUR ve doğrulamayı geçer', () => {
  const sonuc = validateDraft({
    profile: PROFIL,
    origin: 'GENERATED_DRAFT',
    claims: BOS_BEYAN,
    seo: { metaDescription: 'Bizimle [TELEFON] üzerinden iletişime geçebilirsiniz.' },
  });
  assert.equal(sonuc.passed, true, JSON.stringify(sonuc.issues));
  assert.match(sonuc.resolvedText, /\+90 212 000 00 00/);
  assert.ok(!sonuc.resolvedText.includes('[TELEFON]'));
});

test('karşılığı olmayan yer tutucu YAYINLANMAZ (boş dizeye çevrilmez)', () => {
  const sonuc = validateDraft({
    profile: { ...PROFIL, warrantyTerms: null },
    origin: 'GENERATED_DRAFT',
    claims: BOS_BEYAN,
    seo: { metaDescription: 'Koşullarımız: [GARANTI_KOSULLARI]' },
  });
  assert.equal(sonuc.passed, false);
  assert.ok(kodlar(sonuc).includes('BRAND_PLACEHOLDER_UNRESOLVED'));
  // Yarım cümle canlıya çıkmasın: jeton metinde AYNEN durmalı.
  assert.ok(sonuc.resolvedText.includes('[GARANTI_KOSULLARI]'));
});

test('uydurma yer tutucu reddedilir', () => {
  const sonuc = validateDraft({
    profile: PROFIL,
    origin: 'GENERATED_DRAFT',
    claims: BOS_BEYAN,
    seo: { metaDescription: 'Kampanya: [INDIRIM_ORANI]' },
  });
  assert.ok(kodlar(sonuc).includes('BRAND_PLACEHOLDER_UNKNOWN'));
});

// ───────────────────────── kilitli alanlar ─────────────────────────

test('KİLİTLİ ALAN: AI doğru numarayı yazsa BİLE reddedilir', () => {
  // Bugün doğru yazması yarın doğru yazacağının garantisi değil; kilit tam
  // olarak bu belirsizliği ortadan kaldırmak için var.
  const sonuc = validateDraft({
    profile: PROFIL,
    origin: 'GENERATED_DRAFT',
    claims: BOS_BEYAN,
    seo: { metaDescription: 'Bizi +90 212 000 00 00 numarasından arayın.' },
  });
  assert.equal(sonuc.passed, false);
  assert.ok(kodlar(sonuc).includes('BRAND_LOCKED_FIELD_LITERAL'));
});

test('kilitli alan kuralı İNSAN yazımına uygulanmaz (değer profille eşleşiyorsa)', () => {
  const sonuc = validateDraft({
    profile: PROFIL,
    origin: 'HUMAN',
    seo: { metaDescription: 'Bizi +90 212 000 00 00 numarasından arayın.' },
  });
  assert.equal(sonuc.passed, true, JSON.stringify(sonuc.issues));
});

test('kilitli kuruluş yılı AI tarafından yazılamaz', () => {
  const sonuc = validateDraft({
    profile: PROFIL,
    origin: 'GENERATED_DRAFT',
    claims: BOS_BEYAN,
    seo: { metaDescription: '2010 yılında kurulduk.' },
  });
  assert.ok(kodlar(sonuc).includes('BRAND_LOCKED_FIELD_LITERAL'));
});

// ───────────────────────────── fiyat ─────────────────────────────

test('UYDURMA FİYAT reddedilir', () => {
  const sonuc = validateDraft({
    profile: PROFIL,
    seo: { metaDescription: 'Çatı yalıtımı 4.999 TL"den başlayan fiyatlarla.' },
  });
  assert.equal(sonuc.passed, false);
  assert.ok(kodlar(sonuc).includes('BRAND_PRICE_MISMATCH'));
});

test('profildeki fiyat kabul edilir', () => {
  const sonuc = validateDraft({
    profile: PROFIL,
    seo: { metaDescription: 'Çatı yalıtımı 12500 TL.' },
  });
  assert.ok(!kodlar(sonuc).includes('BRAND_PRICE_MISMATCH'));
  assert.ok(!kodlar(sonuc).includes('BRAND_PRICE_UNSUPPORTED'));
});

test('profilde hiç fiyat yokken fiyat geçmesi reddedilir', () => {
  const sonuc = validateDraft({
    profile: { ...PROFIL, offerings: [{ name: 'Çatı yalıtımı' }] },
    seo: { metaDescription: 'Fiyatımız 5.000 TL.' },
  });
  assert.ok(kodlar(sonuc).includes('BRAND_PRICE_UNSUPPORTED'));
});

test('UYDURMA İNDİRİM reddedilir', () => {
  const sonuc = validateDraft({
    profile: PROFIL,
    seo: { metaDescription: 'Bu ay %20 indirim fırsatı!' },
  });
  assert.equal(sonuc.passed, false);
  assert.ok(kodlar(sonuc).includes('BRAND_DISCOUNT_UNSUPPORTED'));
});

test('indirim bağlamı YOKSA yüzde ifadesi indirim sayılmaz', () => {
  const sonuc = validateDraft({
    profile: PROFIL,
    seo: { metaDescription: 'Yalıtım ısı kaybını %30 azaltır.' },
  });
  assert.ok(!kodlar(sonuc).includes('BRAND_DISCOUNT_UNSUPPORTED'));
});

// ─────────────────────── kuruluş yılı / deneyim ───────────────────────

test('YANLIŞ KURULUŞ YILI reddedilir', () => {
  const sonuc = validateDraft({
    profile: { ...PROFIL, lockedFields: [] },
    seo: { metaDescription: '1995 yılında kurulduk.' },
  });
  assert.equal(sonuc.passed, false);
  assert.ok(kodlar(sonuc).includes('BRAND_FOUNDING_YEAR_MISMATCH'));
});

test('kuruluş yılı OLMAYAN profilde yıl iddiası reddedilir', () => {
  const sonuc = validateDraft({
    profile: { ...PROFIL, foundingYear: null, lockedFields: [] },
    seo: { metaDescription: '2005 yılında kurulduk.' },
  });
  assert.ok(kodlar(sonuc).includes('BRAND_FOUNDING_YEAR_UNSUPPORTED'));
});

test('sıradan bir yıl KURULUŞ iddiası sayılmaz', () => {
  // "2024 yazında yaptığımız proje" bir kuruluş iddiası değildir.
  const sonuc = validateDraft({
    profile: { ...PROFIL, lockedFields: [] },
    seo: { metaDescription: '2024 yazında tamamladığımız proje.' },
  });
  assert.ok(!kodlar(sonuc).includes('BRAND_FOUNDING_YEAR_MISMATCH'));
});

test('firma yaşını aşan deneyim iddiası UYARI üretir (onayı engellemez)', () => {
  const sonuc = validateDraft({
    profile: { ...PROFIL, lockedFields: [] },
    seo: { metaDescription: '40 yıllık deneyimimizle hizmetinizdeyiz.' },
  });
  assert.ok(kodlar(sonuc).includes('BRAND_EXPERIENCE_EXCEEDS_AGE'));
  assert.ok(!engelleyen(sonuc).includes('BRAND_EXPERIENCE_EXCEEDS_AGE'), 'uyarı onayı engellememeli');
});

// ───────────────────────────── garanti ─────────────────────────────

test('GARANTİ İDDİASI, profilde garanti koşulu yoksa reddedilir', () => {
  const sonuc = validateDraft({
    profile: { ...PROFIL, warrantyTerms: null },
    seo: { metaDescription: '%100 başarı garantisi veriyoruz.' },
  });
  assert.equal(sonuc.passed, false);
  assert.ok(kodlar(sonuc).includes('BRAND_GUARANTEE_UNSUPPORTED'));
  assert.match(summarizeValidation(sonuc), /^VALIDATION_FAILED/);
  assert.match(summarizeValidation(sonuc), /incelemeye alındı/);
});

test('profilde garanti koşulu VARSA garanti ifadesi geçebilir', () => {
  const sonuc = validateDraft({
    profile: { ...PROFIL, warrantyTerms: '2 yıl işçilik garantisi.' },
    seo: { metaDescription: 'İşçilik garantisi sunuyoruz.' },
  });
  assert.ok(!kodlar(sonuc).includes('BRAND_GUARANTEE_UNSUPPORTED'));
});

// ─────────────────── yasaklı ifade / onaylanmayan iddia ───────────────────

test('YASAKLI İFADE yakalanır', () => {
  const sonuc = validateDraft({
    profile: PROFIL,
    seo: { metaDescription: 'Şehrin en ucuz yalıtım firması.' },
  });
  assert.equal(sonuc.passed, false);
  assert.ok(kodlar(sonuc).includes('BRAND_BANNED_PHRASE'));
});

test('yasaklı ifade TÜRKÇE büyük harfle yazılsa da yakalanır', () => {
  // ⚠️ Varsayılan toLowerCase() Türkçe"de "I" → "i" yapar; doğru küçültme
  //    olmadan "EN UCUZ" araması sessizce ıskalardı.
  const sonuc = validateDraft({
    profile: { ...PROFIL, bannedPhrases: ['ısı yalıtımı bedava'] },
    seo: { metaDescription: 'ISI YALITIMI BEDAVA kampanyası!' },
  });
  assert.ok(kodlar(sonuc).includes('BRAND_BANNED_PHRASE'), 'Türkçe küçültme yapılmamış');
});

test('onaylanmayan iddia yakalanır', () => {
  const sonuc = validateDraft({
    profile: PROFIL,
    seo: { metaDescription: 'Biz sektörün lideri konumundayız.' },
  });
  assert.ok(kodlar(sonuc).includes('BRAND_DISALLOWED_CLAIM'));
});

// ─────────────────────── beyan edilen iddialar ───────────────────────

test('AI içeriği BEYAN BLOĞU OLMADAN doğrulanamaz', () => {
  const sonuc = validateDraft({
    profile: PROFIL,
    origin: 'GENERATED_DRAFT',
    seo: { metaDescription: 'Hizmetlerimiz hakkında bilgi alın.' },
  });
  assert.equal(sonuc.passed, false);
  assert.ok(kodlar(sonuc).includes('BRAND_CLAIMS_MISSING'));
});

test('profilde OLMAYAN hizmet iddiası reddedilir', () => {
  const sonuc = validateDraft({
    profile: PROFIL,
    origin: 'GENERATED_DRAFT',
    claims: { ...BOS_BEYAN, services: ['Asansör bakımı'] },
    seo: { metaDescription: 'Asansör bakımı da yapıyoruz.' },
  });
  assert.equal(sonuc.passed, false);
  assert.ok(kodlar(sonuc).includes('BRAND_SERVICE_UNKNOWN'));
});

test('profildeki hizmet iddiası kabul edilir', () => {
  const sonuc = validateDraft({
    profile: PROFIL,
    origin: 'GENERATED_DRAFT',
    claims: { ...BOS_BEYAN, services: ['Çatı yalıtımı'] },
    seo: { metaDescription: 'Çatı yalıtımı hizmeti veriyoruz.' },
  });
  assert.equal(sonuc.passed, true, JSON.stringify(sonuc.issues));
});

test('UYDURMA SERTİFİKA reddedilir', () => {
  const sonuc = validateDraft({
    profile: PROFIL,
    origin: 'GENERATED_DRAFT',
    claims: { ...BOS_BEYAN, certifications: ['ISO 14001'] },
    seo: { metaDescription: 'Sertifikalıyız.' },
  });
  assert.ok(kodlar(sonuc).includes('BRAND_CERTIFICATION_UNKNOWN'));
});

test('uydurma kişi adı reddedilir', () => {
  const sonuc = validateDraft({
    profile: PROFIL,
    origin: 'GENERATED_DRAFT',
    claims: { ...BOS_BEYAN, people: ['Dr. Ahmet Yılmaz'] },
    seo: { metaDescription: 'Uzmanımız anlatıyor.' },
  });
  assert.ok(kodlar(sonuc).includes('BRAND_PERSON_UNKNOWN'));
});

// ─────────────────────── site içi çelişki ───────────────────────

test('başka sayfayla ÇELİŞEN telefon uyarı üretir', () => {
  const sonuc = validateDraft({
    profile: { ...PROFIL, phone: '+90 212 000 00 00', lockedFields: [] },
    seo: { metaDescription: 'Bizi 0212 000 00 00 numarasından arayın.' },
    siteFacts: [{ canonicalUrl: 'https://ornek.com/iletisim', phones: ['0216 555 55 55'] }],
  });
  assert.ok(kodlar(sonuc).includes('BRAND_CONTRADICTS_SITE'));
});

test('tutarlı sayfalarda çelişki uyarısı ÜRETİLMEZ', () => {
  const sonuc = validateDraft({
    profile: { ...PROFIL, lockedFields: [] },
    seo: { metaDescription: 'Bizi 0212 000 00 00 numarasından arayın.' },
    siteFacts: [{ canonicalUrl: 'https://ornek.com/iletisim', phones: ['+90 212 000 00 00'] }],
  });
  assert.ok(!kodlar(sonuc).includes('BRAND_CONTRADICTS_SITE'));
});

// ─────────────────────── HTML güvenliği ───────────────────────

test('güvensiz HTML doğrulamayı DÜŞÜRÜR', () => {
  const sonuc = validateDraft({
    profile: PROFIL,
    seo: {},
    bodyHtml: '<p>Merhaba</p><script>alert(1)</script>',
  });
  assert.equal(sonuc.passed, false);
  assert.ok(kodlar(sonuc).includes('HTML_UNSAFE_CONTENT'));
  assert.ok(!sonuc.safeHtml.includes('script'), 'temizlenmiş HTML geri verilmeli');
});

test('İŞARETLEME İÇİNE GİZLENMİŞ telefon da yakalanır', () => {
  // Görünmeyen ama sayfada duran bir numara, kullanıcıya görünmediği için
  // gözden kaçar; doğrulama görünür metin üzerinden çalıştığı için
  // `htmlToText` blok ayırıcı koymasaydı bu numara bitişik yazıyla birleşip
  // kaçabilirdi.
  const sonuc = validateDraft({
    profile: PROFIL,
    seo: {},
    bodyHtml: '<table><tr><td>Telefon</td><td>0216 999 99 99</td></tr></table>',
  });
  assert.ok(kodlar(sonuc).includes('BRAND_PHONE_MISMATCH'));
});

// ─────────────────────── temiz durum ───────────────────────

test('temiz içerik doğrulamayı geçer', () => {
  const sonuc = validateDraft({
    profile: PROFIL,
    origin: 'GENERATED_DRAFT',
    claims: { ...BOS_BEYAN, services: ['Çatı yalıtımı'] },
    seo: {
      title: 'Çatı Yalıtımı Hizmeti',
      metaDescription: 'İstanbul ve Kocaeli"de çatı yalıtımı. Bize [TELEFON] üzerinden ulaşın.',
    },
    bodyHtml: '<h2>Çatı yalıtımı</h2><p>Isı kaybını azaltır.</p>',
  });
  assert.equal(sonuc.passed, true, JSON.stringify(sonuc.issues));
  assert.equal(sonuc.blockingCount, 0);
  assert.equal(summarizeValidation(sonuc), 'Doğrulama geçildi.');
});

test('profil YOKSA kritik olgu içeren içerik geçemez', () => {
  const sonuc = validateDraft({
    profile: null,
    seo: { metaDescription: 'Bizi 0212 111 11 11 numarasından arayın, fiyat 5.000 TL.' },
  });
  assert.equal(sonuc.passed, false);
  assert.ok(kodlar(sonuc).includes('BRAND_PHONE_UNSUPPORTED'));
  assert.ok(kodlar(sonuc).includes('BRAND_PRICE_UNSUPPORTED'));
});

test('doğrulama raporu DENETLENEBİLİR (sürüm + zaman + kod listesi)', () => {
  const sonuc = validateDraft({ profile: PROFIL, seo: { title: 'X' } });
  assert.equal(typeof sonuc.validatorVersion, 'number');
  assert.match(sonuc.checkedAt, /^\d{4}-\d{2}-\d{2}T/);
  assert.ok(Array.isArray(sonuc.issues));
});

/* ═══════════ 08-17: TURKCE YAZIM VARYANTLARI ═══════════
   Karsit inceleme turunda olculdu. Cikaricilar Turkce pazarin en yaygin
   yazimlarini kaciriyordu; kural en cok tetiklenmesi gereken bicimde hic
   tetiklenmiyordu. Yanlis NEGATIF, yani sessiz kacak: en tehlikeli tur.
   Tablo halinde yaziliyor cunku asil deger tek tek orneklerde degil,
   varyantlarin KAPSAMINDA. */

test('PARA: son-ek simge de cikariliyor (1.500₺ ile 1.500 TL ayni kapida)', () => {
  const varyantlar = ['1500₺', '1.500 ₺', '4.999,90₺', '250€', '250 $', '49.999 TL', '₺1.500'];
  const kacanlar = varyantlar.filter((v) => extractMoney(v).length === 0);
  assert.deepEqual(
    kacanlar,
    [],
    'su para yazimlari hic cikarilmiyor, yani uydurma fiyat kapali dunya kuralina takilmadan gecer: ' +
      kacanlar.join(' | '),
  );
});

test('GARANTI: BUYUK HARFLI Turkce iddialar da yakalaniyor (İ tuzagi)', () => {
  /* JS'in Unicode basit harf katlamasinda `İ` (U+0130) `i`ye KATLANMAZ, yani
     `/garanti/i` "GARANTİ" ile eslesmiyordu. Turkce pazarlama metinlerinde
     baslik ve hero satiri cogunlukla BUYUK HARF yazilir. */
  const varyantlar = [
    'KESİN SONUÇ GARANTİSİ',
    'PARA İADE GARANTİSİ VERİYORUZ',
    'GARANTI VERIYORUZ',
    '%100 BAŞARI GARANTİSİ',
    'kesin sonuç garantisi',
  ];
  const kacanlar = varyantlar.filter((v) => extractGuaranteeClaims(v).length === 0);
  assert.deepEqual(kacanlar, [], 'su garanti iddialari yakalanmiyor: ' + kacanlar.join(' | '));
});

test('KURULUS YILI: yaygin Turkce yazimlarin hepsi yakalaniyor', () => {
  const beklenen = [
    ["1998'den beri", 1998],
    ['1998 yılında kurulduk', 1998],
    ['2010 yılından itibaren hizmet veriyoruz', 2010],
    ["1998'de kurulduk", 1998],
    ['2001 senesinden bu yana', 2001],
    ['Kuruluş yılımız 1998', 1998],
    ['1998 YILINDA KURULDUK', 1998],
    ['KURULUŞ YILIMIZ 1998', 1998],
  ];
  const kacanlar = beklenen.filter(([metin, yil]) => !extractFoundingYears(metin).includes(yil));
  assert.deepEqual(
    kacanlar.map(([m]) => m),
    [],
    'su yazimlarda kurulus yili cikarilmiyor, yani yanlis yil sessizce geciyor',
  );
});

test('TELEFON: tarih araligi ve siparis numarasi telefon sayilmiyor', () => {
  /* PHONE_RE sinifi nokta ve tireyi ayirt etmeden yutuyordu. Profilde telefon
     varsa BRAND_PHONE_MISMATCH, yoksa BRAND_PHONE_UNSUPPORTED cikiyordu;
     ikisi de BLOKLAYICI. Yani tarih araligi iceren tamamen durust bir sayfa
     onaylanamiyor ve kullanici anlamsiz bir hata goruyordu. */
  const telefonDegil = [
    'Sözleşme 01.01.2020 - 31.12.2024 arası geçerlidir',
    '2020 2021 2022 2023 yılları',
    'Sipariş no: 1234567890123',
  ];
  const yanlisPozitif = telefonDegil.filter((v) => extractPhones(v).length > 0);
  assert.deepEqual(yanlisPozitif, [], 'telefon olmayan diziler telefon sayiliyor: ' + yanlisPozitif.join(' | '));

  // ⚠️ Gercek numaralar HALA calismali: dar bir duzeltme genis bir kor nokta acmasin.
  const telefon = ['0216 123 45 67', '+90 212 000 00 00', '02161234567', '(0216) 123 45 67'];
  const kacanlar = telefon.filter((v) => extractPhones(v).length === 0);
  assert.deepEqual(kacanlar, [], 'gercek numaralar artik cikarilmiyor: ' + kacanlar.join(' | '));
});

test('BEYAN: marka adlari denetleniyor ve UST-DIZE kacagi kapali', () => {
  /* `claims.brands` sozlesmede ve yorumda vardi, kodda YOKTU: "Siemens yetkili
     servisi" sifir bulguyla geciyordu. Ayrica alt-dize eslesmesi iki yonlu
     oldugu icin profilde "temizlik" varken "asbest sokumu ve temizlik" iddiasi
     da geciyordu (daha GENIS bir iddia). */
  const profil = {
    legalName: 'Örnek Yapı',
    offerings: [{ name: 'temizlik' }],
    certifications: [{ name: 'ISO 9001' }],
  };
  const cagir = (claims) => checkDeclaredClaims({ profile: profil, claims, origin: 'GENERATED_DRAFT' });

  assert.ok(
    cagir({ services: [], certifications: [], people: [], brands: ['Siemens yetkili servisi'] })
      .some((i) => i.code === 'BRAND_NAME_UNKNOWN'),
    'yetkisiz marka iddiasi bulgu uretmiyor',
  );
  assert.ok(
    cagir({ services: ['asbest sokumu ve temizlik'], certifications: [], people: [], brands: [] })
      .some((i) => i.code === 'BRAND_SERVICE_UNKNOWN'),
    'profildekinden GENIS hizmet iddiasi geciyor (ust-dize kacagi)',
  );
  assert.ok(
    cagir({ services: [], certifications: ['ISO 9001 ve ISO 14001'], people: [], brands: [] })
      .some((i) => i.code === 'BRAND_CERTIFICATION_UNKNOWN'),
    'profildekinden GENIS sertifika iddiasi geciyor',
  );

  // ⚠️ Kacis yolu duruyor: sertifika/hizmet olarak beyan edilmis marka gecmeli.
  assert.deepEqual(
    cagir({ services: [], certifications: [], people: [], brands: ['ISO 9001'] }),
    [],
    'profilde tanimli bir ad marka olarak beyan edilince de gecmeli',
  );
});

test('KILITLI KURULUS YILI: metinde yer tutucu olsa BILE duz yil ihlal', () => {
  /* Telefon ve e-postada boyle bir muafiyet yok; uc kilitli alandan biri kendi
     belgelenmis kuralini uygulamiyordu. */
  const profil = { foundingYear: 2010, lockedFields: ['foundingYear'] };
  const bulgular = checkLockedFields({
    profile: profil,
    rawText: "Kurulus: [KURULUS_YILI]. Ayrica 1990'dan beri hizmette.",
    origin: 'GENERATED_DRAFT',
  });
  assert.ok(
    bulgular.some((i) => i.code === 'BRAND_LOCKED_FIELD_LITERAL'),
    'yer tutucu varken duz yil serbest kaliyor; kilit tam bunu engellemek icin var',
  );
});
