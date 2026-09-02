/**
 * META PİKSELİ: RIZA KAPISI, ZAMANLAMA VE KAPSAM NÖBETÇİSİ.
 *
 * ⚠️⚠️ BU DOSYANIN KORUDUĞU ŞEY, HEPSİ SESSİZ KIRILAN BEŞ SÖZLEŞME:
 *   1. `fbq('consent','revoke')` `fbq('init')`ten ÖNCE çalışıyor. Sonra
 *      çalışırsa piksel init anında `_fbp` yazar ve ilk `PageView` gider;
 *      geri alınamaz ve hiçbir hata basılmaz.
 *   2. Piksel Google etiketiyle AYNI gecikmeli yükleyiciyi paylaşıyor. Kendi
 *      zamanlayıcısını kurarsa 08-21'de ölçülen mobil skor kazancının
 *      (69 -> 83) bir bölümü geri verilir.
 *   3. Rıza geri çekilince `_fbp` ve `_fbc` SİLİNİYOR. Silinmezse "rıza geri
 *      alınabilir" iddiası 90 gün boyunca yalan olur (`_gcl_au` dersinin aynısı,
 *      bkz. CONTEXT 08-08).
 *   4. Piksel PANELDE yüklenmiyor. Yüklenirse yeniden pazarlama listesi ödeyen
 *      müşterilerle dolar ve reklam bütçesi zaten satın almış kişilere gider.
 *   5. Tarayıcıdaki piksel kimliği ile sunucudaki `META_PIXEL_ID` aynı piksele
 *      bakıyor. Ayrışırlarsa `event_id` tekilleştirmesi çalışmaz ve HER
 *      DÖNÜŞÜM İKİ KEZ sayılır.
 *
 * ⚠️ Kaynak METİN taraması ile davranış testi karışık: metin taraması niyeti
 *    (sıra, kapsam) yakalıyor, `calistirMetaOlay` gerçek fonksiyonu koşturuyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fonksiyonKaynagi } from './helpers/panelKaynak.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (...p) => readFileSync(path.join(KOK, ...p), 'utf8');

const CEREZ = oku('public', 'cerez.js');
const APP_HTML = oku('public', 'app.html');
const ODEME_HTML = oku('public', 'odeme.html');
const CSP = oku('middleware', 'securityHeaders.js');

/** Yorumları düşürüp yalnız çalışan kodu bırakır (niyet ≠ yorum). */
const kod = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ');
const CEREZ_KOD = kod(CEREZ);

/* ═══ 1) RIZA SIRASI ═══ */

test('⚠️⚠️ fbq consent revoke, fbq init\'ten ÖNCE geçiyor', () => {
  const revoke = CEREZ_KOD.indexOf("fbq('consent', 'revoke')");
  const init = CEREZ_KOD.indexOf("fbq('init'");
  assert.ok(revoke > -1, 'consent revoke çağrısı kaldırılmış: piksel rıza olmadan olay gönderir.');
  assert.ok(init > -1, 'fbq init çağrısı bulunamadı.');
  assert.ok(
    revoke < init,
    'consent revoke, init\'ten SONRA: piksel init anında _fbp yazar ve ilk PageView gider. Geri alınamaz.',
  );
});

test('rıza verilince fbq consent grant gönderiliyor', () => {
  const uygula = fonksiyonKaynagi('function rizayiUygula(reklam)', CEREZ);
  assert.match(
    kod(uygula), /fbq\('consent', 'grant'\)/,
    'Rıza verildiğinde Meta\'ya grant gitmiyor: kullanıcı kabul etse de piksel susmaya devam eder.',
  );
});

test('⚠️ iskelet rızadan BAĞIMSIZ kuruluyor (kuyruğun başında revoke dursun)', () => {
  /* `fbq` stub'ı ve revoke, `kararOku()` çağrısından önce, koşulsuz çalışmalı.
     Koşullu yapılırsa rıza sonradan gelince kuyruk yanlış sırayla boşalır. */
  const revoke = CEREZ_KOD.indexOf("fbq('consent', 'revoke')");
  const basla = CEREZ_KOD.indexOf('function basla()');
  assert.ok(revoke < basla, 'revoke, basla() içine taşınmış: koşullu hâle gelme riski.');
});

/* ═══ 2) ZAMANLAMA VE KAPSAM ═══ */

