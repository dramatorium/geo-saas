/**
 * Meta Conversions API kurulum doğrulayıcısı.
 *
 * ⚠️⚠️ NEDEN VAR. Kimlik ve jeton `.env`e yapıştırıldıktan sonra kurulumun
 *    çalışıp çalışmadığını anlamanın tek yolu gerçek trafik beklemekti; üstelik
 *    CAPI fire-and-forget olduğu için YANLIŞ yapılandırma da SESSİZ kalıyor
 *    (olay gider gibi görünür, Meta 400 döner, kimse görmez). Bu betik o
 *    sessizliği kırıyor: tek bir test olayı gönderip Meta'nın HAM yanıtını
 *    basıyor.
 *
 * ⚠️⚠️ GERÇEK RAPORLARA YAZMAZ. `--test-kodu` verilirse olay yalnız Events
 *    Manager'ın "Test Events" sekmesinde görünür. Kod verilmezse olay GERÇEK
 *    sayılır; o yüzden betik kodsuz çalıştırıldığında açıkça uyarıyor ve
 *    onay istiyor.
 *
 * KULLANIM
 *   node scripts/meta-capi-dogrula.mjs --test-kodu TEST12345
 *   node scripts/meta-capi-dogrula.mjs --test-kodu TEST12345 --olay Lead
 *   node scripts/meta-capi-dogrula.mjs --gercek        (gerçek olay gönderir)
 *
 * Test kodu: Events Manager > Veri Kaynakları > (piksel) > Test Events sekmesi.
 *
 * ⚠️ `.env` OKUNUYOR (config/env.js üzerinden), yani betik canlı sunucuda da
 *    aynı yapılandırmayı görüyor. Yerelde koşarsan yerel `.env` geçerli.
 */

import process from 'node:process';
import env from '../config/env.js';
import {
  OLAYLAR,
  yapilandirildiMi,
  kullaniciVerisi,
  olayGonder,
} from '../services/attribution/metaCapi.js';

/* ——— Argümanlar ——— */
const argv = process.argv.slice(2);
const arg = (ad) => {
  const i = argv.indexOf(`--${ad}`);
  return i > -1 ? argv[i + 1] : null;
};
const bayrak = (ad) => argv.includes(`--${ad}`);

const testKodu = arg('test-kodu') || env.META_CAPI_TEST_EVENT_CODE || null;
const gercek = bayrak('gercek');
const olayAdi = arg('olay') || OLAYLAR.ILGI;

const yaz = (...a) => console.log(...a);
const cizgi = () => yaz('─'.repeat(64));

/* ——— 1) YAPILANDIRMA ——— */
cizgi();
yaz(' META CONVERSIONS API — KURULUM DOĞRULAMASI');
cizgi();

const piksel = String(env.META_PIXEL_ID || '').trim();
const jeton = String(env.META_CAPI_ACCESS_TOKEN || '').trim();

yaz(`  META_PIXEL_ID             = ${piksel || '[boş]'}`);
yaz(`  META_CAPI_ACCESS_TOKEN    = ${jeton ? `[dolu, ${jeton.length} karakter]` : '[boş]'}`);
yaz(`  META_CAPI_API_VERSION     = ${env.META_CAPI_API_VERSION}`);
yaz(`  META_CAPI_TEST_EVENT_CODE = ${env.META_CAPI_TEST_EVENT_CODE || '[boş]'}`);
cizgi();

if (!yapilandirildiMi()) {
  yaz('  SONUÇ: YAPILANDIRILMAMIŞ. Hiçbir olay gönderilmiyor.');
  yaz('');
  if (!piksel) {
    yaz('  · META_PIXEL_ID boş.');
  } else if (!/^\d{10,20}$/.test(piksel)) {
    /* En sık hata: Google Ads kimliği ya da tam URL yapıştırılıyor. */
    yaz(`  · META_PIXEL_ID biçimi yanlış: ${JSON.stringify(piksel)}`);
    yaz('    Meta piksel kimliği YALNIZ RAKAM (10-20 hane). "AW-..." Google Ads kimliğidir.');
  }
  if (!jeton) yaz('  · META_CAPI_ACCESS_TOKEN boş.');
  yaz('');
  yaz('  ⚠️ Ayrıca public/cerez.js + landing/public/cerez.js içindeki META_PIKSEL');
  yaz('     sabitinin AYNI kimliği taşıdığından emin ol. Ayrışırsa tarayıcı bir');
  yaz('     piksele, sunucu başkasına yazar ve HER DÖNÜŞÜM İKİ KEZ sayılır.');
  cizgi();
  process.exit(1);
}

/* ——— 2) TARAYICI TARAFIYLA KİMLİK EŞLEŞMESİ ——— */
/* ⚠️ Bu kontrol betiğin en değerli parçası olabilir: iki taraf ayrıştığında
   hiçbir hata basılmıyor, olaylar akıyor, ama Meta onları eşleştiremiyor. */
const { readFileSync } = await import('node:fs');
const { fileURLToPath } = await import('node:url');
const path = (await import('node:path')).default;
const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let tarayiciKimligi = null;
try {
  const cerez = readFileSync(path.join(KOK, 'public/cerez.js'), 'utf8');
  tarayiciKimligi = (cerez.match(/var META_PIKSEL = '([^']*)'/) || [])[1] ?? null;
} catch { /* betik depo dışından koşuyorsa atla */ }