test('⚠️⚠️ piksel Google etiketiyle AYNI gecikmeli yükleyiciyi paylaşıyor', () => {
  const simdi = kod(fonksiyonKaynagi('function etiketiSimdiYukle()', CEREZ));
  assert.match(simdi, /etiketiYukle\(/, 'Google yükleyicisi düşmüş.');
  assert.match(
    simdi, /pikseliYukle\(\)/,
    'Piksel ortak yükleyiciden çıkarılmış: ya hiç yüklenmiyor ya da kendi zamanlayıcısına taşınmış '
    + '(ikincisi 08-21 mobil skor kazancını geri verir).',
  );
});

test('piksel betiği connect.facebook.net\'ten, async ve head\'e ekleniyor', () => {
  const yukle = kod(fonksiyonKaynagi('function pikseliYukle()', CEREZ));
  assert.match(yukle, /connect\.facebook\.net\/en_US\/fbevents\.js/);
  assert.match(yukle, /\.async = true/, 'Betik senkron yüklenirse ilk boyamayı bloklar.');
  assert.match(yukle, /onerror/, 'Ağ hatasında bayrak geri alınmazsa piksel oturum boyunca kilitlenir.');
});

test('⚠️ kimlik boşken piksel HİÇ yüklenmiyor (reklam hesabı açılmadan ağ isteği yok)', () => {
  const yukle = kod(fonksiyonKaynagi('function pikseliYukle()', CEREZ));
  assert.match(yukle, /!META_PIKSEL/, 'Kimlik boşken de connect.facebook.net\'e istek gider.');
});

test('⚠️⚠️ panel kabuğu "yalniz-giris" kipinde, /odeme bayraksız', () => {
  const yukle = kod(fonksiyonKaynagi('function pikseliYukle()', CEREZ));
  assert.match(yukle, /pikselKapaliMi\(\)/, 'Kapsam kapısı yükleyiciden düşmüş.');
  /* ⚠️⚠️ "kapali" DEĞİL "yalniz-giris". `app.html` yalnız paneli sunmuyor; aynı
     kabuk `/login` ve `/register`i de çiziyor (`server.js` rota listesi).
     "kapali" yazılsaydı kayıt ekranı da susardı ve Meta reklamından doğrudan
     `/register`e inen ziyaretçide `_fbp`/`_fbc` hiç yazılmazdı. */
  assert.match(
    APP_HTML, /<script src="\/cerez\.js" data-piksel="yalniz-giris">/,
    'Panel kabuğunun bayrağı yanlış. "kapali" ise kayıt ekranı da ölçüm dışında kalır; '
    + 'bayrak hiç yoksa panelin her ekranı Meta\'ya PageView yazar.',
  );
  /* ⚠️ `/odeme` huninin İÇİ: orada bant kapalı ama piksel açık olmalı. İki
     bayrağın ayrı tutulma sebebi tam olarak bu. */
  assert.equal(
    /data-piksel=/.test(ODEME_HTML), false,
    '/odeme sayfası ölçüm dışına düşmüş: dönüşüm huninin içindeki sayfa.',
  );
});

test('⚠️⚠️ oturumsuz ekran listesi server.js kabuk rotalarıyla uyumlu', () => {
  /* `GIRIS_YOLLARI`, `server.js`teki kabuk rotalarının OTURUMSUZ alt kümesi.
     Orada yeni bir oturumsuz ekran açılıp buraya eklenmezse o ekran sessizce
     ölçüm dışında kalır (kimse fark etmez, çünkü hata görünmez). */
  const m = CEREZ_KOD.match(/var GIRIS_YOLLARI = \[([\s\S]*?)\]/);
  assert.ok(m, 'GIRIS_YOLLARI listesi kaldırılmış.');
  const liste = m[1].match(/'[^']+'/g).map((x) => x.slice(1, -1));
  for (const zorunlu of ['/login', '/register', '/verify-email', '/reset-password']) {
    assert.ok(liste.includes(zorunlu), `${zorunlu} listede yok: o ekran ölçüm dışında kalır.`);
  }
  /* Panel rotaları listeye SIZMAMALI. */
  for (const yasak of ['/dashboard', '/kurulum', '/admin']) {
    assert.equal(liste.includes(yasak), false, `${yasak} listeye sızmış: panel ekranı ölçülüyor.`);
  }
});

/* ═══ 3) RIZA GERİ ÇEKME ═══ */

test('⚠️⚠️ rıza geri çekilince _fbp ve _fbc siliniyor', () => {
  const sil = kod(fonksiyonKaynagi('function reklamIzleriniSil()', CEREZ));
  assert.match(sil, /'_fbp'/, '_fbp silinmiyor: 90 gün cihazda kalır, geri çekme iddiası yalan olur.');
  assert.match(sil, /'_fbc'/, '_fbc silinmiyor: reklam TIKLAMA kimliği cihazda kalır.');
});

test('⚠️ piksel yüklenmişse geri çekmede sayfa yenileniyor', () => {
  const karar = kod(fonksiyonKaynagi('function karar(reklam)', CEREZ));
  assert.match(
    karar, /etiketYuklendi \|\| pikselYuklendi/,
    'Yalnız Google etiketine bakılıyor: etiket hiç yüklenmemişken piksel yüklenmişse sayfa '
    + 'yenilenmez ve inmiş piksel _fbp\'yi yeniden yazabilir.',
  );
});

/* ═══ 4) OLAY GÖNDERİMİ (davranış) ═══ */

/** `metaOlayGonder`i yalıtılmış bir kapsamda koşturur. */
function calistirMetaOlay({ reklam, piksel = '1234567890123', kapali = false } = {}) {
  const cagrilar = [];
  const govde = [
    kod(fonksiyonKaynagi('function metaOlayGonder(ad, secenekler)', CEREZ)),
    'return metaOlayGonder;',
  ].join('\n');
  // eslint-disable-next-line no-new-func
  const fn = new Function(
    'window', 'META_PIKSEL', 'META_OLAYLARI', 'ADS_PARA_BIRIMI', 'kararOku', 'pikseliYukle',
    govde,
  )(
    { fbq: (...a) => cagrilar.push(a) },
    kapali ? '' : piksel,
    { ilgi: 'Lead', kayit: 'CompleteRegistration', odemeBasladi: 'InitiateCheckout', abonelik: 'Purchase' },
    'TRY',
    () => (reklam === null ? null : { v: 3, reklam }),
    () => {},
  );
  return { fn, cagrilar };
}

test('⚠️⚠️ metaOlayGonder: RIZA YOKSA olay GİTMİYOR (fbq tanımlı olması rıza değildir)', () => {
  for (const durum of [null, false]) {
    const { fn, cagrilar } = calistirMetaOlay({ reklam: durum });
    assert.equal(fn('ilgi', { olayKimligi: 'x' }), false);
    assert.deepEqual(cagrilar, [], `reklam=${durum} iken olay gönderildi.`);
  }
});

test('metaOlayGonder: kimlik boşken olay GİTMİYOR', () => {
  const { fn, cagrilar } = calistirMetaOlay({ reklam: true, kapali: true });
  assert.equal(fn('ilgi', {}), false);
  assert.deepEqual(cagrilar, []);
});

test('metaOlayGonder: tanınmayan olay adı sessizce false döner', () => {
  const { fn, cagrilar } = calistirMetaOlay({ reklam: true });
  assert.equal(fn('bilinmeyen', {}), false);
  assert.deepEqual(cagrilar, []);
});

test('⚠️⚠️ metaOlayGonder: eventID DÖRDÜNCÜ argümanda (üçüncüsü atlanırsa sessizce kaybolur)', () => {
  const { fn, cagrilar } = calistirMetaOlay({ reklam: true });
  assert.equal(fn('ilgi', { olayKimligi: 'evt-1', icerikAdi: 'Ajans' }), true);
  assert.equal(cagrilar.length, 1);
  const [tur, olay, veri, secenek] = cagrilar[0];
  assert.equal(tur, 'track');
  assert.equal(olay, 'Lead');
  assert.deepEqual(veri, { content_name: 'Ajans' });
  assert.deepEqual(
    secenek, { eventID: 'evt-1' },
    'eventID üçüncü argümana konmuş: Meta onu özel veri sanar, tekilleştirme çalışmaz, '
    + 'tek lead İKİ dönüşüm sayılır.',
  );
});

test('metaOlayGonder: value yoksa currency de gönderilmiyor', () => {
  const { fn, cagrilar } = calistirMetaOlay({ reklam: true });
  fn('odemeBasladi', { icerikAdi: 'Pro' });
  assert.deepEqual(cagrilar[0][2], { content_name: 'Pro' }, 'Değersiz currency Events Manager\'da uyarı basar.');
  fn('abonelik', { deger: 9000 });
  assert.deepEqual(cagrilar[1][2], { value: 9000, currency: 'TRY' });
});

/* ═══ 5) KİMLİK VE ALTYAPI ═══ */

test('⚠️⚠️ tarayıcıdaki piksel kimliği YALNIZ RAKAM (AW-/G- yapıştırılmış olmasın)', () => {
  const m = CEREZ_KOD.match(/var META_PIKSEL = '([^']*)'/);
  assert.ok(m, 'META_PIKSEL sabiti kaldırılmış.');
  assert.ok(
    m[1] === '' || /^\d{10,20}$/.test(m[1]),
    `META_PIKSEL biçimi Meta piksel kimliği değil: ${JSON.stringify(m[1])}. `
    + 'Sunucu tarafı (META_PIXEL_ID) aynı biçimi doğruluyor; ayrışırsa iki kanal iki ayrı piksele yazar.',
  );
});

test('CSP connect.facebook.net\'e izin veriyor (Express yüzeyi)', () => {
  assert.match(
    CSP, /'https:\/\/connect\.facebook\.net'/,
    'script-src\'te yok: /odeme ve panel yüzeyinde piksel betiği sessizce bloklanır.',
  );
});

test('cerez.js iki kopyası piksel bakımından da aynı', () => {
  assert.equal(
    CEREZ, oku('landing', 'public', 'cerez.js'),
    'Ön kapı Next: yalnız public/cerez.js düzenlenirse değişiklik canlıda HİÇ görünmez.',
  );
});

test('⚠️ rıza damgası sürümü Meta eklenince yükseltilmiş', () => {
  const m = CEREZ_KOD.match(/var SURUM = (\d+)/);
  assert.ok(m, 'SURUM sabiti bulunamadı.');
  assert.ok(
    Number(m[1]) >= 3,
    'SURUM 3\'ün altında: 2. sürümde rıza veren kullanıcı YALNIZ Google\'a aktarımı onaylamıştı; '
    + 'Meta\'yı sürüm yükseltmeden eklemek rızayı anlatılmamış bir alıcıya genişletir.',
  );
});

/* ═══ 6) SUNUCU KANCALARI ═══ */

const KANCALAR = [
  ['controllers/contactController.js', 'OLAYLAR.ILGI'],
  ['controllers/authController.js', 'OLAYLAR.KAYIT'],
  ['controllers/billingController.js', 'OLAYLAR.ODEME_BASLADI'],
  ['controllers/billingController.js', 'OLAYLAR.SATIN_ALMA'],
];