if (tarayiciKimligi !== null) {
  if (!tarayiciKimligi) {
    yaz('  ⚠️  UYARI: public/cerez.js içindeki META_PIKSEL BOŞ.');
    yaz('      Sunucu kanalı çalışır ama tarayıcı pikseli hiç yüklenmez:');
    yaz('      _fbp/_fbc yazılmaz, yeniden pazarlama kitlesi oluşmaz ve');
    yaz('      sunucu olayları en güçlü iki eşleştirme sinyalini kaybeder.');
    cizgi();
  } else if (tarayiciKimligi !== piksel) {
    yaz('  ✗  KRİTİK: TARAYICI VE SUNUCU FARKLI PİKSELE YAZIYOR.');
    yaz(`      cerez.js  : ${tarayiciKimligi}`);
    yaz(`      .env      : ${piksel}`);
    yaz('      event_id tekilleştirmesi çalışmaz, HER DÖNÜŞÜM İKİ KEZ sayılır');
    yaz('      ve teklif optimizasyonu yanlış öğrenir. Düzeltmeden yayına alma.');
    cizgi();
    process.exit(1);
  } else {
    yaz('  ✓  Tarayıcı ve sunucu aynı piksele yazıyor.');
  }
}

/* ——— 3) TEST OLAYI ——— */
if (!testKodu && !gercek) {
  yaz('');
  yaz('  DURDURULDU: test kodu verilmedi.');
  yaz('');
  yaz('  Test kodu olmadan gönderilen olay GERÇEK sayılır ve raporlara girer;');
  yaz('  bir doğrulama denemesinin gelir/dönüşüm raporunu kirletmesi istenmez.');
  yaz('');
  yaz('  Events Manager > Veri Kaynakları > (piksel) > Test Events sekmesinden');
  yaz('  kodu al ve şöyle koştur:');
  yaz('');
  yaz('     node scripts/meta-capi-dogrula.mjs --test-kodu TEST12345');
  yaz('');
  yaz('  Gerçekten gerçek olay göndermek istiyorsan: --gercek');
  cizgi();
  process.exit(1);
}

const olayKimligi = `dogrulama-${Date.now()}`;
yaz('');
yaz(`  Olay      : ${olayAdi}`);
yaz(`  event_id  : ${olayKimligi}`);
yaz(`  Kip       : ${testKodu ? `TEST (${testKodu}) — gerçek raporlara girmez` : 'GERÇEK — raporlara girer'}`);
yaz('');

/* ⚠️ Sahte ama BİÇİMİ GEÇERLİ veri: Meta biçim hatasını da 400 ile bildiriyor,
   yani boş `user_data` ile gönderirsek gerçek bir doğrulama yapmış olmayız. */
const kullanici = kullaniciVerisi({
  eposta: 'dogrulama@okamihub.com',
  telefon: '05321234567',
  ad: 'Dogrulama',
  soyad: 'Testi',
  sehir: 'İstanbul',
  postaKodu: '34000',
  ulke: 'Türkiye',
  ip: '85.105.0.1',
  tarayici: 'Mozilla/5.0 (okami-capi-dogrulama)',
});

const sonuc = await olayGonder({
  pikselKimligi: piksel,
  erisimJetonu: jeton,
  apiSurumu: env.META_CAPI_API_VERSION,
  testKodu,
  olay: olayAdi,
  olayKimligi,
  kaynakAdres: 'https://www.okamihub.com/',
  kullanici,
  ozelVeri: { content_name: 'CAPI kurulum doğrulaması' },
  /* Ham yanıtı görmek için kendi gönderici: `olayGonder` başarıda gövdeyi
     yutuyor (üretimde gerekmiyor), burada gerekiyor. */
  gonderFn: async (url, govde) => {
    const yanit = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(govde),
    });
    const metin = await yanit.text();
    if (!yanit.ok) {
      let mesaj = metin;
      try { mesaj = JSON.parse(metin)?.error?.message || metin; } catch { /* düz metin */ }
      const hata = new Error(mesaj);
      hata.response = { data: { error: { message: mesaj } } };
      throw hata;
    }
    yaz(`  Meta yanıtı: ${metin}`);
  },
});

cizgi();
if (sonuc.gonderildi) {
  yaz('  ✓ GÖNDERİLDİ.');
  yaz('');
  if (testKodu) {
    yaz('  Events Manager > Test Events sekmesinde olayı GÖRMELİSİN.');
    yaz('  Görünmüyorsa: test kodu yanlış piksele ait olabilir.');
  } else {
    yaz('  Olay gerçek raporlara girdi. Events Manager > Genel Bakış\'ta');
    yaz('  birkaç dakika içinde görünür.');
  }
  yaz('');
  yaz('  ⚠️ "events_received: 1" yanıtı olayın KABUL EDİLDİĞİNİ söyler,');
  yaz('     EŞLEŞTİĞİNİ değil. Eşleştirme kalitesini Events Manager\'daki');
  yaz('     "Olay eşleştirme kalitesi" puanından takip et.');
  yaz('');
  yaz('  SIRADAKİ: canlıda gerçek bir iletişim formu doldur ve Test Events\'te');
  yaz('  Lead olayının TEK satır olarak (tarayıcı + sunucu birleşmiş) düştüğünü');
  yaz('  gör. İKİ ayrı satır görünüyorsa event_id sözleşmesi kırılmış demektir.');
} else {
  yaz(`  ✗ GÖNDERİLEMEDİ: ${sonuc.sebep}`);
  yaz('');
  if (/token|OAuth|session/i.test(String(sonuc.sebep))) {
    yaz('  Jeton sorunu. Events Manager > Ayarlar > Erişim jetonu oluştur.');
    yaz('  ⚠️ KALICI (system user) jeton üret; kullanıcı jetonu 60 günde ölür');
    yaz('     ve ölçüm hiçbir hata basmadan durur.');
  } else if (/Unsupported|does not exist|permission/i.test(String(sonuc.sebep))) {
    yaz('  Piksel kimliği ya da jetonun o piksele erişimi yanlış olabilir.');
  }
}
cizgi();
process.exit(sonuc.gonderildi ? 0 : 1);