for (const [dosya, olay] of KANCALAR) {
  test(`${dosya}: ${olay} kancası duruyor`, () => {
    assert.match(kod(oku(...dosya.split('/'))), new RegExp(olay.replace('.', '\\.')));
  });
}

test('⚠️⚠️ hiçbir kanca AWAIT edilmiyor (yanıt Meta\'nın gecikmesine bağlanamaz)', () => {
  for (const dosya of ['controllers/contactController.js', 'controllers/authController.js', 'controllers/billingController.js']) {
    const k = kod(oku(...dosya.split('/')));
    assert.equal(
      /await\s+metaOlayiIlet\(/.test(k), false,
      `${dosya}: metaOlayiIlet await ediliyor. graph.facebook.com yavaşlarsa kullanıcı bekler.`,
    );
    assert.match(
      k, /metaOlayiIlet\([\s\S]*?\)\s*[\s\S]*?\.catch\(/,
      `${dosya}: .catch yok. Yakalanmamış reddedilen söz süreci düşürebiliyor.`,
    );
  }
});

test('⚠️⚠️ ödeme başlatma kimliği ÖDEME KAYDINDAN geliyor (var olmayan alan değil)', () => {
  const b = kod(oku('controllers', 'billingController.js'));
  /* İlk yazımda `result?.providerRef` deneniyordu ve o alan `result` kökünde
     HİÇ YOK (`createCheckout` `{payment, package, checkoutToken, checkoutUrl,
     checkoutFormContent}` dönüyor). Kimlik hep boş gidiyordu ve olay yine
     gönderildiği için hata SESSİZ kalıyordu. */
  assert.match(
    b, /donusumKimligi\('odeme', result\?\.payment\?\.id\)/,
    'Ödeme başlatma kimliği `result.payment.id` değil: var olmayan bir alana bakılıyorsa '
    + 'kimlik sessizce boş gider.',
  );
  assert.equal(
    /donusumKimligi\('odeme',[^)]*result\?\.(providerRef|token|paymentId)/.test(b), false,
    '`result` kökünde providerRef/token/paymentId YOK; bu alanlar `result.payment` altında.',
  );
});

test('⚠️ satın alma dönüşümü Google\'ın transaction_id\'siyle AYNI kimliği kullanıyor', () => {
  const b = kod(oku('controllers', 'billingController.js'));
  assert.match(
    b, /olayKimligi: makbuz\.odemeKimligi/,
    'Purchase kimliği ödeme kimliğinden kopmuş: aynı işlem iki platformda iki ayrı kimlikle sayılır.',
  );
});
